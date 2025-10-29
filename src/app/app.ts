import { RouterOutlet } from '@angular/router';
import { AttachedApp } from '@src/services/attached-app';
import { Component, DOCUMENT, Inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ThreadPool } from '@src/services/thread-pool';
import { filter, take, tap } from 'rxjs';
import { Transfer } from 'threads';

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
  private threadpoolWorkerLatestDrawData: Uint8Array | null = null;
  private subscription!: any;
  ////////////// FOR CLASSIC WORKER ///////////////////////////////////////////////

  constructor(
    private attachedApp: AttachedApp,
    private pool: ThreadPool,
    @Inject(DOCUMENT) private document: Document
  ) {
    const window = document.defaultView!;
    this.pixelsPerPoint = window.devicePixelRatio!;
  }

  ngOnInit(): void {
    ////////////// FOR CLASSIC WORKER /////////////////////////////////////////////
    this.classicWorker = new Worker(new URL('../workers/classic.worker', import.meta.url));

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
        tap(apps => {
          this.pool.queue(async worker => {
            await worker.receiveCompiledWasm(Transfer(apps.wasmModule))
            this.wasmAppForThreadpoolWorker = new apps.WasmApp('threadpool_worker_canvas');
            this.threadpoolWorkerCanvas = this.document.getElementById('threadpool_worker_canvas') as any;
            this.subscription = worker.triangles()
              .subscribe((data: Uint8Array) => this.threadpoolWorkerLatestDrawData = data);
            await worker.triangles(); // ensure it's ready before render
            this.renderWithThreadpoolWorker();
          })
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
    const renderLoop = (currentTime: number) => {
      const [canvasWidth, canvasHeight] = [
        this.threadpoolWorkerCanvas.width,
        this.threadpoolWorkerCanvas.height
      ];
      const currentTimeInSeconds = currentTime * 0.001;
      const dt = currentTimeInSeconds - (lastTime * 0.001) || (1 / 60);
      lastTime = currentTime;
      this.pool.queue(worker => worker.compute(canvasWidth, canvasHeight, dt, this.pixelsPerPoint))
      this.wasmAppForThreadpoolWorker.draw(this.threadpoolWorkerLatestDrawData?.buffer as ArrayBuffer);
      requestAnimationFrame(renderLoop);
    };
    if (this.isAnimating) requestAnimationFrame(renderLoop);
  }
  /////////////////////////////////////////////////////////////////////////////////

  ngOnDestroy(): void {
    this.pool.queue(worker => worker.clearComputeStream());
    this.classicWorker.terminate();
    this.isAnimating = false;
    this.subscription?.unsubscribe();
  }
}


