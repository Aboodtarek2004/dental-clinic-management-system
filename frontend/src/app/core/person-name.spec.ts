import { initials } from './date';
import { readPerson, savePerson, personPayload } from './person-name';

describe('clinic person names', () => {
  it('keeps legacy names readable without inventing missing fields', () => {
    expect(readPerson({ name: 'سليم' })).toEqual({
      name: 'سليم',
      firstName: 'سليم',
      middleName: '',
      lastName: '',
    });
    const old = readPerson({ name: 'Dr. Lina Saleh' });
    expect(old).toEqual({
      name: 'Dr. Lina Saleh',
      firstName: 'Lina',
      middleName: '',
      lastName: 'Saleh',
    });
    expect(() => savePerson(old)).toThrow('first, middle and last');
    const updated = savePerson({ ...old, middleName: 'Yara' }, old.name);
    expect(updated.name).toBe('Dr. Lina Yara Saleh');
    expect(personPayload(updated)).toEqual({
      firstName: 'Lina',
      middleName: 'Yara',
      lastName: 'Saleh',
    });
    expect(initials(updated.name)).toBe('LS');
  });

  it('keeps stored name parts intact when a record is loaded again', () => {
    const legacy = readPerson({ name: 'ليلى حسن علي محمود' });
    expect(legacy.middleName).toBe('حسن علي');
    const current = savePerson({ firstName: 'نور الهدى', middleName: 'علي', lastName: 'أبو زيد' });
    expect(readPerson(JSON.parse(JSON.stringify(current)))).toEqual(current);
  });
});
