import { Claim, ClinicData, Invoice, Payment, Procedure } from './models';
import { isFdiTooth } from './dentition';
export const toFils = (amount: number): number => Math.round(amount * 1000);
export const subtotal = (items: readonly Procedure[]): number =>
  items.reduce((sum, item) => sum + item.fee, 0);

export function validateInvoiceDraft(s: ClinicData, draft: Invoice, original?: Invoice): void {
  if (!s.patients.some((p) => p.id === draft.patientId))
    throw new Error('Select a registered patient.');
  if (draft.planId && s.invoices.some((i) => i.id !== original?.id && i.planId === draft.planId))
    throw new Error('This treatment plan already has an invoice.');
  if (
    draft.planId &&
    !s.plans.some(
      (p) =>
        p.id === draft.planId &&
        p.patientId === draft.patientId &&
        (p.status !== 'Cancelled' || p.id === original?.planId),
    )
  )
    throw new Error('Select an active treatment plan belonging to this patient.');
  if (
    !draft.items.length ||
    draft.items.some(
      (r) =>
        !r.label.trim() ||
        !Number.isSafeInteger(r.fee) ||
        r.fee < 0 ||
        (r.tooth !== null && !isFdiTooth(r.tooth)),
    ) ||
    !Number.isSafeInteger(draft.discount) ||
    draft.discount < 0 ||
    draft.discount > subtotal(draft.items) ||
    !Number.isSafeInteger(draft.insurerShare) ||
    draft.insurerShare < 0 ||
    draft.insurerShare > balances(draft).total
  )
    throw new Error('Check the fees, discount and insurer share.');
}

export function balances(invoice: Invoice) {
  const total = subtotal(invoice.items) - invoice.discount;
  const patientPaid = invoice.payments.reduce(
    (sum, p) => sum + (p.payer === 'Patient' ? p.amount : 0),
    0,
  );
  const insurerPaid = invoice.payments.reduce(
    (sum, p) => sum + (p.payer === 'Insurer' ? p.amount : 0),
    0,
  );
  const patientShare = total - invoice.insurerShare;
  return {
    total,
    patientShare,
    patientPaid,
    insurerPaid,
    patientBalance: patientShare - patientPaid,
    insurerBalance: invoice.insurerShare - insurerPaid,
    open: total - patientPaid - insurerPaid,
  };
}
export function invoiceStatus(invoice: Invoice): string {
  const summary = balances(invoice);
  return summary.open === 0
    ? 'Paid'
    : summary.patientPaid + summary.insurerPaid > 0
      ? 'Partially paid'
      : 'Unpaid';
}
export function paymentLimit(invoice: Invoice, payer: Payment['payer'], claim?: Claim): number {
  const balance = balances(invoice);
  return payer === 'Patient'
    ? balance.patientBalance
    : Math.max(0, Math.min(balance.insurerBalance, (claim?.approved ?? 0) - balance.insurerPaid));
}
