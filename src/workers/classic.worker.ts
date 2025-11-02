/// <reference lib="webworker" />
// @ts-ignore
import init, { Digigraph } from '/pkg/exif_editor.js';
let digigraph: Digigraph;

(() => console.log('aaaaaaaaaaaaaaa'))();

addEventListener('message', async ({ data }) => {
  const { command, content } = data;
  switch (command) {
    case 'compute':
      const { canvasWidth, canvasHeight, dt, pixelsPerPoint } = content;
      const triangles = digigraph.step(canvasWidth, canvasHeight, dt, pixelsPerPoint) as Uint8Array;
      self.postMessage({ command: 'computed', content: triangles });
      break
    case 'receive_compiled_wasm':
      try {
        await init(content);
        digigraph = new Digigraph();
        const TYPICAL_60FPS_DELTA_TIME = 0.0165;
        const triangles = digigraph.step(1, 1, TYPICAL_60FPS_DELTA_TIME, 1) as Uint8Array;
        // clear initial null values in classicWorkerLatestDrawData
        self.postMessage({ command: 'ready', content: triangles });
      } catch (e: any) {
        self.postMessage({ command: 'init_error', content: e.toString() });
      }
  }
});
