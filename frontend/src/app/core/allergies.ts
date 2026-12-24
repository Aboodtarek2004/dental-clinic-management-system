import { Allergy, AllergySeverity, AllergyStatus, AllergyType } from './models';
export const allergyTypes = [
  AllergyType.Drug,
  AllergyType.Food,
  AllergyType.Material,
  AllergyType.Environmental,
  AllergyType.Other,
];
export const severities = [
  AllergySeverity.Unknown,
  AllergySeverity.Mild,
  AllergySeverity.Moderate,
  AllergySeverity.Severe,
];
export const allergyStatuses = [
  AllergyStatus.Unknown,
  AllergyStatus.Active,
  AllergyStatus.Inactive,
  AllergyStatus.Resolved,
];
export const allergyAlerts = (rows: Allergy[]) =>
  rows
    .filter((a) => a.status === AllergyStatus.Active || a.status === AllergyStatus.Unknown)
    .sort((a, b) => b.severity - a.severity);
export function validateAllergies(rows: Allergy[]) {
  const seen = new Set<string>();
  for (const a of rows) {
    if (
      !a.allergen.trim() ||
      !allergyTypes.includes(a.type) ||
      !severities.includes(a.severity) ||
      !allergyStatuses.includes(a.status)
    )
      throw new Error('Enter an allergen and valid allergy details.');
    const key = a.type + '-' + a.allergen.trim().toLowerCase();
    if (seen.has(key)) throw new Error('This allergy is already listed. Edit its existing entry.');
    seen.add(key);
  }
}
