import { Claim, Invoice, Payment, Procedure } from './models';
export const toFils = (amount: number): number => Math.round(amount * 1000);
export const subtotal = (items: readonly Procedure[]): number =>
  items.reduce((sum, item) => sum + item.fee, 0);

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
