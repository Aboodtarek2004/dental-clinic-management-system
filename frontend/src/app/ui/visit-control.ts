import { appointmentNames } from '../core/contracts';
import { AppointmentStatus, type Appointment, type BookingStatus, type Plan } from '../core/models';
import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { ClinicStore, errorText } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import { canBegin, entryKey, isRunning, timeOf } from '../core/visit-timing';
import { Dialog } from './dialog';
import { Feedback } from './feedback';
import { Icon } from './icon';
import { SessionFinish } from './session-finish';
import type { SessionSource } from '../core/session-outcome';
@Component({
  selector: 'ui-visit-control',
  imports: [SessionFinish, Dialog, Icon],
  template: `@if (visit(); as v) {
    @if (running(v) || canBegin(v, store.today())) {
      <button
        type="button"
        class="btn clock"
        [class.end]="running(v)"
        [disabled]="busy() || disabled()"
        (click)="update(v)"
        [attr.aria-label]="
          i18n.t(running(v) ? 'Patient out' : 'Patient in') + ' · ' + store.patientName(v.patientId)
        "
      >
        <ui-icon [name]="running(v) ? 'stop' : 'play'" />
        {{ i18n.t(running(v) ? 'Patient out' : 'Patient in') }}
      </button>
      @if (running(v)) {
        <button
          type="button"
          class="row-link undo"
          [disabled]="busy() || disabled()"
          [attr.aria-label]="i18n.t('Undo session start') + ' · ' + store.patientName(v.patientId)"
          (click)="askUndo(v)"
        >
          {{ i18n.t('Undo session start') }}
        </button>
      }
      @if (error() && !undoing()) {
        <small role="alert">{{ i18n.label(error()) }}</small>
      }
    }
    @if (undoing(); as original) {
      <ui-dialog [heading]="i18n.t('Undo session start?')" (dismissed)="cancelUndo()">
        <div class="stack undo-details">
          <div>
            <strong
              ><bdi>{{ store.patientName(original.patientId) }}</bdi></strong
            >
            · {{ store.roomName(original.roomId) }} · {{ i18n.t('Entry') }}
            <bdi dir="ltr">{{ i18n.time(timeOf(original.actualStart!)) }}</bdi>
          </div>
          @if (original.activeEntry; as entry) {
            <p>
              {{
                i18n.t('The appointment will return to {status}.', {
                  status: i18n.label(appointmentNames[entry.previousStatus]),
                })
              }}
            </p>
          } @else {
            <label class="field">
              {{ i18n.t('Choose the appointment status before entry') }}
              <select
                #previous
                (change)="
                  legacyStatus.set(
                    previous.value === 'Pending'
                      ? AppointmentStatus.Pending
                      : AppointmentStatus.Confirmed
                  )
                "
              >
                <option value="Confirmed">{{ i18n.label('Confirmed') }}</option>
                <option value="Pending">{{ i18n.label('Pending') }}</option>
              </select>
            </label>
          }
          <p>
            {{ i18n.t('The entry time will be removed. No session or duration will be recorded.') }}
          </p>
          @if (error()) {
            <p class="message error" role="alert">{{ i18n.label(error()) }}</p>
          }
          <div class="form-actions">
            <button class="btn" type="button" [disabled]="busy()" (click)="cancelUndo()">
              {{ i18n.t('Keep session running') }}
            </button>
            <button
              class="btn primary"
              type="button"
              [disabled]="busy() || !!error()"
              (click)="undo(original)"
            >
              {{ i18n.t('Confirm undo') }}
            </button>
          </div>
        </div>
      </ui-dialog>
    }
    @if (finishing(); as dialog) {
      <session-finish
        [plan]="dialog.plan"
        [source]="dialog.source"
        (dismissed)="finishing.set(null)"
        (saved)="finishing.set(null); done.emit()"
      />
    }
  }`,
  styles: `
    :host {
      display: inline-block;
      max-width: 100%;
    }
    :host:empty {
      display: none;
    }
    .undo {
      display: block;
      font-size: 0.82rem;
      margin: 4px auto 0;
      padding: 4px;
      text-align: center;
      white-space: normal;
    }
    .undo-details {
      color: var(--navy);
      text-align: start;
      font-size: 1rem;
      font-weight: 400;
      white-space: normal;
    }
    .undo-details p {
      margin: 0;
    }
    .clock {
      background: var(--positive-soft);
      border: 1px solid var(--positive-border);
      color: var(--positive);
      padding: 6px 11px;
      font-size: 0.85rem;
      white-space: nowrap;
      min-height: 34px;
    }
    .clock:hover {
      background: color-mix(in srgb, var(--positive) 12%, var(--positive-soft));
    }
    @container schedule (min-width: 0px) {
      :host {
        width: 7.35rem;
      }
      .clock {
        width: 100%;
        padding-inline: 6px;
        gap: 5px;
        font-size: 0.79rem;
      }
      .undo {
        margin-top: 2px;
        padding: 2px;
        font-size: 0.75rem;
      }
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
      color: var(--negative);
      white-space: normal;
      max-width: 230px;
    }
  `,
})
export class VisitControl {
  readonly AppointmentStatus = AppointmentStatus;
  readonly appointmentNames = appointmentNames;
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  private readonly destroyRef = inject(DestroyRef);
  readonly visit = input.required<Appointment>();
  readonly disabled = input(false);
  readonly finishing = signal<{ plan: Plan; source: SessionSource } | null>(null);
  readonly undoing = signal<Appointment | null>(null);
  readonly legacyStatus = signal<BookingStatus>(AppointmentStatus.Confirmed);
  readonly timeOf = timeOf;
  readonly done = output<void>();
  readonly busy = signal(false);
  readonly error = signal('');
  readonly canBegin = canBegin;
  readonly running = isRunning;
  askUndo(v: Appointment) {
    if (this.busy() || this.disabled() || this.finishing() || !isRunning(v)) return;
    this.error.set('');
    this.legacyStatus.set(AppointmentStatus.Confirmed);
    this.undoing.set(v);
  }
  cancelUndo() {
    if (this.busy()) return;
    this.error.set('');
    this.undoing.set(null);
  }
  async undo(original: Appointment) {
    if (this.busy() || this.disabled() || this.undoing() !== original) return;
    this.busy.set(true);
    try {
      await this.store.undoVisitStart(original, this.legacyStatus());
      this.undoing.set(null);
      this.feedback.show('Session start undone.');
      if (!this.destroyRef.destroyed) this.done.emit();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  async update(v: Appointment) {
    if (this.busy() || this.disabled() || this.finishing() || this.undoing()) return;
    this.error.set('');
    const end = isRunning(v);
    if (end && v.planId && this.store.clinical()) {
      const plan = this.store.plans().find((p) => p.id === v.planId);
      if (!plan) {
        this.error.set('Treatment plan unavailable.');
        return;
      }
      this.finishing.set({
        plan,
        source: { kind: 'exit', visitId: v.id, entryId: entryKey(v), at: Date.now() },
      });
      return;
    }
    this.busy.set(true);
    try {
      await this.store.visitClock(v.id, end ? 'end' : 'start', '', end ? entryKey(v) : undefined);
      this.feedback.show(end ? 'Exit recorded.' : 'Entry recorded.');
      if (!this.destroyRef.destroyed) this.done.emit();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
