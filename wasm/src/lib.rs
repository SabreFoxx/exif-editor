use egui::{ClippedPrimitive, Color32, epaint};
use egui_glow::{glow::COLOR_BUFFER_BIT, glow::Context, glow::HasContext};
use epaint::Vertex;
use kurbo::BezPath;
use kurbo::{PathEl, Point};
use lyon::path::Path;
use lyon::tessellation::{self, BuffersBuilder, FillOptions, FillTessellator};
use std::sync::Arc;
use wasm_bindgen::JsCast;
use wasm_bindgen::prelude::*;
use web_sys::console;
use web_sys::{HtmlCanvasElement, Performance, WebGl2RenderingContext};

// This struct can be serialized because its fields are serializable
#[derive(serde::Serialize, serde::Deserialize)]
pub struct SerializableClippedPrimitive {
    pub clip_rect: epaint::Rect,
    pub primitive: epaint::Mesh,
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct SerializableFullOutput {
    pub screen_size_px: [u32; 2],
    pub platform_output: egui::PlatformOutput,
    pub textures_delta: epaint::textures::TexturesDelta,
    pub pixels_per_point: f32,
    pub serialized_tesselated_clipped_primitives: Vec<u8>,
}

const SVG_PATH: &str = r##"
        M 100 100
        Q 200 50, 300 100
        C 400 150, 500 100, 550 200
        L 500 300
        Q 400 350, 300 300
        L 200 350
        C 100 300, 50 250, 100 200
        Z
"##;

#[wasm_bindgen]
pub struct Digigraph {
    egui_ctx: egui::Context,
}

#[wasm_bindgen]
impl Digigraph {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Result<Digigraph, JsValue> {
        let egui_ctx = egui::Context::default();
        Ok(Self { egui_ctx })
    }

    #[wasm_bindgen]
    pub fn step(
        &mut self,
        canvas_width: u32,
        canvas_height: u32,
        dt: f64,
        pixels_per_point: f32,
    ) -> Result<Vec<u8>, JsValue> {
        let kurbo_path = parse_svg_path(SVG_PATH).expect("use correct svg path");
        let screen_size_logical = egui::vec2(
            canvas_width as f32 / pixels_per_point,
            canvas_height as f32 / pixels_per_point,
        );
        let screen_rect = egui::Rect::from_min_size(egui::Pos2::ZERO, screen_size_logical);
        let screen_size_px = [canvas_width, canvas_height];
        let raw_input = egui::RawInput {
            screen_rect: Some(screen_rect),
            predicted_dt: dt as f32,
            ..Default::default()
        };

        let full_output = self.egui_ctx.run(raw_input, |ctx| {
            let geometry = tessellate_path(&kurbo_path);

            let mut mesh = egui::Mesh::default();
            mesh.vertices = geometry.vertices;
            mesh.indices = geometry.indices;

            egui::CentralPanel::default().show(ctx, |ui| {
                ui.painter().add(mesh);
            });
        });

        let clipped_primitives = self
            .egui_ctx
            .tessellate(full_output.shapes, pixels_per_point);

        let mut serializable_primitives: Vec<SerializableClippedPrimitive> = Vec::new();
        for prim in clipped_primitives {
            match prim.primitive {
                epaint::Primitive::Mesh(mesh) => {
                    serializable_primitives.push(SerializableClippedPrimitive {
                        clip_rect: prim.clip_rect,
                        primitive: mesh,
                    });
                }

                epaint::Primitive::Callback(_) => {
                    console::log_1(&JsValue::from_str("cannot serialize primitive..."));
                }
            }
        }

        let serialized_primitives: Vec<u8> = postcard::to_allocvec(&serializable_primitives)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;

        let full_output = SerializableFullOutput {
            screen_size_px,
            platform_output: full_output.platform_output,
            textures_delta: full_output.textures_delta,
            pixels_per_point: full_output.pixels_per_point,
            serialized_tesselated_clipped_primitives: serialized_primitives,
        };

        let full_output: Vec<u8> =
            postcard::to_allocvec(&full_output).map_err(|e| JsValue::from_str(&e.to_string()))?;

        Ok(full_output)
    }
}

#[wasm_bindgen]
pub struct WasmApp {
    gl_painter: egui_glow::Painter,
    performance: Performance,
    last_frame_time: f64,

