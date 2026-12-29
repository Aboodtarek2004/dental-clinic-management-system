import { Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../../core/clinic-store';
import { planNames } from '../../core/contracts';
import { initials } from '../../core/date';
import { procedureStatus } from '../../core/doctor-accounting';
import { subtotal } from '../../core/finance';
import { LanguageService } from '../../core/i18n/language';
import { searchText } from '../../core/i18n/search';
import { PlanStatus, planStatuses } from '../../core/models';
import { sessionCount } from '../../core/plan-sessions';
import { Badge } from '../../ui/badge';
import { Icon } from '../../ui/icon';
import { ListFilters } from '../../ui/list-filters';

const statusIcons: Record<PlanStatus, string> = {
  [PlanStatus.InProgress]: 'clock',
  [PlanStatus.Completed]: 'check-ring',
  [PlanStatus.Cancelled]: 'x-ring',
};

@Component({
  selector: 'plan-list',
  imports: [FormsModule, RouterLink, Badge, Icon, ListFilters],
  templateUrl: './plan-list.html',
  styleUrls: ['../../ui/record-table.css', './plan-list.css'],
})
export class PlanList {
  private readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  readonly details = output<string>();
  readonly sessions = output<string>();
  readonly planNames = planNames;
  readonly query = signal('');
  readonly dentist = signal('');
  readonly status = signal<PlanStatus | ''>('');

  private readonly rows = computed(() =>
    this.store.plans().map((plan) => {
      const patient = this.store.patientName(plan.patientId);
      const doctor = this.store.staffName(plan.dentistId);
      const procedures = plan.procedures.map((p) => procedureStatus(plan, p));
      return {
        plan,
        patient,
        doctor,
        initials: initials(patient),
        tint: plan.patientId.charCodeAt(plan.patientId.length - 1) % 5,
        search: searchText([plan.title, plan.id, patient, plan.patientId, doctor].join(' ')),
        total: procedures.filter((s) => s !== 'Cancelled').length,
        done: procedures.filter((s) => s === 'Completed').length,
        sessions: sessionCount(plan),
        amount: subtotal(plan.procedures),
      };
    }),
  );

  // Retain former dentists with plans, scoped to the current user's visible records.
  readonly dentists = computed(() =>
    [...new Map(this.rows().map((row) => [row.plan.dentistId, row.doctor]))].sort((a, b) =>
      a[1].localeCompare(b[1]),
    ),
  );
  private readonly matches = computed(() => {
    const dentist = this.dentist();
    const term = searchText(this.query());
    return this.rows().filter(
      (row) => (!dentist || row.plan.dentistId === dentist) && row.search.includes(term),
    );
  });
  readonly tabs = computed(() => {
    const rows = this.matches();
    return [
      { status: '' as const, label: 'All plans', icon: 'layers', count: rows.length },
      ...planStatuses.map((status) => ({
        status,
        label: planNames[status],
        icon: statusIcons[status],
        count: rows.filter((row) => row.plan.status === status).length,
      })),
    ];
  });
  readonly visible = computed(() => {
    const status = this.status();
    return status ? this.matches().filter((row) => row.plan.status === status) : this.matches();
  });

  clearFilters() {
    this.status.set('');
    this.dentist.set('');
    this.query.set('');
  }
}
