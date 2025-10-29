import { Injectable, OnDestroy } from '@angular/core';
import { DigigraphWorkerBlueprint } from '@src/workers/threadpool.blueprint.worker';
import { Pool, spawn, Worker, ModuleThread } from 'threads';

@Injectable({
  providedIn: 'root'
})
export class ThreadPool implements OnDestroy {
  private pool: Pool<ModuleThread<DigigraphWorkerBlueprint>>;

  constructor() {
    let availableCpu;
    const serviceWorkerReserved = 1;
    if (navigator.hardwareConcurrency) availableCpu = navigator.hardwareConcurrency - serviceWorkerReserved;
    else availableCpu = 4;
    // this.pool = Pool(() => spawn(new Worker(
    //   new URL('../workers/threadpool.blueprint.worker.ts', import.meta.url).toString()
    // )), availableCpu);
    this.pool = Pool(() => spawn<DigigraphWorkerBlueprint>(
      new Worker(
        new URL('../workers/threadpool.blueprint.worker.ts', import.meta.url).toString(),
        { type: 'module' }
      )
    ), availableCpu);
  }

  get queue() {
    return this.pool.queue;
  }

  async ngOnDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.completed();
      await this.pool.terminate();
    }
  }
}