    egui_ctx: egui::Context,
}

#[wasm_bindgen]
impl WasmApp {
    #[wasm_bindgen(constructor)]
    pub fn new(canvas_id: &str) -> Result<WasmApp, JsValue> {
        let window = web_sys::window().expect("should have a window in this context");
        let document = window.document().expect("window should have a document");
        let canvas = document
            .get_element_by_id(canvas_id)
            .expect("should have a canvas element with the given ID")
            .dyn_into::<HtmlCanvasElement>()?;

        let webgl2_context = canvas
            .get_context("webgl2")?
            .expect("Failed to get WebGL2 context")
            .dyn_into::<WebGl2RenderingContext>()?;

        // Create a glow::Context from the WebGL2 context.
        let gl = Arc::new(Context::from_webgl2_context(webgl2_context));

        // Create the egui_glow painter.
        let gl_painter = egui_glow::Painter::new(gl.clone(), "", None, false)
            .map_err(|e| JsValue::from_str(&format!("Failed to create painter: {}", e)))?;

        // // Create the egui::Context.
        let egui_ctx = egui::Context::default();

        let performance = window
            .performance()
            .expect("performance should be available");
        let last_frame_time = performance.now();

        console_error_panic_hook::set_once();

        Ok(Self {
            egui_ctx,
            gl_painter,
            performance,
            last_frame_time,
        })
    }

    #[wasm_bindgen]
    pub fn draw(&mut self, buffer: js_sys::ArrayBuffer) -> Result<(), JsValue> {
        let bytes: Vec<u8> = js_sys::Uint8Array::new(&buffer).to_vec();

        let full_output: SerializableFullOutput =
            postcard::from_bytes(&bytes).map_err(|e| JsValue::from_str(&e.to_string()))?;

        let serialized_clipped_primitives: Vec<SerializableClippedPrimitive> =
            postcard::from_bytes(&full_output.serialized_tesselated_clipped_primitives)
                .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let mut clipped_primitives: Vec<ClippedPrimitive> = Vec::new();
        for prim in serialized_clipped_primitives {
            clipped_primitives.push(ClippedPrimitive {
                clip_rect: prim.clip_rect,
                primitive: epaint::Primitive::Mesh(prim.primitive),
            });
        }

        let gl: &Arc<Context> = self.gl_painter.gl();
        unsafe {
            gl.viewport(
                0,
                0,
                full_output.screen_size_px[0] as i32,
                full_output.screen_size_px[1] as i32,
            );
            gl.clear_color(0.5, 0.5, 0.5, 1.0);
            gl.clear(COLOR_BUFFER_BIT);
        }

        // Paint the primitives.
        self.gl_painter.paint_and_update_textures(
            full_output.screen_size_px,
            full_output.pixels_per_point,
            &clipped_primitives,
            &full_output.textures_delta,
        );

        Ok(())
    }

