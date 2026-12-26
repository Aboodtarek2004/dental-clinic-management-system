import {
  claimShare,
  invoiceShares,
  membershipKey,
  pickPolicies,
  type ShareInput,
} from './insurance-shares';
import type { ClinicData, Invoice, Policy } from './models';

export const validOn = (p: Policy, patientId: string, date: string) =>
  p.patientId === patientId && p.start <= date && date <= p.end;

export function policiesOn(data: ClinicData, patientId: string, date: string) {
  const names = new Map(data.providers.map((p) => [p.id, p.name]));
  return data.policies
    .filter((p) => validOn(p, patientId, date))
    .map((p) => ({ ...p, provider: names.get(p.providerId) ?? '' }));
}

type EligiblePolicy = ReturnType<typeof policiesOn>[number];

export function addInsuranceRow(rows: ShareInput[], policies: EligiblePolicy[]): ShareInput[] {
  const next = policies.find(
    (p) =>
      !rows.some((r) => (r.policyId ? r.policyId === p.id : membershipKey(r) === membershipKey(p))),
  );
  return [...rows, { policyId: next?.id ?? '', mode: 'percent', value: next?.percent || null }];
}

export function verifyPolicy(data: ClinicData, draft: Invoice, current?: Invoice) {
  const policies = policiesOn(data, draft.patientId, draft.date);
  const memberships = new Set<string>();
  for (const row of invoiceShares(draft)) {
    const policy = policies.find((p) => p.id === row.policyId);
    if (row.policyId && !policy) throw new Error('Choose a valid policy for the invoice date.');
    const key = membershipKey(policy ?? row);
    if (memberships.has(key)) throw new Error(pickPolicies);
    memberships.add(key);
  }
  if (!current) return;
  for (const claim of data.claims.filter((c) => c.invoiceId === current.id)) {
    const amount = claimShare(draft, claim);
    if (
      !amount ||
      (!draft.coverage?.length && !draft.policyId && (current.coverage?.length || current.policyId))
    )
      throw new Error('Keep the policy used on this invoice.');
    if (amount < claim.requested)
      throw new Error(
        'The insurer share must cover the claim and insurer receipts and leave room for patient payments.',
      );
  }
}
