/// <reference lib="webworker" />
// @ts-ignore
import init, { Digigraph } from '/pkg/exif_editor.js';
import * as Comlink from 'comlink';

let digigraph: Digigraph;

const tasks = {
  compute(
    canvasWidth: number,
    canvasHeight: number,
    dt: number,
    pixelsPerPoint: number
  ) {
    const data = digigraph.step(canvasWidth, canvasHeight, dt, pixelsPerPoint) as Uint8Array;
    workerIsIdle();
    return Comlink.transfer(data, [data.buffer]);
  },
  first() { // clears initial null values
    const TYPICAL_60FPS_DELTA_TIME = 0.0165;
    const data = digigraph.step(1, 1, TYPICAL_60FPS_DELTA_TIME, 1) as Uint8Array;
    workerIsIdle();
    return Comlink.transfer(data, [data.buffer]);
  },
  async receiveCompiledWasm(wasm: WebAssembly.Module) {
    await init(wasm);
    digigraph = new Digigraph();
    workerIsIdle();
  }
};

function workerIsIdle() {
  self.postMessage({ isWorkerIdle: true });
}

Comlink.expose(tasks);
export type DigigraphWorkerBlueprint = typeof tasks;
