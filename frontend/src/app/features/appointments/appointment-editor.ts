import { SessionReview } from '../reviews/session-review';
import { appointmentLabel, canBegin, canRemind, isRunning, timings } from '../../core/visit-timing';
import { visitNames, appointmentNames, visitTypes } from '../../core/contracts';
import {
  AppointmentStatus,
  PlanStatus,
  VisitType,
  Appointment,
  appointmentStatuses,
  WaitEntry,
} from '../../core/models';
import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { procedureRows } from '../../core/plan-sessions';
import { newId, minutesAt } from '../../core/date';
import { firstOpening, occupiesSlot } from '../../core/scheduling';
import { Dialog } from '../../ui/dialog';
import { PatientPicker } from '../../ui/patient-picker';
import { Feedback } from '../../ui/feedback';
import { AllergyAlert } from '../../ui/allergy-alert';
import { VisitTime } from '../../ui/visit-time';
import { VisitControl } from '../../ui/visit-control';
import { ReminderButton } from '../../ui/appointment-reminder';
import { TimeInput } from '../../ui/time-input';
@Component({
  selector: 'appointment-editor',
  imports: [
    SessionReview,
    ReactiveFormsModule,
    RouterLink,
    Dialog,
    PatientPicker,
    AllergyAlert,
    VisitTime,
    VisitControl,
    ReminderButton,
    TimeInput,
  ],
  templateUrl: './appointment-editor.html',
  styles: `
    @media (min-width: 710px) {
      .booking-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 10px;
      }
      .dual {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
      .dual > label:only-child {
        grid-column: 1/-1;
      }
    }
    .form-actions {
      padding: 12px 0;
      position: sticky;
      bottom: 0;
      background: var(--surface);
      z-index: 1;
    }
    .stack,
    form {
      gap: 12px;
    }
    @media (max-height: 850px) {
      form {
        gap: 8px;
      }
      .dual textarea {
        min-height: 44px;
      }
      .form-actions {
        padding: 9px 0;
      }
    }
    .ticket {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
      background: var(--canvas);
      padding: 14px;
      border-radius: 12px;
    }
    .ticket small {
      display: block;
    }
    .hint {
      border-inline-start: 3px solid #60b6a8;
      padding: 8px 12px;
      background: var(--positive-soft);
      color: var(--positive);
      font-size: 0.86rem;
    }
    .ticket p {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
})
export class AppointmentEditor implements OnInit {
  readonly visitNames = visitNames;
  readonly appointmentNames = appointmentNames;
  readonly appointmentLabel = appointmentLabel;
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly visit = input<Appointment>();
  readonly date = input.required<string>();
  readonly patientId = input('');
  readonly roomId = input('');
  readonly archived = input(false);
  readonly dentistId = input('');
  readonly planId = input('');
  readonly waiting = input<WaitEntry>();
  readonly dismissed = output<void>();
  readonly saved = output<string>();
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly error = signal('');
  readonly types = visitTypes;
  readonly AppointmentStatus = AppointmentStatus;
  readonly statuses = appointmentStatuses.filter((s) => s !== AppointmentStatus.Completed);
  readonly dentists = computed(() =>
    this.store.role() === 'Dentist' ? [this.store.profile()] : this.store.dentists(),
  );
  readonly running = isRunning;
  readonly canBegin = canBegin;
  readonly canRemind = canRemind;
  readonly readOnly = computed(() => {
    const v = this.visit();
    return (
      v &&
      (this.archived() ||
        v.date < this.store.today() ||
        !!v.actualStart ||
        v.status === AppointmentStatus.Completed)
    );
  });
  readonly form = inject(FormBuilder).nonNullable.group({
    patientId: ['', Validators.required],
    dentistId: ['', Validators.required],
    roomId: ['', Validators.required],
    planId: [''],
    date: ['', Validators.required],
    start: ['09:00', Validators.required],
    minutes: [30, [Validators.required, Validators.min(15)]],
    type: [VisitType.Consultation, Validators.required],
    status: [AppointmentStatus.Confirmed as Appointment['status'], Validators.required],
    notes: [''],
  });
  plans() {
    const value = this.form.controls.patientId.value;
    return this.store
      .plans()
      .filter(
        (p) =>
          p.patientId === value &&
          (p.id === this.visit()?.planId ||
            (p.status !== PlanStatus.Completed && p.status !== PlanStatus.Cancelled)),
      );
  }
  linkedPlan() {
    return this.plans().find((p) => p.id === this.form.controls.planId.value);
  }
  readonly session = computed(() => {
    const v = this.visit();
    return v?.planId
      ? this.store
          .plans()
          .find((p) => p.id === v.planId)
          ?.sessions.find((s) => s.appointmentId === v.id)
      : undefined;
  });
  readonly completed = computed(() => {
    const entry = this.session();
    const plan = this.store.plans().find((p) => p.id === this.visit()?.planId);
    return plan && entry
      ? procedureRows(plan).filter((r) => r.completedSessionId === entry.id)
      : [];
  });
  choosePatient(id: string) {
    this.form.patchValue({ patientId: id, planId: '' });
    this.form.markAsDirty();
  }
  choosePlan() {
    const plan = this.linkedPlan();
    if (plan) this.form.patchValue({ dentistId: plan.dentistId });
    this.error.set('');
  }
  chooseDentist() {
    const { dentistId, planId } = this.form.getRawValue();
    if (!this.plans().some((p) => p.id === planId && p.dentistId === dentistId))
      this.form.patchValue({ planId: '' });
  }
  // Availability is a hint. The store validates again inside the write lock.
  busyRooms() {
    const draft = this.form.getRawValue();
    const start = minutesAt(draft.start);
    return new Set(
      this.store
        .data()
        .appointments.filter(
          (v) =>
            v.id !== this.visit()?.id &&
            v.date === draft.date &&
            occupiesSlot(v.status) &&
            start < minutesAt(v.start) + v.minutes &&
            minutesAt(v.start) < start + draft.minutes,
        )
        .map((v) => v.roomId),
    );
  }
  history() {
    const { type, dentistId } = this.form.getRawValue();
    return timings(this.store.visits().filter((v) => v.type === type && v.dentistId === dentistId));
  }
  ngOnInit(): void {
    const waiting = this.waiting();
    this.form.patchValue({
      date: this.date() < this.store.today() ? this.store.today() : this.date(),
      dentistId: waiting?.dentistId || this.dentistId() || this.dentists()[0]?.id || '',
      patientId: waiting?.patientId ?? this.patientId(),
      type: waiting?.type ?? (this.planId() ? VisitType.FollowUp : VisitType.Consultation),
      planId: this.planId(),
    });
    if (this.planId()) this.choosePlan();
    const visit = this.visit();
    if (visit) this.form.patchValue(visit);
    else {
      const busy = this.busyRooms();
      const rooms = this.store.rooms();
      this.form.controls.roomId.setValue(
        this.roomId() || rooms.find((r) => !busy.has(r.id))?.id || rooms[0]?.id || '',
      );
    }
  }
  suggest() {
    const draft = this.form.getRawValue();
    const dentist = this.dentists().find((d) => d.id === draft.dentistId);
    const slot =
      dentist &&
      firstOpening(
        { ...draft, id: this.visit()?.id ?? '' },
        this.store.data().appointments,
        dentist,
        this.store.rooms().map((r) => r.id),
        new Date(),
      );
    if (!slot) {
      this.error.set(
        'No opening for this duration after the selected time. Try another day or dentist.',
      );
      return;
    }
    this.error.set('');
    this.form.patchValue(slot);
    this.form.markAsDirty();
    this.feedback.show('Time and room suggested. Review before booking.');
  }
  async save(): Promise<void> {
    if (this.readOnly()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Select a patient and complete the appointment details.');
      return;
    }
    const value = this.form.getRawValue();
    if (this.saving) return;
    this.saving = true;
    try {
      const source = this.visit() ?? this.waiting();
      await this.store.saveAppointment(
        {
          ...value,
          ...(source?.legacyVisitType && source.type === value.type
            ? { legacyVisitType: source.legacyVisitType }
            : {}),
          planId: value.planId || undefined,
          id: this.visit()?.id ?? newId(),
        },
        this.waiting()?.id,
      );
      this.feedback.show(this.visit() ? 'Appointment updated.' : 'Appointment booked.');
      this.saved.emit(value.date);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
