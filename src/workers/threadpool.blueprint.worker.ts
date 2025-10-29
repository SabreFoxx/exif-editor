/// <reference lib="webworker" />
// @ts-ignore
import init, { Digigraph } from '/pkg/egui_webgl.js';
import { Subject, Observable } from 'threads/observable';
import { Transfer, TransferDescriptor } from 'threads';
import { expose } from 'threads/worker';

let digigraph: Digigraph;
let triangles = new Subject<TransferDescriptor<Uint8Array>>();

const tasks = {
  async receiveCompiledWasm(wasm: WebAssembly.Module): Promise<void> {
    await init(wasm);
    digigraph = new Digigraph();
    const TYPICAL_60FPS_DELTA_TIME = 0.0165;
    const data = digigraph.step(1, 1, TYPICAL_60FPS_DELTA_TIME, 1) as Uint8Array;
    triangles.next(Transfer(data, [data.buffer])); // clears initial null values
    return Promise.resolve();
  },

  compute(
    canvasWidth: number,
    canvasHeight: number,
    dt: number,
    pixelsPerPoint: number
  ) {
    const data = digigraph.step(canvasWidth, canvasHeight, dt, pixelsPerPoint) as Uint8Array
    triangles.next(Transfer(data, [data.buffer]));
  },

  clearComputeStream() {
    triangles.complete();
    triangles = new Subject();
  },

  triangles(): Observable<TransferDescriptor<Uint8Array>> { return Observable.from(triangles) }
};

expose(tasks);
export type DigigraphWorkerBlueprint = typeof tasks;
