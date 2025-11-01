use egui::epaint::Vertex;
use lyon::tessellation as lyon;

pub fn tessellate_path(kurbo_path: &kurbo::BezPath) -> lyon::VertexBuffers<Vertex, u32> {
    let path = kurbo_to_lyon(kurbo_path);
    let mut geometry: lyon::VertexBuffers<Vertex, u32> = lyon::VertexBuffers::new();
    let mut tessellator = lyon::FillTessellator::new();

    tessellator
        .tessellate_path(
            &path,
            &lyon::FillOptions::default(),
            &mut lyon::BuffersBuilder::new(&mut geometry, |vertex: lyon::FillVertex| {
                Vertex {
                    pos: egui::Pos2::new(vertex.position().x, vertex.position().y),
                    uv: egui::Pos2::ZERO,
                    color: egui::Color32::from_rgb(255, 100, 50), // A nice blue color.
                }
            }),
        )
        .unwrap();

    geometry
}

#[inline(always)]
fn kurbo_pt_to_lyon_pt(p: kurbo::Point) -> lyon::geom::Point<f32> {
    // lyon::geom::Point is f32 by default.
    lyon::geom::point(p.x as f32, p.y as f32)
}

fn kurbo_to_lyon(kurbo_path: &kurbo::BezPath) -> lyon::path::Path {
    let mut path_builder = lyon::path::Path::builder();

    for el in kurbo_path.elements() {
        match *el {
            kurbo::PathEl::MoveTo(p0) => {
                path_builder.begin(kurbo_pt_to_lyon_pt(p0));
            }
            kurbo::PathEl::LineTo(p1) => {
                path_builder.line_to(kurbo_pt_to_lyon_pt(p1));
            }
            kurbo::PathEl::QuadTo(p1, p2) => {
                path_builder.quadratic_bezier_to(kurbo_pt_to_lyon_pt(p1), kurbo_pt_to_lyon_pt(p2));
            }
            kurbo::PathEl::CurveTo(p1, p2, p3) => {
                path_builder.cubic_bezier_to(
                    kurbo_pt_to_lyon_pt(p1),
                    kurbo_pt_to_lyon_pt(p2),
                    kurbo_pt_to_lyon_pt(p3),
                );
            }
            kurbo::PathEl::ClosePath => {
                path_builder.close();
            }
        }
    }

    path_builder.build()
}
