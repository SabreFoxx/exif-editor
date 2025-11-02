import { Injectable, OnDestroy } from '@angular/core';
import { DigigraphWorkerBlueprint } from '@src/workers/threadpool.worker';
import { BehaviorSubject, filter, map, take, tap } from 'rxjs';
import { AttachedApp } from './attached-app';
import * as Comlink from 'comlink';

@Injectable({
  providedIn: 'root'
})
export class ThreadPool implements OnDestroy {
  private workers: Array<Worker> = [];
  private nextWorkerIndex = 0; // used for round-robin load balancing
  private threadpoolReady = new BehaviorSubject<boolean>(false);
  public workerApis: Comlink.Remote<DigigraphWorkerBlueprint>[] = [];

  constructor(private attachedApp: AttachedApp) {
    let availableCpu;
    const serviceWorkerReserved = 1;
    if (navigator.hardwareConcurrency)
      availableCpu = Math.min(6, navigator.hardwareConcurrency - serviceWorkerReserved);
    else availableCpu = 3;
    const numberOfWorkers = [...Array(availableCpu)];

    this.attachedApp.attachedApp$
      .pipe(
        filter(apps => apps != null),
        take(1),
        map(apps => {
          const workerCreationPromise: Array<Promise<void>> = [];
          const createWorker = async () => {
            try {
              const worker = new Worker(new URL('../workers/threadpool.worker', import.meta.url));
              const workerApi = await Comlink.wrap<DigigraphWorkerBlueprint>(worker);
              // WebAssembly.Module is unique in that we can neither copy nor move it, but share readonly
              await workerApi.receiveCompiledWasm(apps.wasmModule);
              this.workers.push(worker);
              this.workerApis.push(workerApi);
            } catch (error) {
              console.error('ThreadPool Angular service: FAILED to create workers', error);
            }
          }
          numberOfWorkers.forEach(() => workerCreationPromise.push(createWorker()));
          return workerCreationPromise;
        }),
        tap(hasFinishedCreatingWorkers => Promise.all(hasFinishedCreatingWorkers)
          .then(() => this.threadpoolReady.next(true)))
      ).subscribe();
  }

  get isThreadpoolReady$(): BehaviorSubject<boolean> {
    return this.threadpoolReady;
  }

  public getNextWorker(): Comlink.Remote<DigigraphWorkerBlueprint> {
    if (!this.threadpoolReady.getValue()) throw new Error("Threadpool not ready! check isThreadpoolReady first");
    const api = this.workerApis[this.nextWorkerIndex];
    this.nextWorkerIndex = (this.nextWorkerIndex + 1) % this.workers.length;
    return api;
  }

  /**
   * Gracefully terminates the worker pool upon service destruction.
   * This is a critical cleanup step in an Angular application.
   */
  async ngOnDestroy(): Promise<void> {
    this.workers.forEach(w => w.terminate());
  }
}
