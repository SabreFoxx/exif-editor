import { RouterOutlet } from '@angular/router';
import { AttachedApp } from '@src/services/attached-app';
import { Component, DOCUMENT, Inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ThreadPool } from '@src/services/thread-pool';
import { filter, take, tap } from 'rxjs';
import workerpool, { Pool, Proxy } from 'workerpool';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnInit, OnDestroy {
  protected readonly title = signal('exif-editor');
  private pixelsPerPoint: number;
  private isAnimating = true;

  ////////////// FOR CLASSIC WORKER ///////////////////////////////////////////////
  private classicWorker!: Worker;
  private wasmAppForClassicWorker!: WasmApp;
  private classicWorkerCanvas!: HTMLCanvasElement;
  private classicWorkerLatestDrawData: Uint8Array | null = null;
  ////////////// FOR CLASSIC WORKER ///////////////////////////////////////////////

  ////////////// FOR THREADPOOL WORKER ////////////////////////////////////////////
  private wasmAppForThreadpoolWorker!: WasmApp;
  private threadpoolWorkerCanvas!: HTMLCanvasElement;
  // private threadpoolWorkerLatestDrawData: Uint8Array | null = null;
  private threadpoolWorkerLatestDrawData: any = null;
  ////////////////////////////////////////////////////////////////////////////////

  constructor(
    private attachedApp: AttachedApp,
    private poolService: ThreadPool,
    @Inject(DOCUMENT) private document: Document
  ) {
    const window = document.defaultView!;
    this.pixelsPerPoint = window.devicePixelRatio!;
  }

  ngOnInit(): void {
    ////////////// FOR CLASSIC WORKER /////////////////////////////////////////////
    // this.classicWorker = new Worker(new URL('../workers/classic.worker', import.meta.url));
    const workerPath = new URL('../workers/classic.worker', import.meta.url);
    const pool = workerpool.pool(
      workerPath.href as any,
      {
        minWorkers: 'max', // Pre-spawn all workers for immediate availability.
        maxWorkers: Math.max(1, 4),
        workerType: 'web',
        workerOpts: { type: 'module' }
      }
    );
    console.log(pool)

    this.attachedApp.attachedApp$
      .pipe(
        filter(apps => apps != null),
        take(1),
        tap(apps => this.classicWorker.postMessage({ command: 'receive_compiled_wasm', content: apps.wasmModule }))
      ).subscribe();

    this.classicWorker.onmessage = ({ data }) => {
      const { command, content } = data;
      switch (command) {
        case 'computed':
          this.classicWorkerLatestDrawData = content;
          break
        case 'ready':
          this.attachedApp.attachedApp$
            .pipe(
              filter(apps => apps != null),
              take(1),
              tap(apps => {
                this.wasmAppForClassicWorker = new apps.WasmApp('classic_worker_canvas');
                this.classicWorkerCanvas = this.document.getElementById('classic_worker_canvas') as any;
                this.classicWorkerLatestDrawData = content;
                this.renderWithClassicWorker();
              })).subscribe();
      }
    }
    ///////////////////////////////////////////////////////////////////////////////

    ////////////// FOR THREADPOOL WORKER //////////////////////////////////////////
    this.attachedApp.attachedApp$
      .pipe(
        filter(apps => apps != null),
        take(1),
        tap(async apps => {
          // First, ensure the entire worker pool is initialized with the WASM module.
          // We await this promise to guarantee no computation happens before setup is complete.
          await this.poolService.initialize(apps.wasmModule);

          // Initialize the main-thread part of the WASM application.
          this.wasmAppForThreadpoolWorker = new apps.WasmApp('threadpool_worker_canvas');
          this.threadpoolWorkerCanvas = this.document.getElementById('threadpool_worker_canvas') as HTMLCanvasElement;

          // Start the render loop.
          this.renderWithThreadpoolWorker();
        })
      ).subscribe();
    ///////////////////////////////////////////////////////////////////////////////
  }

  ////////////// FOR CLASSIC WORKER ///////////////////////////////////////////////
  renderWithClassicWorker(): void {
    let lastTime = 0;
    const renderLoop = (currentTime: number) => {
      const [canvasWidth, canvasHeight] = [
        this.classicWorkerCanvas.width,
        this.classicWorkerCanvas.height
      ];
      const currentTimeInSeconds = currentTime * 0.001;
      const dt = currentTimeInSeconds - (lastTime * 0.001) || (1 / 60);
      lastTime = currentTime;
      this.classicWorker.postMessage({
        command: 'compute',
        content: { canvasWidth, canvasHeight, dt, pixelsPerPoint: this.pixelsPerPoint }
      });
      this.wasmAppForClassicWorker.draw(this.classicWorkerLatestDrawData?.buffer as ArrayBuffer);
      requestAnimationFrame(renderLoop);
    };
    if (this.isAnimating) requestAnimationFrame(renderLoop);
  }
  /////////////////////////////////////////////////////////////////////////////////


  ////////////// FOR THREADPOOL WORKER ////////////////////////////////////////////
  renderWithThreadpoolWorker(): void {
    let lastTime = 0;
    const renderLoop = async (currentTime: number) => {
      if (!this.isAnimating) {
        return;
      }
      const [canvasWidth, canvasHeight] = [
        this.threadpoolWorkerCanvas.width,
        this.threadpoolWorkerCanvas.height
      ];
      const currentTimeInSeconds = currentTime * 0.001;
      const dt = currentTimeInSeconds - (lastTime * 0.001) || (1 / 60);
      lastTime = currentTime;

      try {
        // Use the service's proxy to call the 'compute' function on an available worker.
        // This returns a promise that resolves with the computed data.
        // The `await` ensures we get the data before attempting to update our state.
        const workerProxy = await this.poolService.workerProxy;
        const data = await workerProxy.compute(
          canvasWidth,
          canvasHeight,
          dt,
          this.pixelsPerPoint
        );
        this.threadpoolWorkerLatestDrawData = data;
      } catch (error) {
        console.error('Error during worker computation:', error);
      }
      // Draw the latest available data to the canvas.
      // This happens on the main thread and should be fast.
      if (this.threadpoolWorkerLatestDrawData) {
        this.wasmAppForThreadpoolWorker.draw(this.threadpoolWorkerLatestDrawData.buffer as ArrayBuffer);
      }
      // Request the next frame.
      requestAnimationFrame(renderLoop);
    };
    // Kick off the loop.
    requestAnimationFrame(renderLoop);
  }
  /////////////////////////////////////////////////////////////////////////////////

  ngOnDestroy(): void {
    // Set the flag to false to stop the animation loop.
    this.isAnimating = false;
    // The ThreadPool service's ngOnDestroy will be called automatically by Angular's DI system,
    // which will terminate the pool gracefully.
  }
}


