import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClinicStore } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import type { Appointment } from '../core/models';
import { canRemind } from '../core/visit-timing';
import { reminderUrl, whatsappNumber } from '../core/whatsapp';
import { Dialog } from './dialog';
import { Icon } from './icon';

@Component({
  selector: 'appointment-reminder',
  imports: [Dialog, FormsModule, Icon],
  templateUrl: './appointment-reminder.html',
  styles: `
    :host {
      display: contents;
      font-size: 1rem;
      text-align: start;
      white-space: normal;
      font-weight: 400;
    }
    .recipient {
      display: flex;
      align-items: center;
      gap: 12px;
      background: var(--positive-soft);
      padding: 12px 14px;
      border-radius: 12px;
      color: var(--positive);
      overflow-wrap: anywhere;
    }
    .recipient ui-icon {
      font-size: 1.45rem;
    }
    .recipient div {
      display: grid;
      gap: 3px;
    }
    .recipient span,
    small {
      font-size: 0.88rem;
      font-weight: 450;
    }
    small {
      color: var(--muted);
    }
    .send {
      background: #137044;
      color: white;
      border-color: #137044;
    }
    .send:hover {
      background: #0f5936;
    }
    textarea {
      resize: vertical;
      line-height: 1.65;
    }
  `,
})
class AppointmentReminder implements OnInit {
  readonly visit = input.required<Appointment>();
  readonly dismissed = output<void>();
  readonly i18n = inject(LanguageService);
  private readonly store = inject(ClinicStore);
  readonly phone = signal('');
  readonly message = signal('');
  readonly number = computed(() => whatsappNumber(this.phone()));
  readonly name = signal('');
  private savedPhone = '';
  readonly expired = signal(false);
  readonly stale = computed(() => this.expired() || !this.isCurrent(this.store.now()));

  ngOnInit() {
    const v = this.visit();
    const patient = this.store.patient(v.patientId);
    this.name.set(patient?.name ?? '');
    this.savedPhone = patient?.phone ?? '';
    const normalized = whatsappNumber(this.savedPhone);
    this.phone.set(normalized ? '+' + normalized : this.savedPhone);
    this.message.set(
      this.i18n.t(
        'Hello! A reminder of your appointment at the dental clinic on {date} at {time}. Please reply to confirm or reschedule. Thank you!',
        { date: this.i18n.date(v.date, 'long'), time: this.i18n.time(v.start) },
      ),
    );
  }

  private isCurrent(now: number): boolean {
    const v = this.visit();
    const current = this.store.visits().find((a) => a.id === v.id);
    const patient = this.store.patient(v.patientId);
    return (
      !!current &&
      this.store.canOpenPatient(v.patientId) &&
      current.patientId === v.patientId &&
      current.date === v.date &&
      current.start === v.start &&
      canRemind(current, now) &&
      patient?.name === this.name() &&
      (patient.phone ?? '') === this.savedPhone
    );
  }

  open() {
    if (!this.isCurrent(Date.now())) {
      this.expired.set(true);
      return;
    }
    const url = reminderUrl(this.phone(), this.message());
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
    this.dismissed.emit();
  }
}

@Component({
  selector: 'ui-reminder-button',
  imports: [AppointmentReminder, Icon],
  template: `
    @let v = visit();
    @if (
      canRemind(v, store.now()) &&
      (store.intake() || (store.role() === 'Dentist' && v.dentistId === store.profile().id)) &&
      store.patient(v.patientId)
    ) {
      <button
        type="button"
        class="btn remind"
        [disabled]="disabled()"
        [title]="i18n.t('Send reminder via WhatsApp')"
        [attr.aria-label]="
          i18n.t('Send reminder via WhatsApp') + ' · ' + store.patientName(v.patientId)
        "
        (click)="reminding.set(v)"
      >
        <ui-icon name="message-phone" />
        <span>{{ i18n.t(fullLabel() ? 'Send reminder via WhatsApp' : 'WhatsApp') }}</span>
      </button>
    }
    @if (reminding(); as original) {
      <appointment-reminder [visit]="original" (dismissed)="reminding.set(null)" />
    }
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    :host:empty {
      display: none;
    }
    .remind {
      color: var(--positive);
      border-color: var(--positive-border);
      font-size: 0.85rem;
      padding: 6px 11px;
      min-height: 34px;
      gap: 6px;
    }
    .remind:hover {
      background: var(--positive-soft);
      border-color: #5ca678;
    }
    @container schedule (max-width: 780px) {
      .remind {
        padding: 0;
        width: 34px;
        border-radius: 50%;
        font-size: 1rem;
      }
      .remind span {
        display: none;
      }
    }
  `,
})
export class ReminderButton {
  readonly visit = input.required<Appointment>();
  readonly disabled = input(false);
  readonly fullLabel = input(false);
  readonly canRemind = canRemind;
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly reminding = signal<Appointment | null>(null);
}
