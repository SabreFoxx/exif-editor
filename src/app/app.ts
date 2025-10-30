import { RouterOutlet } from '@angular/router';
import { AttachedApp } from '@src/services/attached-app';
import { ThreadPool } from '@src/services/thread-pool';
import { filter, switchMap, take, tap } from 'rxjs';
import {
  AfterViewInit,
  Component,
  DOCUMENT,
  Inject,
  OnDestroy,
  OnInit,
  signal
} from '@angular/core';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnInit, AfterViewInit, OnDestroy {
  protected readonly title = signal('exif-editor');
  private pixelsPerPoint!: number;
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
  ////////////// FOR CLASSIC WORKER ///////////////////////////////////////////////

  constructor(
    private attachedApp: AttachedApp,
    private pool: ThreadPool,
    @Inject(DOCUMENT) private document: Document
  ) { }

  ngOnInit(): void {
    const window = document.defaultView!;
    this.pixelsPerPoint = window.devicePixelRatio!;
  }

  ngAfterViewInit(): void {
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
    this.pool.isThreadpoolReady$
      .pipe(
        filter(Boolean),
        switchMap(() => this.attachedApp.attachedApp$),
        filter(apps => apps != null),
        take(1),
        tap(async apps => {
          const workerApi = this.pool.getNextWorker();
          this.wasmAppForThreadpoolWorker = new apps.WasmApp('threadpool_worker_canvas');
          this.threadpoolWorkerCanvas = this.document.getElementById('threadpool_worker_canvas') as any;
          this.threadpoolWorkerLatestDrawData = await workerApi.first();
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
      if (this.isAnimating) requestAnimationFrame(renderLoop);
    };
    if (this.isAnimating) requestAnimationFrame(renderLoop);
  }
  /////////////////////////////////////////////////////////////////////////////////

  ////////////// FOR THREADPOOL WORKER ////////////////////////////////////////////
  renderWithThreadpoolWorker(): void {
    let lastTime = 0;

    const renderLoop = async (currentTime: number) => {
      const [canvasWidth, canvasHeight] = [
        this.threadpoolWorkerCanvas.width,
        this.threadpoolWorkerCanvas.height
      ];
      const currentTimeInSeconds = currentTime * 0.001;
      const dt = currentTimeInSeconds - (lastTime * 0.001) || (1 / 60);
      lastTime = currentTime;
      const workerApi = this.pool.getNextWorker();
      workerApi.compute(canvasWidth, canvasHeight, dt, this.pixelsPerPoint)
        .then(data => this.threadpoolWorkerLatestDrawData = data)
      this.wasmAppForThreadpoolWorker.draw(this.threadpoolWorkerLatestDrawData?.buffer as ArrayBuffer);
      if (this.isAnimating) requestAnimationFrame(renderLoop);
    };
    if (this.isAnimating) requestAnimationFrame(renderLoop);
  }
  /////////////////////////////////////////////////////////////////////////////////

  ngOnDestroy(): void {
    this.classicWorker.terminate();
    this.isAnimating = false;
  }
}


