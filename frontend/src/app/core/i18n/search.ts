import type { Patient } from '../models';
import type { PersonName } from '../person-name';

/** Normalize search terms only. Names, phone numbers and IDs retain their original spelling. */
export function searchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[\u0640\u064B-\u065F\u0670]/g, '')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

// A directory search by first and last name should still match after adding a middle name.
export function searchableName(person: PersonName): string {
  return person.middleName
    ? [person.name, person.firstName + ' ' + person.lastName].join(' | ')
    : person.name;
}

export function patientMatcher(query: string): (patient: Patient) => boolean {
  const term = searchText(query);
  const phoneDigits = /^[+\d\s().-]+$/.test(term) ? term.replace(/\D/g, '') : '';
  return (patient) =>
    !term ||
    searchText(
      [searchableName(patient), patient.id, patient.phone, patient.email].join(' '),
    ).includes(term) ||
    (!!phoneDigits && searchText(patient.phone).replace(/\D/g, '').includes(phoneDigits));
}
