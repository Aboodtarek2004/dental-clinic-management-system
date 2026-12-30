import { nextId } from '../date';
import { paymentLimit, validateInvoiceDraft } from '../finance';
import { invoiceShares, receivedFor } from '../insurance-shares';
import { applyInvoiceCommission } from '../invoice-commission';
import type { ClinicData, Invoice, Payment } from '../models';
import { staleRecord } from './guards';

export function issueInvoice(state: ClinicData, draft: Invoice, today: string, expected?: string) {
  // A retry must return the same invoice, including when it arrives after another write.
  if (draft.requestId) {
    if (state.removed?.invoices?.some((i) => i.requestId === draft.requestId))
      throw new Error(staleRecord);
    const existing = state.invoices.find((i) => i.requestId === draft.requestId);
    if (existing) return { data: state, record: existing };
  }

  validateInvoiceDraft(state, draft);
  const id = nextId('INV-', [...state.invoices, ...(state.removed?.invoices ?? [])], 248);
  const { doctorCommission, ...fields } = draft;
  const invoice = { ...fields, id };
  if (state.doctorCommissions === false) {
    if (doctorCommission) throw new Error(staleRecord);
    return { data: { ...state, invoices: [invoice, ...state.invoices] }, record: invoice };
  }
  if (!doctorCommission)
    throw new Error('Choose the treating doctor and enter an invoice rate from 0 to 100%.');
  const data = applyInvoiceCommission(state, invoice, doctorCommission, today, '', expected);
  return { data, record: data.invoices.find((item) => item.id === id)! };
}

type PaymentDraft = Omit<Payment, 'id' | 'requestId'>;

function paymentClaim(data: ClinicData, invoice: Invoice, payment: PaymentDraft) {
  const invalid = 'Choose the insurance claim for this payment.';
  if (payment.payer === 'Patient') {
    if (payment.claimId) throw new Error(invalid);
    return;
  }
  const claims = data.claims.filter((c) => c.invoiceId === invoice.id);
  if (payment.claimId) {
    const claim = claims.find((c) => c.id === payment.claimId);
    if (!claim) throw new Error(invalid);
    return claim;
  }
  // Only a single insurer and a single claim allow a legacy receipt without a claim ID.
  const count = invoiceShares(invoice).length;
  if (count > 1) throw new Error(invalid);
  return count === 1 && claims.length === 1 ? claims[0] : undefined;
}

export function recordPayment(
  state: ClinicData,
  invoiceId: string,
  payment: PaymentDraft,
  requestId: string,
): ClinicData {
  const invoice = state.invoices.find((item) => item.id === invoiceId);
  if (!invoice) throw new Error('Invoice could not be found.');
  if (invoice.payments.some((previous) => previous.requestId === requestId)) return state;
  const claim = paymentClaim(state, invoice, payment);
  if (
    !Number.isSafeInteger(payment.amount) ||
    payment.amount <= 0 ||
    payment.amount > paymentLimit(invoice, payment.payer, claim)
  )
    throw new Error('Enter an amount within the available balance for this payer.');
  const saved = {
    ...invoice,
    payments: [
      ...invoice.payments,
      {
        ...payment,
        ...(claim ? { claimId: claim.id } : {}),
        requestId,
        id: nextId(
          'RC-',
          state.invoices.flatMap((record) => record.payments),
          650,
        ),
      },
    ],
  };
  const paid = payment.payer === 'Insurer' && claim && receivedFor(saved, claim) === claim.approved;
  return {
    ...state,
    invoices: state.invoices.map((i) => (i.id === invoice.id ? saved : i)),
    claims: paid
      ? state.claims.map((c) => (c.id === claim.id ? { ...c, status: 'Paid' } : c))
      : state.claims,
  };
}
