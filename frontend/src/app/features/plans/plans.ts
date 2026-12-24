import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { subtotal } from '../../core/finance';
import { VisitTime } from '../../ui/visit-time';
import { VisitControl } from '../../ui/visit-control';
import { AllergyAlert } from '../../ui/allergy-alert';
import { procedureRef } from '../../core/accounts';
import { Plan } from '../../core/models';
import { newId, timestampDate } from '../../core/date';
import { PlanStatus, planStatuses } from '../../core/models';
import { Icon } from '../../ui/icon';
import { Badge } from '../../ui/badge';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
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
    AllergyAlert,
  ],
  templateUrl: './plans.html',
})
export class Plans {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly store = inject(ClinicStore);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly feedback = inject(Feedback);
  readonly query = signal('');
  private readonly searchTerm = computed(() => searchText(this.query()));
  readonly status = signal('');
  readonly adding = signal(this.params.has('new'));
  readonly selected = signal(this.params.get('plan') ?? '');
  readonly preset = this.params.get('patient') ?? '';
  readonly tooth = this.params.get('tooth') ? Number(this.params.get('tooth')) : null;
  readonly dateOf = timestampDate;
  readonly note = signal('');
  readonly noteDate = signal(this.store.today());
  readonly writing = signal(false);
  readonly procedureNames = computed(() => {
    const p = this.plan();
    return new Map(p?.procedures.map((row, i) => [row.id ?? procedureRef(p.id, i), row.label]));
  });
  readonly booked = computed(() =>
    this.store
      .visits()
      .filter((v) => v.planId === this.selected())
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)),
  );
  readonly records = computed(() => this.plan()?.sessions.filter((s) => !s.appointmentId) ?? []);
  readonly visitNotes = computed(
    () =>
      new Map(
        (this.plan()?.sessions ?? [])
          .filter((s) => s.appointmentId)
          .map((s) => [s.appointmentId, s.note]),
      ),
  );
  count(plan: Plan) {
    return plan.sessions.filter((s) => !s.labOrderId).length;
  }
  readonly error = signal('');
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
    this.writing.set(false);
    this.noteDate.set(this.store.today());
    this.note.set('');
    this.error.set('');
  }
  changeStatus(status: PlanStatus): void {
    this.posting.set({ next: status });
  }
  async addSession(): Promise<void> {
    if (!this.noteDate() || this.noteDate() > this.store.today()) {
      this.error.set('Choose today or an earlier date.');
      return;
    }
    if (!this.note().trim()) {
      this.error.set('Enter a session note.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.mutate(
        (s) => ({
          ...s,
          plans: s.plans.map((p) =>
            p.id === this.selected()
              ? {
                  ...p,
                  sessions: [
                    {
                      id: newId(),
                      at:
                        this.noteDate() === this.store.today()
                          ? new Date().toISOString()
                          : this.noteDate(),
                      note: this.note().trim(),
                      author: this.store.profile().name,
                    },
                    ...p.sessions,
                  ],
                }
              : p,
          ),
        }),
        (api, next) => {
          const plan = next.plans.find((p) => p.id === this.selected())!;
          return api.plans.addSession(plan.id, plan.sessions[0]);
        },
      );
      this.note.set('');
      this.error.set('');
      this.writing.set(false);
      this.feedback.show('Session recorded.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
  print(): void {
    window.print();
  }
}
