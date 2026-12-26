import { Allergy, AllergyStatus } from './models';
import { allergyTypes, severities, allergyStatuses } from './contracts';
export { allergyTypes, severities, allergyStatuses };
export function validAllergyCodes(a: Allergy) {
  return (
    allergyTypes.includes(a?.type) &&
    severities.includes(a.severity) &&
    allergyStatuses.includes(a.status)
  );
}
export const allergyAlerts = (rows: Allergy[]) =>
  rows
    .filter((a) => a.status === AllergyStatus.Active || a.status === AllergyStatus.Unknown)
    .sort((a, b) => b.severity - a.severity);
export function validateAllergies(rows: Allergy[]) {
  const seen = new Set<string>();
  for (const a of rows) {
    if (!a.allergen.trim() || !validAllergyCodes(a))
      throw new Error('Enter an allergen and valid allergy details.');
    const key = a.type + '-' + a.allergen.trim().toLowerCase();
    if (seen.has(key)) throw new Error('This allergy is already listed. Edit its existing entry.');
    seen.add(key);
  }
}
