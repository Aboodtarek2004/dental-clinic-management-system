import { nextId } from '../date';
import { invoiceShares, matchesShare, receivedFor } from '../insurance-shares';
import type { Claim, ClinicData, Invoice } from '../models';
import { staleRecord } from './guards';

function allowedShare(state: ClinicData, invoice: Invoice, draft: Claim, existing?: Claim) {
  const share = invoiceShares(invoice).find((r) => matchesShare(invoice, r, draft));
  if (draft.policyId) {
    const policy = state.policies.find(
      (p) =>
        p.id === draft.policyId &&
        p.patientId === invoice.patientId &&
        p.start <= invoice.date &&
        p.end >= invoice.date,
    );
    if (
      !policy ||
      policy.member !== draft.member ||
      (existing?.provider !== draft.provider &&
        !state.providers.some((p) => p.id === policy.providerId && p.name === draft.provider))
    )
      throw new Error('Choose a valid policy for the invoice date.');
  }
  if (
    ((invoice.coverage?.length || invoice.policyId) && !share?.amount) ||
    (existing?.policyId && existing.policyId !== draft.policyId)
  )
    throw new Error('Keep the policy used on this invoice.');
  if (existing && existing.invoiceId !== draft.invoiceId)
    throw new Error('An existing claim must stay linked to its original invoice.');
  if (existing && share && !matchesShare(invoice, share, existing))
    throw new Error('Keep the policy used on this invoice.');
  if (share && state.claims.some((c) => c.id !== draft.id && matchesShare(invoice, share, c)))
    throw new Error('This policy already has a claim on this invoice.');
  return share?.amount ?? 0;
}

function checkAmounts(draft: Claim, share: number, received: number) {
  if (
    !Number.isSafeInteger(draft.requested) ||
    !Number.isSafeInteger(draft.approved) ||
    draft.requested <= 0 ||
    draft.requested > share ||
    draft.approved > draft.requested ||
    draft.approved < received
  )
    throw new Error(
      'Check the requested and approved amounts against the insurer share and actual receipts.',
    );
  const reviewed = ['Approved', 'Partially Approved', 'Paid'].includes(draft.status);
  if (
    (reviewed && draft.approved <= 0) ||
    (!reviewed && draft.approved !== 0) ||
    (draft.status === 'Approved' && draft.approved !== draft.requested) ||
    (draft.status === 'Partially Approved' && draft.approved >= draft.requested) ||
    (draft.status === 'Paid' && received !== draft.approved)
  )
    throw new Error(
      'The approval amount must match the claim status. Paid claims need a matching insurer receipt.',
    );
}

export function saveClaim(state: ClinicData, draft: Claim): ClinicData {
  const invoice = state.invoices.find((i) => i.id === draft.invoiceId);
  if (!invoice) throw new Error('Select an invoice.');
  const existing = state.claims.find((claim) => claim.id === draft.id);
  if (draft.id && !existing) throw new Error(staleRecord);
  if (!draft.member.trim() || !draft.provider.trim())
    throw new Error('Select an invoice and complete the claim details.');
  const share = allowedShare(state, invoice, draft, existing);
  checkAmounts(draft, share, existing ? receivedFor(invoice, existing) : 0);
  const saved = { ...draft, id: draft.id || nextId('CL-', state.claims, 320) };
  return { ...state, claims: [saved, ...state.claims.filter((c) => c.id !== saved.id)] };
}
