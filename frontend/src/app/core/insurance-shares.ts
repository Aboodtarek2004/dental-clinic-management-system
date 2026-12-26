import type { Claim, InsuranceShare, Invoice, Payment } from './models';

export interface ShareInput extends Pick<InsuranceShare, 'policyId' | 'provider' | 'member'> {
  claimId?: string;
  mode: 'percent' | 'amount';
  value: number | null;
}
export type Allocation = Pick<Invoice, 'coverage' | 'insurerShare' | 'policyId'>;
export const blankShare = (): ShareInput => ({ policyId: '', mode: 'amount', value: 0 });

export function invoiceShares(invoice: Allocation): InsuranceShare[] {
  if (invoice.coverage?.length) return invoice.coverage;
  return invoice.insurerShare
    ? [{ policyId: invoice.policyId ?? '', amount: invoice.insurerShare }]
    : [];
}

export function shareInputs(invoice: Invoice, claims: readonly Claim[]): ShareInput[] {
  const rows = invoiceShares(invoice);
  if (!rows.length) return [blankShare()];
  return rows.map((row) => {
    const claim = claims.find((c) => matchesShare(invoice, row, c));
    const policyId = row.policyId || claim?.policyId || '';
    return {
      policyId,
      claimId: claim?.id,
      provider: policyId ? undefined : (claim?.provider ?? row.provider),
      member: policyId ? undefined : (claim?.member ?? row.member),
      mode: row.percent == null ? 'amount' : 'percent',
      value: row.percent ?? row.amount / 1000,
    };
  });
}

export function membershipKey(row: { provider?: string; member?: string }) {
  return JSON.stringify([row.provider?.trim().toLowerCase(), row.member?.trim().toLowerCase()]);
}

// A form value / deep link, never a policy identifier in saved data.
export function shareOption(invoice: Invoice, row: InsuranceShare) {
  return row.policyId || (row.provider ? 'manual-' + invoice.coverage!.indexOf(row) : '');
}

export const invalidShare = 'Check the fees, discount and insurer share.';
export const tooMuch = 'Combined coverage cannot exceed 100% of the discounted invoice.';
export const pickPolicies = 'Choose a different valid policy for each insurance share.';
export const missingMembership =
  'Enter the insurance company and membership ID or select a policy.';

// All percentages use the same net total. Distribute rounding by largest
// fractional remainder so a fully covered invoice never gains or loses a fils.
export function splitInsurance(inputs: readonly ShareInput[], total: number) {
  let error = '';
  const seen = new Set<string>();
  let percentUnits = 0,
    fixed = 0,
    rounded = 0;
  const remainders: { index: number; remainder: number }[] = [];
  const rows: InsuranceShare[] = inputs.map((input, index) => {
    const { policyId, mode, value } = input;
    const provider = input.provider?.trim();
    const member = input.member?.trim();
    const named = !!(provider && member);
    const manual = !policyId && (inputs.length > 1 || provider || member || mode === 'percent');
    if (manual && !named) error ||= missingMembership;
    const identity = !policyId && named ? { policyId, provider, member } : { policyId };
    const key = policyId || membershipKey(input);
    if (seen.has(key)) error ||= pickPolicies;
    seen.add(key);
    const n = value ?? 0;
    if (!Number.isFinite(n) || n < 0 || (!n && (manual || policyId)))
      error ||= 'Enter a positive amount or percentage for each selected policy.';
    const factor = mode === 'percent' ? 100 : 1000;
    const units = Math.round(n * factor);
    if (!Number.isSafeInteger(units) || Math.abs(n * factor - units) > 0.000001)
      error ||= invalidShare;
    if (mode === 'amount') {
      fixed += units;
      return { ...identity, amount: units };
    }
    percentUnits += units;
    const product = total * units;
    if (!Number.isSafeInteger(product)) error ||= invalidShare;
    const amount = Math.floor(product / 10000);
    rounded += amount;
    remainders.push({ index, remainder: product % 10000 });
    return { ...identity, percent: n, amount };
  });
  if (!Number.isSafeInteger(total) || total < 0) error ||= invalidShare;
  if (percentUnits > 10000 || fixed * 10000 > total * (10000 - percentUnits)) error ||= tooMuch;
  const percentageTotal = Math.round((total * percentUnits) / 10000);
  remainders.sort((a, b) => b.remainder - a.remainder);
  for (const { index } of remainders.slice(0, Math.max(0, percentageTotal - rounded)))
    rows[index].amount++;
  if (rows.some((r) => !r.amount && (r.policyId || r.provider)))
    error ||= 'Enter a positive amount or percentage for each selected policy.';
  const insurerShare = fixed + percentageTotal;
  const coverage = rows.length && rows.every((r) => r.policyId || r.provider) ? rows : undefined;
  const allocation: Allocation = { insurerShare, coverage, policyId: undefined };
  return { error, rows, allocation, patientShare: total - insurerShare };
}

export function validateSplit(draft: Allocation, net: number) {
  if (!draft.coverage?.length) return;
  if (
    draft.policyId ||
    draft.coverage.some(
      (r) =>
        (!r.policyId && !(r.provider?.trim() && r.member?.trim())) ||
        !Number.isSafeInteger(r.amount) ||
        r.amount <= 0,
    )
  )
    throw new Error(pickPolicies);
  const result = splitInsurance(
    draft.coverage.map((r) => ({
      policyId: r.policyId,
      provider: r.provider,
      member: r.member,
      mode: r.percent == null ? 'amount' : 'percent',
      value: r.percent ?? r.amount / 1000,
    })),
    net,
  );
  if (result.error) throw new Error(result.error);
  if (
    result.allocation.insurerShare !== draft.insurerShare ||
    result.rows.some((row, i) => row.amount !== draft.coverage![i].amount)
  )
    throw new Error(invalidShare);
}

export function matchesShare(invoice: Invoice, row: InsuranceShare, claim: Claim) {
  if (claim.invoiceId !== invoice.id) return false;
  if (row.policyId) return row.policyId === claim.policyId;
  if (!invoice.coverage?.length) return true;
  return !claim.policyId && !!row.provider && membershipKey(row) === membershipKey(claim);
}
export function claimShare(invoice: Invoice, claim: Claim) {
  return invoiceShares(invoice).find((row) => matchesShare(invoice, row, claim))?.amount ?? 0;
}

export function receivedFor(invoice: Invoice, claim: Claim) {
  if (!claimShare(invoice, claim)) return 0;
  return invoice.payments.reduce(
    (sum, p) =>
      sum +
      (p.payer === 'Insurer' &&
      (p.claimId === claim.id || (!p.claimId && !invoice.coverage?.length))
        ? p.amount
        : 0),
    0,
  );
}

// Only a single claim could exist before splits. Attach its older receipts
// before another insurer can be added to that invoice.
export function linkLegacyPayments(invoice: Invoice, claims: readonly Claim[]): Payment[] {
  const existing = claims.filter((c) => c.invoiceId === invoice.id);
  return invoice.payments.map((p) => {
    if (p.payer !== 'Insurer' || p.claimId) return p;
    if (existing.length !== 1) throw new Error('Choose the insurance claim for this payment.');
    return { ...p, claimId: existing[0].id };
  });
}
