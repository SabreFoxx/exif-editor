import { RouterOutlet } from '@angular/router';
import { AttachedApp } from '../services/attached-app';
import { AfterViewInit, Component, DOCUMENT, Inject, OnDestroy, OnInit, signal } from '@angular/core';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnInit, AfterViewInit, OnDestroy {
  protected readonly title = signal('exif-editor');
  private pixelsPerPoint: number;
  private wasmApp!: WasmApp;
  private canvas!: HTMLCanvasElement;
  private worker: Worker;
  private latestDrawData: Uint8Array | null = null;

  constructor(
    private attachedAppService: AttachedApp,
    @Inject(DOCUMENT) private document: Document) {
    this.pixelsPerPoint = window.devicePixelRatio;
    this.worker = new Worker(new URL('./app.worker', import.meta.url));
  }

  ngOnInit(): void {
    this.worker.onmessage = ({ data }) => {
      const { command, content } = data;
      switch (command) {
        case 'ready':
          this.attachedAppService.attachedApp$.subscribe({
            next: apps => {
              if (apps != null) {
                this.wasmApp = new apps.WasmApp('the_canvas');
                this.canvas = this.document.getElementById('the_canvas') as HTMLCanvasElement;
                this.latestDrawData = content;
                this.render();
              }
            }
          })
          break
        case 'computed':
          this.latestDrawData = content;
      }
    }
  }

  ngAfterViewInit(): void { }

  render(): void {
    let lastTime = 0;

    const renderLoop = (currentTime: number) => {
      const canvasWidth = this.canvas.width;
      const canvasHeight = this.canvas.height;
      const currentTimeInSeconds = currentTime * 0.001;
      const dt = currentTimeInSeconds - (lastTime * 0.001) || (1 / 60);
      lastTime = currentTime;
      this.worker.postMessage({
        command: 'compute',
        content: { canvasWidth, canvasHeight, dt, pixelsPerPoint: this.pixelsPerPoint }
      });

      this.wasmApp.draw(this.latestDrawData?.buffer as ArrayBuffer);
      requestAnimationFrame(renderLoop);
    };

    requestAnimationFrame(renderLoop);
  }

  ngOnDestroy(): void {
    // @TODO stop renderer and worker
  }
}


