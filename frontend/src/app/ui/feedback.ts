import { Injectable, signal } from '@angular/core';
@Injectable({ providedIn: 'root' })
export class Feedback {
  readonly message = signal('');
  private timer?: number;
  show(message: string): void {
    window.clearTimeout(this.timer);
    this.message.set(message);
    this.timer = window.setTimeout(() => this.message.set(''), 4200);
  }
}
