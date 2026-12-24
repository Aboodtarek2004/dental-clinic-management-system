import type { ClinicData, Invoice, Policy } from './models';

export const validOn = (p: Policy, patientId: string, date: string) =>
  p.patientId === patientId && p.start <= date && date <= p.end;

export function policiesOn(data: ClinicData, patientId: string, date: string) {
  const names = new Map(data.providers.map((p) => [p.id, p.name]));
  return data.policies
    .filter((p) => validOn(p, patientId, date))
    .map((p) => ({ ...p, provider: names.get(p.providerId) ?? '' }));
}

export function verifyPolicy(
  data: ClinicData,
  draft: Pick<Invoice, 'patientId' | 'date' | 'policyId'>,
  current?: Invoice,
) {
  if (
    draft.policyId &&
    !data.policies.some((p) => p.id === draft.policyId && validOn(p, draft.patientId, draft.date))
  )
    throw new Error('Choose a valid policy for the invoice date.');
  if (
    current &&
    current.policyId !== draft.policyId &&
    data.claims.some((c) => c.invoiceId === current.id)
  )
    throw new Error('Keep the policy used on this invoice.');
}
