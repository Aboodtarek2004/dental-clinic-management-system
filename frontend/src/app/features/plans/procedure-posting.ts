import { planNames } from '../../core/contracts';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { Plan, PlanStatus } from '../../core/models';
import { procedureStatus } from '../../core/procedures';
import { procedureRows, completionSessions } from '../../core/plan-sessions';
import { timestampDate } from '../../core/date';
import { postProcedures, quoteProcedure, ProcedureChange } from '../../core/doctor-accounting';
import { toFils } from '../../core/finance';
import { errorText } from '../../core/clinic-store';
import { Dialog } from '../../ui/dialog';
import { PostingDialog, PostingActions } from '../finance/account-ui';

@Component({
  selector: 'procedure-posting',
  imports: [ReactiveFormsModule, Dialog, PostingActions],
  templateUrl: './procedure-posting.html',
})
export class ProcedurePosting extends PostingDialog implements OnInit {
  readonly planNames = planNames;
  readonly plan = input.required<Plan>();
  readonly index = input<number>();
  readonly next = input<PlanStatus>();
  private readonly snapshot = this.store.data();
  private readonly day = this.store.today();
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    value: [0, [Validators.required, Validators.min(0)]],
    outcome: ['Completed' as ProcedureChange['status']],
    reason: [''],
  });
  private readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  ngOnInit() {
    const index = this.index();
    if (index !== undefined)
      this.form.controls.value.setValue(this.plan().procedures[index].fee / 1000);
  }
  private readonly outcomes = computed((): ProcedureChange[] => {
    const p = this.plan(),
      idx = this.index(),
      next = this.next(),
      v = this.values();
    if (idx !== undefined)
      return [{ index: idx, status: v.outcome ?? 'Completed', value: toFils(v.value ?? 0) }];
    return p.procedures.map((row, index) => {
      const old = procedureStatus(p, row);
      const status =
        next === PlanStatus.Cancelled
          ? 'Cancelled'
          : next === PlanStatus.Completed
            ? old === 'Cancelled' && p.status !== PlanStatus.Cancelled
              ? 'Cancelled'
              : 'Completed'
            : p.status === PlanStatus.Completed || p.status === PlanStatus.Cancelled
              ? 'Planned'
              : old;
      return { index, value: row.fee, status };
    });
  });
  readonly dateOf = timestampDate;
  readonly selections = signal<Record<number, string>>({});
  readonly sessionChoices = computed(() => {
    const plan = this.plan();
    const rows = procedureRows(plan);
    return this.outcomes()
      .filter(
        (c) => c.status === 'Completed' && procedureStatus(plan, rows[c.index]) !== 'Completed',
      )
      .map((c) => {
        const row = rows[c.index];
        const sessions = completionSessions(plan, row.id);
        const selected =
          this.selections()[row.index] ?? (sessions.length === 1 ? sessions[0].id : '');
        return { row, sessions, selected };
      })
      .filter((item) => item.sessions.length);
  });
  setSession(index: number, id: string) {
    this.selections.update((s) => ({ ...s, [index]: id }));
  }
  readonly changes = computed(() =>
    this.outcomes().map((change) => {
      const choice = this.sessionChoices().find((o) => o.row.index === change.index);
      return choice ? { ...change, completedSessionId: choice.selected } : change;
    }),
  );
  readonly preview = computed(() => {
    try {
      return {
        rows: this.changes().map((c) => quoteProcedure(this.snapshot, this.plan(), c)),
        error: '',
      };
    } catch (e) {
      return { rows: [], error: errorText(e) };
    }
  });
  readonly adjustment = computed(() => this.preview().rows.some((q) => q.adjust));
  readonly isCompleted = computed(() => {
    const i = this.index();
    return (
      i !== undefined && procedureStatus(this.plan(), this.plan().procedures[i]) === 'Completed'
    );
  });
  save() {
    const rows = this.preview().rows,
      reason = this.form.controls.reason.value;
    const expected = JSON.stringify([this.plan().status, this.plan().procedures, rows]);
    void this.submit(
      this.form.valid && !this.preview().error && (!this.adjustment() || !!reason.trim()),
      () =>
        this.store.mutate(
          (s) =>
            postProcedures(
              s,
              this.plan().id,
              this.changes(),
              this.day,
              reason,
              expected,
              this.next(),
            ),
          (api) =>
            api.plans.postProcedures(this.plan().id, this.changes(), this.day, reason, this.next()),
        ),
      !this.store.commissions()
        ? 'Treatment saved.'
        : this.preview().rows.some((q) => q.rate === null && q.value > 0)
          ? 'Treatment saved. Commission will post when the invoice rate is set.'
          : 'Treatment and earnings saved.',
    );
  }
}
