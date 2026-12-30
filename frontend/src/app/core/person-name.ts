export interface NameParts {
  firstName: string;
  middleName: string;
  lastName: string;
}

export interface PersonName extends NameParts {
  /** Display value for the clinic UI. Only the three parts belong in API requests. */
  name: string;
}

export const nameRequired = 'Enter the first, middle and last name.';
export const namePartLimit = 100;

const clean = (value?: string) => value?.trim().replace(/\s+/g, ' ') ?? '';
const title = /^(?:Dr\.|د\.)\s*/i;

export function completeName(parts: NameParts) {
  return [parts.firstName, parts.middleName, parts.lastName].every(
    (part) => !!part?.trim() && part.length <= namePartLimit,
  );
}

// Legacy records may have just a display name. Keep its spelling, leave missing
// parts empty and never split compound names already entered in separate fields.
export function readPerson<T extends Partial<PersonName>>(row: T): T & PersonName {
  const original = row.name?.trim() ?? '';
  const prefix = original.match(title)?.[0] ?? '';
  if (row.firstName == null && row.middleName == null && row.lastName == null) {
    const words = original.slice(prefix.length).split(/\s+/);
    const firstName = words.shift() ?? '';
    const lastName = words.pop() ?? '';
    return { ...row, name: original, firstName, middleName: words.join(' '), lastName };
  }
  const firstName = clean(row.firstName);
  const middleName = clean(row.middleName);
  const lastName = clean(row.lastName);
  const display = [firstName, middleName, lastName].filter(Boolean).join(' ');
  const name = prefix && !title.test(display) ? prefix + display : display;
  return { ...row, firstName, middleName, lastName, name };
}

export function savePerson<T extends NameParts>(row: T, previousName = ''): T & PersonName {
  if (!completeName(row)) throw new Error(nameRequired);
  return readPerson({ ...row, name: previousName });
}

export function personPayload<T extends PersonName>({ name, ...data }: T) {
  return data;
}
