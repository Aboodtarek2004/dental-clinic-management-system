import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { Appointment, appointmentStatuses, WaitEntry } from '../../core/models';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { newId } from '../../core/date';
import { visitTypes } from '../../core/seed';
import { Dialog } from '../../ui/dialog';
import { PatientPicker } from '../../ui/patient-picker';
import { Feedback } from '../../ui/feedback';
@Component({
  selector: 'appointment-editor',
  imports: [ReactiveFormsModule, RouterLink, Dialog, PatientPicker],
  templateUrl: './appointment-editor.html',
})
export class AppointmentEditor implements OnInit {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly visit = input<Appointment>();
  readonly date = input.required<string>();
  readonly patientId = input('');
  readonly waiting = input<WaitEntry>();
  readonly dismissed = output<void>();
  readonly saved = output<string>();
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly error = signal('');
  readonly types = visitTypes;
  readonly statuses = appointmentStatuses;
  readonly dentists = computed(() =>
    this.store.role() === 'Dentist' ? [this.store.profile()] : this.store.dentists(),
  );
  readonly form = inject(FormBuilder).nonNullable.group({
    patientId: ['', Validators.required],
    dentistId: ['', Validators.required],
    date: ['', Validators.required],
    start: ['09:00', Validators.required],
    minutes: [30, [Validators.required, Validators.min(15)]],
    type: ['Checkup', Validators.required],
    status: ['Confirmed' as Appointment['status'], Validators.required],
    notes: [''],
  });
  ngOnInit(): void {
    this.form.patchValue({
      date: this.date(),
      dentistId: this.dentists()[0]?.id ?? '',
      patientId: this.patientId(),
    });
    const waiting = this.waiting();
    if (waiting)
      this.form.patchValue({
        patientId: waiting.patientId,
        dentistId: waiting.dentistId,
        type: waiting.type,
      });
    const visit = this.visit();
    if (visit) this.form.patchValue(visit);
  }
  async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Select a patient and complete the appointment details.');
      return;
    }
    const value = this.form.getRawValue();
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.saveAppointment(
        { ...value, id: this.visit()?.id ?? newId() },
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
