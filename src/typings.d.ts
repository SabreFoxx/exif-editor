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
  draw(buffer: ArrayBuffer): void;
  update(): void;
}

interface Window {
  attachedWasmApp: {
    WasmApp: typeof WasmApp,
    Digigraph: typeof Digigraph
  }
}

declare const window: Window;
