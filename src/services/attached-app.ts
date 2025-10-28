import { Injectable } from '@angular/core';
import { BehaviorSubject, fromEvent, map, take } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class AttachedApp {
  public attachedApp$ = new BehaviorSubject<typeof window.attachedWasmApp | null>(null);
  private event$ = fromEvent(window, 'AttachedWasmAppReady').pipe(
    map((event: any) => event.detail),
    take(1)
  ).subscribe(data => this.attachedApp$.next(data));
}
