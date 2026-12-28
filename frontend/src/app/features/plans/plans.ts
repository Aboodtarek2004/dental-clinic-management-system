import { AppointmentStatus, Plan, PlanStatus, planStatuses } from '../../core/models';
import { appointmentLabel } from '../../core/visit-timing';
import { planNames } from '../../core/contracts';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore } from '../../core/clinic-store';
import { subtotal } from '../../core/finance';
import { VisitTime } from '../../ui/visit-time';
import { VisitControl } from '../../ui/visit-control';
import { ReminderButton } from '../../ui/appointment-reminder';
import { AllergyAlert } from '../../ui/allergy-alert';
import { SessionFinish } from '../../ui/session-finish';
import { procedureRows, sessionProgress } from '../../core/plan-sessions';
import type { SessionSource } from '../../core/session-outcome';
import { timestampDate } from '../../core/date';
import { Icon } from '../../ui/icon';
import { Badge } from '../../ui/badge';
import { Dialog } from '../../ui/dialog';
import { PlanEditor } from './plan-editor';
import { ProcedurePosting } from './procedure-posting';
import { procedureStatus } from '../../core/doctor-accounting';
@Component({
  selector: 'app-plans',
  imports: [
    FormsModule,
    RouterLink,
    Icon,
    Badge,
    Dialog,
    PlanEditor,
    ProcedurePosting,
    VisitTime,
    VisitControl,
    ReminderButton,
    SessionFinish,
    AllergyAlert,
  ],
  templateUrl: './plans.html',
})
export class Plans {
  readonly AppointmentStatus = AppointmentStatus;
  readonly PlanStatus = PlanStatus;
  readonly planNames = planNames;
  readonly appointmentLabel = appointmentLabel;
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly query = signal('');
  private readonly searchTerm = computed(() => searchText(this.query()));
  readonly status = signal<PlanStatus | ''>('');
  readonly adding = signal(this.params.has('new'));
  readonly selected = signal(this.params.get('plan') ?? '');
  readonly preset = this.params.get('patient') ?? '';
  readonly tooth = this.params.get('tooth') ? Number(this.params.get('tooth')) : null;
  readonly dateOf = timestampDate;
  readonly writing = signal<SessionSource | null>(null);
  readonly rows = computed(() => {
    const plan = this.plan();
    return plan ? procedureRows(plan) : [];
  });
  readonly visits = computed(() => this.store.visits().filter((v) => v.planId === this.selected()));
  readonly progress = computed(() => {
    const plan = this.plan();
    return plan && this.rows().length === 1
      ? sessionProgress(plan, this.rows()[0].id, this.visits(), this.store.today())
      : undefined;
  });
  readonly history = computed(() => {
    const visits = new Map(this.visits().map((v) => [v.id, v]));
    const rows = this.rows();
    return [...(this.plan()?.sessions ?? [])]
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((entry) => ({
        entry,
        visit: entry.appointmentId ? visits.get(entry.appointmentId) : undefined,
        completed: rows.filter((row) => row.completedSessionId === entry.id),
        previous: rows.filter(
          (row) => entry.procedureIds?.includes(row.id) && row.completedSessionId !== entry.id,
        ),
      }));
  });
  readonly appointments = computed(() => {
    const logged = new Set(this.plan()?.sessions.map((s) => s.appointmentId));
    return this.visits()
      .filter((v) => !logged.has(v.id))
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  });
  count(plan: Plan) {
    return plan.sessions.filter((s) => !s.labOrderId).length;
  }
  readonly statuses = planStatuses;
  readonly procedureStatus = procedureStatus;
  readonly posting = signal<{ index?: number; next?: PlanStatus } | null>(null);
  readonly total = subtotal;
  readonly list = computed(() =>
    this.store
      .plans()
      .filter(
        (p) =>
          (!this.status() || p.status === this.status()) &&
          searchText(p.title + ' ' + p.id + ' ' + this.store.patientName(p.patientId)).includes(
            this.searchTerm(),
          ),
      ),
  );
  readonly plan = computed(() => this.store.plans().find((p) => p.id === this.selected()));
  readonly labOrders = computed(() =>
    this.store.labOrders().filter((o) => o.planId === this.selected()),
  );
  readonly invoice = computed(() =>
    this.store.data().invoices.find((i) => i.planId === this.selected()),
  );
  open(id: string): void {
    this.selected.set(id);
    this.writing.set(null);
  }
  changeStatus(status: PlanStatus): void {
    this.posting.set({ next: status });
  }
  print(): void {
    window.print();
  }
}
