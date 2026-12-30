import { PagedTable } from '../../ui/paged-table';
import { RecordTools, Initials } from '../../ui/record-tools';
import { searchableName, searchText } from '../../core/i18n/search';
import { isRunning } from '../../core/visit-timing';
import { AppointmentStatus, Role, roles, Staff } from '../../core/models';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { minutesAt, newId } from '../../core/date';
import { setRate } from '../../core/account-store';
import { rateOn } from '../../core/accounts';
import { occupiesSlot } from '../../core/scheduling';
import { Badge } from '../../ui/badge';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';
import { TimeInput } from '../../ui/time-input';
import { nameControls, PersonNameFields } from '../../ui/person-name-fields';
import { completeName, nameRequired, savePerson } from '../../core/person-name';
import { DoctorPaySettings } from './doctor-pay-settings';
@Component({
  selector: 'app-staff',
  imports: [
    RecordTools,
    PagedTable,
    Initials,
    ReactiveFormsModule,
    Badge,
    Dialog,
    Icon,
    TimeInput,
    PersonNameFields,
    DoctorPaySettings,
  ],
  templateUrl: './staff.html',
})
export class StaffPage {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly roles = roles;
  readonly rateOn = rateOn;
  readonly confirming = signal(false);
  readonly paySettings = signal(false);
  private initialRate = '';
  history() {
    return this.store
      .data()
      .rates.filter((r) => r.doctorId === this.selected())
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  }
  readonly query = signal('');
  readonly rows = computed(() => {
    const term = searchText(this.query());
    const people = this.store.data().staff;
    return term
      ? people.filter((s) =>
          searchText(
            [searchableName(s), s.email, s.role, this.i18n.label(s.role)].join(' '),
          ).includes(term),
        )
      : people;
  });
  readonly editing = signal(false);
  readonly selected = signal('');
  readonly error = signal('');
  readonly form = inject(FormBuilder).nonNullable.group({
    ...nameControls(),
    email: ['', [Validators.required, Validators.email]],
    role: ['Dentist' as Role, Validators.required],
    active: [true],
    percent: [0],
    effectiveFrom: [this.store.today()],
    start: ['08:00', Validators.required],
    end: ['18:00', Validators.required],
  });
  open(s?: Staff): void {
    this.selected.set(s?.id ?? '');
    this.form.reset();
    if (s) this.form.patchValue(s);
    const rate = this.store.commissions()
      ? rateOn(this.store.data(), s?.id ?? '', this.store.today())
      : undefined;
    this.form.patchValue({
      percent: rate?.percent ?? 0,
      effectiveFrom: rate?.effectiveFrom ?? this.store.today(),
    });
    this.initialRate = rate ? JSON.stringify([rate.percent, rate.effectiveFrom]) : '';
    this.confirming.set(false);
    this.error.set('');
    this.editing.set(true);
  }
  async save(): Promise<void> {
    const v = this.form.getRawValue();
    if (!completeName(v)) {
      this.form.markAllAsTouched();
      this.error.set(nameRequired);
      return;
    }
    if (this.form.invalid || v.start >= v.end) {
      this.error.set('Enter a name, valid email and working hours ending after the start.');
      return;
    }
    const rateChanged =
      this.store.commissions() &&
      v.role === 'Dentist' &&
      this.initialRate !== JSON.stringify([v.percent, v.effectiveFrom]);
    if (rateChanged && !this.confirming()) {
      this.confirming.set(true);
      return;
    }
    const id = this.selected() || newId();
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.mutate(
        (s) => {
          if (
            s.staff.some(
              (person) => person.id !== id && person.email.toLowerCase() === v.email.toLowerCase(),
            )
          )
            throw new Error('This email belongs to another staff member.');
          if (id === this.store.profile().id && (!v.active || v.role !== this.store.role()))
            throw new Error('Keep the current administrator profile active.');
          const assigned =
            s.waiting.some((w) => w.dentistId === id) || s.plans.some((p) => p.dentistId === id);
          if (assigned && v.role !== 'Dentist')
            throw new Error('Reassign waiting visits and plans before changing this role.');
          const blocked = s.appointments.some(
            (a) =>
              a.dentistId === id &&
              (a.date >= this.store.today() || isRunning(a)) &&
              occupiesSlot(a.status) &&
              a.status !== AppointmentStatus.Completed &&
              (!v.active ||
                v.role !== 'Dentist' ||
                a.start < v.start ||
                minutesAt(a.start) + a.minutes > minutesAt(v.end)),
          );
          if (blocked)
            throw new Error(
              'Reschedule this dentist’s affected appointments before changing availability.',
            );
          const { percent, effectiveFrom, ...profile } = v;
          const previous = s.staff.find((p) => p.id === id);
          const person = savePerson({ ...profile, id, email: v.email.trim() }, previous?.name);
          const updated = {
            ...s,
            staff: this.selected()
              ? s.staff.map((p) => (p.id === id ? person : p))
              : [...s.staff, person],
          };
          return rateChanged ? setRate(updated, { doctorId: id, percent, effectiveFrom }) : updated;
        },
        (api, next, before) =>
          api.staff.save(
            next.staff.find((p) => p.id === id)!,
            before.staff.some((p) => p.id === id),
            rateChanged ? next.rates[0] : undefined,
          ),
      );
      this.editing.set(false);
      this.feedback.show('Staff member saved.');
    } catch (e) {
      this.confirming.set(false);
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
