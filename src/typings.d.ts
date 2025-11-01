// !! IMPORTANT !!
// do NOT add any top-level 'import' or 'export'
// to this file, or it will stop being a global declaration file.

declare class Digigraph {
  free(): void;
  [Symbol.dispose](): void;
  constructor();
  step(canvas_width: number, canvas_height: number, dt: number, pixels_per_point: number): Uint8Array;
}

declare class WasmApp {
  free(): void;
  [Symbol.dispose](): void;
  constructor(canvas_id: string);
  draw(buffer: Uint8Array): void;
}

declare global {
  const App: typeof import('../public/pkg/exif_editor');
}

interface Window {
  attachedWasmApp: {
    wasmModule: WebAssembly.Module,
    WasmApp: typeof WasmApp,
    Digigraph: typeof Digigraph
  }
}

declare const window: Window;
