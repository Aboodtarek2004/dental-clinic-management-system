import { PlanStatus, Claim, ClinicData, Invoice, Payment, Procedure } from './models';
import { verifyPolicy } from './policies';
import { claimShare, receivedFor, validateSplit } from './insurance-shares';
import { isFdiTooth } from './dentition';
export const toFils = (amount: number): number => Math.round(amount * 1000);
export const subtotal = (items: readonly Procedure[]): number =>
  items.reduce((sum, item) => sum + item.fee, 0);
export const netInvoiceTotal = (invoice: Invoice): number =>
  subtotal(invoice.items) - invoice.discount;

export function validateInvoiceDraft(s: ClinicData, draft: Invoice, original?: Invoice): void {
  if (!s.patients.some((p) => p.id === draft.patientId))
    throw new Error('Select a registered patient.');
  const sourceIds = draft.items.map((item) => item.id).filter(Boolean);
  if (new Set(sourceIds).size !== sourceIds.length)
    throw new Error('A billed procedure appears more than once.');
  validateSplit(draft, netInvoiceTotal(draft));
  verifyPolicy(s, draft, original);
  if (draft.planId && s.invoices.some((i) => i.id !== original?.id && i.planId === draft.planId))
    throw new Error('This treatment plan already has an invoice.');
  if (
    draft.planId &&
    !s.plans.some(
      (p) =>
        p.id === draft.planId &&
        p.patientId === draft.patientId &&
        (p.status !== PlanStatus.Cancelled || p.id === original?.planId),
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
    draft.insurerShare > netInvoiceTotal(draft)
  )
    throw new Error('Check the fees, discount and insurer share.');
}

export function balances(invoice: Invoice) {
  const total = netInvoiceTotal(invoice);
  let patientPaid = 0;
  let insurerPaid = 0;
  for (const payment of invoice.payments) {
    if (payment.payer === 'Patient') patientPaid += payment.amount;
    else if (payment.payer === 'Insurer') insurerPaid += payment.amount;
  }
  const patientShare = total - invoice.insurerShare;
  const paid = patientPaid + insurerPaid;
  const open = total - paid;
  return {
    total,
    patientShare,
    patientPaid,
    insurerPaid,
    patientBalance: patientShare - patientPaid,
    insurerBalance: invoice.insurerShare - insurerPaid,
    open,
    status: open === 0 ? 'Paid' : paid > 0 ? 'Partially paid' : 'Unpaid',
  };
}
export function invoiceStatus(invoice: Invoice): string {
  return balances(invoice).status;
}
export function paymentLimit(invoice: Invoice, payer: Payment['payer'], claim?: Claim): number {
  const balance = balances(invoice);
  if (payer === 'Patient') return balance.patientBalance;
  if (!claim || !['Approved', 'Partially Approved'].includes(claim.status)) return 0;
  const allowed =
    Math.min(claimShare(invoice, claim), claim.approved) - receivedFor(invoice, claim);
  return Math.max(0, Math.min(balance.insurerBalance, allowed));
}
