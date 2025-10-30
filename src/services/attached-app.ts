import { DOCUMENT, Inject, Injectable } from '@angular/core';
import { BehaviorSubject, fromEvent, map, take } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class AttachedApp {
  public attachedApp$ = new BehaviorSubject<typeof window.attachedWasmApp | null>(null);

  constructor(@Inject(DOCUMENT) private document: Document) {
    const window = document?.defaultView;
    if (window?.attachedWasmApp) {
      this.attachedApp$.next(window.attachedWasmApp);
    } else if (window) {
      // listen in case it's coming late
      fromEvent(window, 'AttachedWasmAppReady').pipe(
        map((event: any) => event.detail),
        take(1)
      ).subscribe((attachedApp: typeof window.attachedWasmApp) => this.attachedApp$.next(attachedApp));
    } else {
      throw new Error("Cannot start app because it has no window context...");
    }
  }
}