    #[wasm_bindgen]
    pub fn update(&mut self) {
        let kurbo_path = parse_svg_path(SVG_PATH).expect("use correct svg path");
        let window = web_sys::window().expect("should have a window");
        let document = window.document().expect("should have a document");
        let canvas = document
            .get_element_by_id("the_canvas")
            .unwrap()
            .dyn_into::<HtmlCanvasElement>()
            .unwrap();

        let canvas_width = canvas.client_width() as u32;
        let canvas_height = canvas.client_height() as u32;

        // Ensure canvas resolution matches its display size.
        canvas.set_width(canvas_width);
        canvas.set_height(canvas_height);

        let pixels_per_point = window.device_pixel_ratio() as f32;
        let screen_size_logical = egui::vec2(
            canvas_width as f32 / pixels_per_point,
            canvas_height as f32 / pixels_per_point,
        );
        let screen_size_px = [canvas_width, canvas_height];

        // Calculate time delta.
        let now = self.performance.now();
        let dt = (now - self.last_frame_time) / 1000.0;
        self.last_frame_time = now;

        // Prepare egui input.
        let screen_rect = egui::Rect::from_min_size(egui::Pos2::ZERO, screen_size_logical);
        let raw_input = egui::RawInput {
            screen_rect: Some(screen_rect),
            predicted_dt: dt as f32,
            ..Default::default()
        };

        let full_output = self.egui_ctx.run(raw_input, |ctx| {
            let geometry = tessellate_path(&kurbo_path);

            let mut mesh = egui::Mesh::default();
            mesh.vertices = geometry.vertices;
            mesh.indices = geometry.indices;

            egui::CentralPanel::default().show(ctx, |ui| {
                ui.painter().add(mesh);
            });
        });

        // Tessellate shapes into drawable primitives.
        let clipped_primitives = self
            .egui_ctx
            .tessellate(full_output.shapes, pixels_per_point);

        // Prepare for rendering.
        let gl: &Arc<Context> = self.gl_painter.gl();
        unsafe {
            gl.viewport(0, 0, screen_size_px[0] as i32, screen_size_px[1] as i32);
            gl.clear_color(0.5, 0.5, 0.5, 1.0);
            gl.clear(COLOR_BUFFER_BIT);
        }

        // Paint the primitives.
        self.gl_painter.paint_and_update_textures(
            screen_size_px,
            pixels_per_point,
            &clipped_primitives,
            &full_output.textures_delta,
        );
    }
}

/// Helper to convert kurbo's f64 Point to lyon's f32 Point.
#[inline]
fn kurbo_pt_to_lyon_pt(p: Point) -> lyon::geom::Point<f32> {
    // lyon::geom::Point is f32 by default.
    lyon::geom::point(p.x as f32, p.y as f32)
}

/// Converts a kurbo::BezPath (which uses f64) into a lyon::path::Path
/// (which typically uses f32).
///
/// This is necessary because lyon's tessellators work on their own path
/// representation.
fn kurbo_to_lyon(kurbo_path: &kurbo::BezPath) -> lyon::path::Path {
    let mut path_builder = Path::builder();

    for el in kurbo_path.elements() {
        match *el {
            PathEl::MoveTo(p0) => {
                path_builder.begin(kurbo_pt_to_lyon_pt(p0));
            }
            PathEl::LineTo(p1) => {
                path_builder.line_to(kurbo_pt_to_lyon_pt(p1));
            }
            PathEl::QuadTo(p1, p2) => {
                path_builder.quadratic_bezier_to(kurbo_pt_to_lyon_pt(p1), kurbo_pt_to_lyon_pt(p2));
            }
            PathEl::CurveTo(p1, p2, p3) => {
                path_builder.cubic_bezier_to(
                    kurbo_pt_to_lyon_pt(p1),
                    kurbo_pt_to_lyon_pt(p2),
                    kurbo_pt_to_lyon_pt(p3),
                );
            }
            PathEl::ClosePath => {
                path_builder.close();
            }
        }
    }

    path_builder.build()
}

/// Tessellates the lyon path into egui-compatible vertex and index buffers.
fn tessellate_path(kurbo_path: &kurbo::BezPath) -> tessellation::VertexBuffers<Vertex, u32> {
    let path = kurbo_to_lyon(kurbo_path);
    let mut geometry: tessellation::VertexBuffers<Vertex, u32> = tessellation::VertexBuffers::new();
    let mut tessellator = FillTessellator::new();

    tessellator
        .tessellate_path(
            &path,
            &FillOptions::default(),
            &mut BuffersBuilder::new(&mut geometry, |vertex: lyon::tessellation::FillVertex| {
                Vertex {
                    pos: egui::Pos2::new(vertex.position().x, vertex.position().y),
                    uv: egui::Pos2::ZERO,
                    color: Color32::from_rgb(255, 100, 50), // A nice blue color.
                }
            }),
        )
        .unwrap();

    geometry
}

fn parse_svg_path(svg_data: &str) -> Result<BezPath, kurbo::SvgParseError> {
    // console::log_1(&JsValue::from_str(
    //     &*kurbo::BezPath::from_svg(svg_data).expect("msg").to_svg(),
    // ));
    kurbo::BezPath::from_svg(svg_data)
}
