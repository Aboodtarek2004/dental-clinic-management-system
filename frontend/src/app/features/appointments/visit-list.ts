import { VisitType, AppointmentStatus, Appointment, appointmentStatuses } from '../../core/models';
import { appointmentLabel, isRunning, isPast, timings } from '../../core/visit-timing';
import { visitNames, appointmentNames, visitTypes } from '../../core/contracts';
import { Component, computed, inject, input, output, signal, DestroyRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { patientMatcher } from '../../core/i18n/search';
import { Badge } from '../../ui/badge';
import { VisitTime } from '../../ui/visit-time';
import { AllergyAlert } from '../../ui/allergy-alert';
import { VisitControl } from '../../ui/visit-control';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'visit-list',
  imports: [FormsModule, RouterLink, Badge, VisitTime, VisitControl, AllergyAlert, Icon],
  templateUrl: './visit-list.html',
  styleUrl: './visit-list.css',
})
export class VisitList {
  readonly visitNames = visitNames;
  readonly appointmentNames = appointmentNames;
  readonly appointmentLabel = appointmentLabel;
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  readonly rows = input.required<Appointment[]>();
  readonly past = input(false);
  readonly edit = output<Appointment>();
  readonly query = signal('');
  readonly type = signal<VisitType | ''>('');
  readonly status = signal<AppointmentStatus | 'running' | ''>('');
  readonly from = signal('');
  readonly to = signal('');
  readonly now = signal(Date.now());
  readonly limit = signal(40);
  readonly types = visitTypes;
  readonly statuses = appointmentStatuses;
  constructor() {
    const timer = window.setInterval(() => this.now.set(Date.now()), 30000);
    inject(DestroyRef).onDestroy(() => window.clearInterval(timer));
  }
  readonly matches = computed(() => {
    const match = patientMatcher(this.query());
    const result = this.rows().filter((v) => {
      const p = this.store.patient(v.patientId);
      return (
        (!this.past() ||
          (isPast(v, this.now()) &&
            (!this.from() || v.date >= this.from()) &&
            (!this.to() || v.date <= this.to()))) &&
        (!this.status() ||
          (isRunning(v) ? this.status() === 'running' : v.status === this.status())) &&
        (!this.type() || v.type === this.type()) &&
        !!p &&
        match(p)
      );
    });
    return this.past()
      ? result.sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start))
      : result;
  });
  readonly stats = computed(() => timings(this.matches()));
  clear() {
    this.query.set('');
    this.status.set('');
    this.type.set('');
    this.from.set('');
    this.to.set('');
    this.limit.set(40);
  }
}
