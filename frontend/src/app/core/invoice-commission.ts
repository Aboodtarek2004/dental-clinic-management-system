import { commission, DoctorEarning, procedureRef, sumAmount } from './accounts';
import { newId } from './date';
import { ClinicData, Invoice, InvoiceCommission, Plan, Procedure } from './models';

export const procedureStatus = (plan: Plan, row: Procedure) =>
  row.status ??
  (plan.status === 'Completed' || plan.status === 'Cancelled' ? plan.status : 'Planned');

export function validPercent(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100 &&
    Math.abs(Math.round(value * 100) - value * 100) < 0.000001
  );
}

// New plan invoice lines keep their source IDs even if the billing description changes.
// Older invoices can lack IDs. Only match an unambiguous tooth and description.
export function invoiceLines(invoice: Invoice, plan: Plan | undefined, legacy = true) {
  const procedures = (plan?.procedures ?? []).map((row, index) => ({
    row,
    id: row.id ?? procedureRef(plan!.id, index),
  }));
  const assigned = new Set(invoice.items.map((item) => item.id).filter(Boolean));
  return invoice.items.map((item) => {
    let source = procedures.find((p) => p.id === item.id);
    if (!source && plan && legacy && !invoice.doctorCommission && !item.id && invoice.id) {
      const matches = procedures.filter(
        (p) => !assigned.has(p.id) && p.row.label === item.label && p.row.tooth === item.tooth,
      );
      if (matches.length === 1) {
        source = matches[0];
        assigned.add(source.id);
      }
    }
    return { item, source };
  });
}
export function invoiceForProcedure(s: ClinicData, plan: Plan, id: string) {
  return s.invoices.find(
    (i) =>
      i.planId === plan.id &&
      i.doctorCommission &&
      invoiceLines(i, plan).some((l) => l.source?.id === id),
  );
}

export function invoiceCommissionPreview(
  s: ClinicData,
  invoice: Invoice,
  terms: InvoiceCommission,
) {
  const plan = s.plans.find((p) => p.id === invoice.planId);
  const lines = invoiceLines(
    invoice,
    plan,
    s.invoices.some((i) => i.id === invoice.id),
  );
  const entries = s.earnings;
  const treatmentLines = lines.flatMap(({ source }) => {
    if (!source) return [];
    const status = procedureStatus(plan!, source.row);
    return [
      {
        id: source.id,
        label: source.row.label,
        value: source.row.fee,
        completed: status === 'Completed',
        cancelled: status === 'Cancelled',
        standalone: false,
      },
    ];
  });
  const independent = lines.filter((l) => !l.source);
  if (independent.length) {
    const billed = invoice.items.reduce((n, i) => n + i.fee, 0);
    const fees = independent.reduce((n, l) => n + l.item.fee, 0);
    const value = fees - (billed ? Math.round((invoice.discount * fees) / billed) : 0);
    treatmentLines.push({
      id: invoice.id + '-DIRECT',
      label: 'Standalone invoice',
      value,
      completed: terms.standaloneCompleted,
      cancelled: false,
      standalone: true,
    });
  }
  const rows = treatmentLines.map((row) => {
    const history = entries.filter((e) => e.procedureId === row.id);
    const earnedPreviously = sumAmount(history);
    const total = commission(row.value, terms.percent);
    const priorValue = history.reduce((n, e) => n + (e.valueChange ?? e.value), 0);
    const delta = row.completed ? total - earnedPreviously : 0;
    const needsPosting =
      row.completed &&
      (!history.length ||
        delta !== 0 ||
        priorValue !== row.value ||
        history[0].rate !== terms.percent);
    return {
      ...row,
      total,
      delta,
      needsPosting,
      previouslyPosted: history.length > 0,
      valueChange: row.value - priorValue,
    };
  });
  const snapshot = JSON.stringify([
    invoice.doctorCommission ?? null,
    terms,
    rows.map((r) => [
      r.standalone ? 'direct' : r.id,
      r.value,
      r.total,
      r.completed,
      r.cancelled,
      r.delta,
      r.needsPosting,
      r.valueChange,
    ]),
  ]);
  return {
    rows,
    hasStandalone: independent.length > 0,
    estimate: rows.reduce((n, r) => n + (r.cancelled ? 0 : r.total), 0),
    delta: rows.reduce((n, r) => n + r.delta, 0),
    snapshot,
  };
}
export function applyInvoiceCommission(
  s: ClinicData,
  invoice: Invoice,
  terms: InvoiceCommission,
  date: string,
  reason: string,
  expected?: string,
): ClinicData {
  const plan = s.plans.find((p) => p.id === invoice.planId);
  const doctor = s.staff.find((d) => d.id === terms.doctorId && d.role === 'Dentist');
  if (
    !validPercent(terms.percent) ||
    !doctor ||
    (plan && plan.dentistId !== doctor.id) ||
    (invoice.doctorCommission && invoice.doctorCommission.doctorId !== doctor.id) ||
    typeof terms.standaloneCompleted !== 'boolean'
  )
    throw new Error('Choose the treating doctor and enter an invoice rate from 0 to 100%.');
  if (invoice.doctorCommission?.standaloneCompleted && !terms.standaloneCompleted)
    throw new Error('Completed services cannot be reopened here.');
  const preview = invoiceCommissionPreview(s, invoice, terms);
  if (new Set(preview.rows.map((row) => row.id)).size !== preview.rows.length)
    throw new Error('A billed procedure appears more than once.');
  if (expected !== undefined && preview.snapshot !== expected)
    throw new Error('The commission preview changed. Review the latest amounts.');
  if (
    invoice.doctorCommission &&
    invoice.doctorCommission.percent !== terms.percent &&
    !reason.trim()
  )
    throw new Error('Enter a reason for the adjustment.');
  const additions: DoctorEarning[] = preview.rows
    .filter((r) => r.needsPosting)
    .map((r) => ({
      id: newId(),
      invoiceId: invoice.id,
      procedureId: r.id,
      planId: r.standalone ? '' : plan!.id,
      doctorId: terms.doctorId,
      label: r.label,
      date,
      value: r.value,
      valueChange: r.valueChange,
      rate: terms.percent,
      amount: r.delta,
      kind: r.previouslyPosted ? 'Adjustment' : 'Completion',
      reason: reason.trim() || 'Invoice commission confirmed',
    }));
  const items = invoiceLines(
    invoice,
    plan,
    s.invoices.some((i) => i.id === invoice.id),
  ).map((l) => (l.source ? { ...l.item, id: l.source.id } : l.item));
  const saved = {
    ...invoice,
    items,
    doctorCommission: {
      ...terms,
      standaloneCompleted: preview.hasStandalone && terms.standaloneCompleted,
    },
  };
  return {
    ...s,
    invoices: s.invoices.some((i) => i.id === invoice.id)
      ? s.invoices.map((i) => (i.id === invoice.id ? saved : i))
      : [saved, ...s.invoices],
    earnings: [...additions, ...s.earnings],
  };
}
