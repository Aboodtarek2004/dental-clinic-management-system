import { Component, inject, input, output, signal } from '@angular/core';
import { Appointment } from '../core/models';
import { ClinicStore, errorText } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import { canBegin, isRunning } from '../core/visit-timing';
import { Feedback } from './feedback';
@Component({
  selector: 'ui-visit-control',
  template: `@if (visit(); as v) {
    @if (running(v) || canBegin(v, store.today())) {
      <button
        type="button"
        class="btn"
        [class.end]="running(v)"
        [disabled]="busy() || disabled()"
        (click)="update(v)"
        [attr.aria-label]="
          i18n.t(running(v) ? 'Patient out' : 'Patient in') + ' · ' + store.patientName(v.patientId)
        "
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          @if (running(v)) {
            <rect x="3" y="3" width="10" height="10" rx="2" fill="currentColor" />
          } @else {
            <path d="M4 2L14 8L4 14Z" fill="currentColor" />
          }
        </svg>
        {{ i18n.t(running(v) ? 'Patient out' : 'Patient in') }}
      </button>
      @if (error()) {
        <small role="alert">{{ i18n.label(error()) }}</small>
      }
    }
  }`,
  styles: `
    :host {
      display: inline-block;
    }
    :host:empty {
      display: none;
    }
    .btn {
      background: #e4f7f2;
      border: 1px solid #91d4c3;
      color: #006658;
      padding: 6px 11px;
      font-size: 0.85rem;
      white-space: nowrap;
      min-height: 34px;
    }
    .btn:hover {
      background: #c5eee2;
    }
    .btn.end {
      background: #115f58;
      color: white;
      border-color: #115f58;
    }
    .btn.end:hover {
      background: #0a4f48;
    }
    small {
      display: block;
      color: #a12c39;
      white-space: normal;
      max-width: 230px;
    }
  `,
})
export class VisitControl {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly visit = input.required<Appointment>();
  readonly disabled = input(false);
  readonly note = input('');
  readonly done = output<void>();
  readonly busy = signal(false);
  readonly error = signal('');
  readonly canBegin = canBegin;
  readonly running = isRunning;
  async update(v: Appointment) {
    if (this.busy() || this.disabled()) return;
    this.busy.set(true);
    this.error.set('');
    const end = isRunning(v);
    try {
      await this.store.visitClock(v.id, end ? 'end' : 'start', this.note());
      this.feedback.show(end ? 'Exit recorded.' : 'Entry recorded.');
      this.done.emit();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
