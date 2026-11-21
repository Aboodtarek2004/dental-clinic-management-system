import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { initials, minutesAt, newId } from '../../core/date';
import { Role, roles, Staff } from '../../core/models';
import { occupiesSlot } from '../../core/scheduling';
import { Badge } from '../../ui/badge';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';
@Component({
  selector: 'app-staff',
  imports: [ReactiveFormsModule, Badge, Dialog, Icon],
  templateUrl: './staff.html',
})
export class StaffPage {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly roles = roles;
  readonly initials = initials;
  readonly editing = signal(false);
  readonly selected = signal('');
  readonly error = signal('');
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    role: ['Dentist' as Role, Validators.required],
    active: [true],
    start: ['08:00', Validators.required],
    end: ['18:00', Validators.required],
  });
  open(s?: Staff): void {
    this.selected.set(s?.id ?? '');
    this.form.reset();
    if (s) this.form.patchValue(s);
    this.error.set('');
    this.editing.set(true);
  }
  async save(): Promise<void> {
    const v = this.form.getRawValue();
    if (this.form.invalid || !v.name.trim() || v.start >= v.end) {
      this.error.set('Enter a name, valid email and working hours ending after the start.');
      return;
    }
    const id = this.selected() || newId();
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.mutate((s) => {
        if (
          s.staff.some(
            (person) => person.id !== id && person.email.toLowerCase() === v.email.toLowerCase(),
          )
        )
          throw new Error('This email belongs to another staff member.');
        if (id === this.store.profile().id && (!v.active || v.role !== this.store.role()))
          throw new Error('Keep the current administrator profile active.');
        const assigned =
          s.patients.some((p) => p.dentistId === id) || s.plans.some((p) => p.dentistId === id);
        if (assigned && v.role !== 'Dentist')
          throw new Error('Reassign this dentist’s patients and plans before changing their role.');
        const blocked = s.appointments.some(
          (a) =>
            a.dentistId === id &&
            a.date >= this.store.today() &&
            occupiesSlot(a.status) &&
            a.status !== 'Completed' &&
            (!v.active ||
              v.role !== 'Dentist' ||
              a.start < v.start ||
              minutesAt(a.start) + a.minutes > minutesAt(v.end)),
        );
        if (blocked)
          throw new Error(
            'Reschedule this dentist’s affected appointments before changing availability.',
          );
        const person = { ...v, id, name: v.name.trim(), email: v.email.trim() };
        return {
          ...s,
          staff: this.selected()
            ? s.staff.map((p) => (p.id === id ? person : p))
            : [...s.staff, person],
        };
      });
      this.editing.set(false);
      this.feedback.show('Staff member saved.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
