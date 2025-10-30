import { Injectable, OnDestroy } from '@angular/core';
import workerpool, { Pool, Proxy } from 'workerpool';
import { DigigraphWorkerBlueprint } from '@src/workers/threadpool.worker';

@Injectable({
  providedIn: 'root'
})
export class ThreadPool implements OnDestroy {
  // The workerpool instance.
  private pool: Pool;
  // A strongly-typed proxy for invoking worker methods with a clean API.
  public workerProxy: Promise<Proxy<DigigraphWorkerBlueprint>>;
  // A promise that resolves when all workers in the pool are initialized.
  private initPromise!: Promise<any>;

  constructor() {
    // Determine the optimal number of workers, reserving one core for the main thread and other tasks.
    const availableCpu = navigator.hardwareConcurrency ? navigator.hardwareConcurrency - 1 : 3;

    // Create the worker pool. The `pool()` function takes the path to the worker script.
    const workerPath = new URL('../workers/threadpool.worker', import.meta.url);
    this.pool = workerpool.pool(
      [workerPath.href] as any,
      {
        minWorkers: 'max', // Pre-spawn all workers for immediate availability.
        maxWorkers: Math.max(1, availableCpu),
        workerType: 'web',
        workerOpts: { type: 'module' }
      }
    );

    // Create a typed proxy for the worker functions. This allows calling worker methods
    // as if they were local async functions: `await service.workerProxy.compute(...)`.[3]
    this.workerProxy = this.pool.proxy<DigigraphWorkerBlueprint>();
  }

  /**
   * Initializes all workers in the pool with the compiled WASM module.
   * This "pool warming" is crucial to ensure any worker that picks up a task
   * has the necessary state (the initialized WASM).
   * @param wasmModule The compiled WebAssembly module to transfer to each worker.
   * @returns A promise that resolves when all workers have been initialized.
   */
  public initialize(wasmModule: WebAssembly.Module): Promise<any> {
    if (!this.initPromise) {
      // Get the current stats to know how many workers we need to initialize.
      const stats = this.pool.stats();
      const totalWorkers = stats.totalWorkers;

      // Create an array of initialization promises, one for each worker.
      const initPromises = [];
      for (let i = 0; i < totalWorkers; i++) {
        // We use `exec` here instead of the proxy because `Transfer` is not supported
        // through the proxy API. We must use `exec` to pass transferable objects.
        const promise = this.pool.exec('receiveCompiledWasm', [wasmModule], {
          on: () => { /* We can listen for the 'init_complete' event here if needed */ }
        });
        initPromises.push(promise);
      }
      this.initPromise = Promise.all(initPromises);
    }
    return this.initPromise;
  }

  /**
   * Gracefully terminates the worker pool upon service destruction.
   * This is a critical cleanup step in an Angular application.
   */
  async ngOnDestroy(): Promise<void> {
    if (this.pool) {
      // `terminate()` will wait for active tasks to complete before shutting down.
      // Passing `true` would force immediate termination.
      await this.pool.terminate();
    }
  }
}
