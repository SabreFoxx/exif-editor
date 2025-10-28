/// <reference lib="webworker" />
// @ts-ignore
import init, { WasmApp, Digigraph } from '/pkg/egui_webgl.js';

let digigraph: Digigraph = null;
let isReady = false;

(async () => {
  try {
    await init();
    digigraph = new Digigraph();
    isReady = true;
    const TYPICAL_60FPS_DELTA_TIME = 0.016666666666666666;
    const triangles = digigraph.step(1, 1, TYPICAL_60FPS_DELTA_TIME, 1) as Uint8Array;
    self.postMessage({ command: 'ready', content: triangles }); // clear initial null values
  } catch (e: any) {
    self.postMessage({ command: 'init_error', content: e.toString() });
  }
})();

addEventListener('message', ({ data }) => {
  const { command, content } = data;
  switch (command) {
    case 'compute':
      const { canvasWidth, canvasHeight, dt, pixelsPerPoint } = content;
      const triangles = digigraph.step(canvasWidth, canvasHeight, dt, pixelsPerPoint) as Uint8Array;
      self.postMessage({ command: 'computed', content: triangles });
  }
});
