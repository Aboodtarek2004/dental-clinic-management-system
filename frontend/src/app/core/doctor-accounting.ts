import { planStatuses } from './contracts';
import { commission, DoctorEarning, procedureRef, sumAmount } from './accounts';
import { invoiceForProcedure, procedureStatus } from './invoice-commission';
export { procedureStatus } from './invoice-commission';
import { newId } from './date';
import { ClinicData, Plan, PlanStatus } from './models';
import { completionSessions } from './plan-sessions';
export interface ProcedureChange {
  index: number;
  completedSessionId?: string;
  status: 'Planned' | 'Completed' | 'Cancelled';
  value: number;
}
export function quoteProcedure(s: ClinicData, p: Plan, change: ProcedureChange) {
  const row = p.procedures[change.index];
  if (!row || !Number.isSafeInteger(change.value) || change.value < 0)
    throw new Error('Enter a valid finalized value.');
  const id = row.id ?? procedureRef(p.id, change.index);
  const entries = s.earnings.filter((e) => e.procedureId === id);
  const prior = entries.find((e) => e.kind === 'Completion');
  // An older invoice can still carry terms. Salary mode never posts against them.
  const invoice = s.doctorCommissions === false ? undefined : invoiceForProcedure(s, p, id);
  const rate =
    s.doctorCommissions === false
      ? null
      : (invoice?.doctorCommission?.percent ?? entries[0]?.rate ?? null);
  const value = change.status === 'Completed' ? change.value : 0;
  const fixed = invoice?.doctorCommission?.fixed;
  const target = fixed
    ? change.status === 'Completed'
      ? (fixed.shares[id] ?? 0)
      : 0
    : commission(value, rate ?? 0);
  // Completing a whole plan can include work already finished on a fixed salary.
  const previousStatus = procedureStatus(p, row);
  const newCompletion = previousStatus !== 'Completed' && change.status === 'Completed';
  const amount = rate === null || (!prior && !newCompletion) ? 0 : target - sumAmount(entries);
  const valueChange = value - entries.reduce((n, e) => n + (e.valueChange ?? e.value), 0);
  const changed = previousStatus !== change.status || row.fee !== change.value;
  const post = prior
    ? changed && (valueChange !== 0 || amount !== 0 || change.status !== previousStatus)
    : newCompletion;
  const adjust = Boolean((prior || previousStatus === 'Completed') && changed);
  return {
    id,
    label: row.label,
    rate,
    invoiceId: invoice?.id,
    amount,
    value,
    valueChange,
    post: post && rate !== null,
    adjust,
    prior: sumAmount(entries),
    doctorId: prior?.doctorId ?? p.dentistId,
  };
}
export function postProcedures(
  s: ClinicData,
  planId: string,
  changes: ProcedureChange[],
  date: string,
  reason: string,
  expected: string,
  planStatus?: PlanStatus,
): ClinicData {
  const p = s.plans.find((x) => x.id === planId);
  if (!p || (planStatus !== undefined && !planStatuses.includes(planStatus)))
    throw new Error('Treatment plan unavailable.');
  if (new Set(changes.map((c) => c.index)).size !== changes.length)
    throw new Error('The treatment changed. Reopen the preview.');
  const quotes = changes.map((c) => quoteProcedure(s, p, c));
  if (expected !== JSON.stringify([p.status, p.procedures, quotes]))
    throw new Error('The treatment changed. Reopen the preview.');
  if (quotes.some((q) => q.adjust) && !reason.trim())
    throw new Error('Enter a reason for the adjustment.');
  const procedures = p.procedures.map((row) => ({ ...row, status: procedureStatus(p, row) }));
  const entries: DoctorEarning[] = [];
  changes.forEach((change, i) => {
    const q = quotes[i];
    const row = procedures[change.index];
    const linked = completionSessions(p, q.id);
    const completedSessionId =
      change.status === 'Completed'
        ? (change.completedSessionId ?? row.completedSessionId)
        : undefined;
    if (
      (completedSessionId && !linked.some((s) => s.id === completedSessionId)) ||
      (change.status === 'Completed' &&
        row.status !== 'Completed' &&
        linked.length &&
        !completedSessionId)
    )
      throw new Error('Choose a session for this procedure.');
    procedures[change.index] = {
      ...procedures[change.index],
      completedSessionId,
      id: q.id,
      status: change.status,
      fee: change.value,
    };
    if (q.post && q.rate !== null)
      entries.push({
        id: newId(),
        procedureId: q.id,
        invoiceId: q.invoiceId,
        planId,
        doctorId: q.doctorId,
        label: q.label,
        date,
        rate: q.rate,
        value: q.value,
        valueChange: q.valueChange,
        amount: q.amount,
        kind:
          (q.adjust && change.status !== 'Completed') ||
          s.earnings.some((e) => e.procedureId === q.id && e.kind === 'Completion')
            ? 'Adjustment'
            : 'Completion',
        reason: reason.trim(),
      });
  });
  const status =
    planStatus ??
    (procedures.every((r) => r.status === 'Cancelled')
      ? PlanStatus.Cancelled
      : procedures.every((r) => r.status !== 'Planned')
        ? PlanStatus.Completed
        : PlanStatus.InProgress);
  return {
    ...s,
    earnings: entries.length ? [...entries, ...s.earnings] : s.earnings,
    plans: s.plans.map((row) => (row.id === p.id ? { ...p, procedures, status } : row)),
  };
}
