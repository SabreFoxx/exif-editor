/// <reference lib="webworker" />

// @ts-ignore
import init, { Digigraph } from '/pkg/egui_webgl.js';
import { worker, workerEmit, Transfer } from 'workerpool';

(() => console.log('heyyyyyyyyyyy'))();

// The Digigraph instance is now a module-level variable within the worker's scope.
// It will be initialized once and then reused by subsequent calls.
let digigraph: Digigraph;

// Define the tasks that the worker can perform. This is a plain object
// mapping function names to their implementations.
const tasks = {
  /**
   * Initializes the WebAssembly module and the Digigraph instance.
   * This must be called on each worker in the pool before any computation can occur.
   * @param wasm The compiled WebAssembly module.
   */
  async receiveCompiledWasm(wasm: WebAssembly.Module): Promise<void> {
    await init(wasm);
    digigraph = new Digigraph();

    // Perform an initial computation to ensure the instance is ready and
    // to send an initial data frame. This helps avoid null values on the main thread.
    const TYPICAL_60FPS_DELTA_TIME = 0.0165;
    const initialData = digigraph.step(1, 1, TYPICAL_60FPS_DELTA_TIME, 1) as Uint8Array;

    // workerEmit sends a message back to the main thread. This specific event
    // is used to signal that initialization is complete and to provide the first frame.
    workerEmit({ type: 'init_complete', data: new Transfer(initialData, [initialData.buffer]) });
  },

  /**
   * Computes a single frame of data. This function is designed to be called
   * repeatedly by the main thread's render loop.
   * @param canvasWidth The current width of the canvas.
   * @param canvasHeight The current height of the canvas.
   * @param dt The delta time since the last frame.
   * @param pixelsPerPoint The device's pixel ratio.
   * @returns A Transferable object containing the computed triangle data.
   */
  compute(
    canvasWidth: number,
    canvasHeight: number,
    dt: number,
    pixelsPerPoint: number
  ) {
    if (!digigraph) {
      // This check ensures that the worker has been initialized before computation.
      throw new Error('Digigraph not initialized. Call receiveCompiledWasm first.');
    }
    const data = digigraph.step(canvasWidth, canvasHeight, dt, pixelsPerPoint) as Uint8Array;

    // The workerpool.Transfer class is used to mark the ArrayBuffer for zero-copy transfer,
    // which is critical for performance. This is analogous to threads.js's Transfer().
    // The result is returned directly via the promise from pool.exec().
    return new Transfer(data, [data.buffer]);
  }
};

// Register the tasks with workerpool. This makes them available to be called
// from the main thread via the pool.
worker(tasks);

// Export the type for strong typing on the main thread, particularly for the proxy.
export type DigigraphWorkerBlueprint = typeof tasks;

