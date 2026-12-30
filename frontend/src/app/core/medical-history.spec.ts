import { TestBed } from '@angular/core/testing';
import { ClinicFiles } from './attachments';
import { ClinicStore } from './clinic-store';
import { MedicalHistoryType as Type } from './models';
import { RecordCorrections } from './record-corrections';

describe('Patient medical history', () => {
  const key = 'dental-clinic-os.v2';
  const id = 'P-1042';
  const other = 'P-1043';
  const draft = { type: Type.Disease, description: '  Example entry  ' };
  beforeEach(() => {
    localStorage.removeItem(key);
    sessionStorage.removeItem('dental-profile');
  });
  afterEach(() => {
    localStorage.removeItem(key);
    sessionStorage.removeItem('dental-profile');
  });
  it('converts earlier patient fields and clinical notes once, preserving unknown dates', async () => {
    const note = {
      id: 'N-1',
      patientId: id,
      text: 'Reviewed',
      author: 'Clinician',
      at: '2026-09-14T08:00:00Z',
    };
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 5,
        anchor: '2026-09-15',
        changes: {
          patients: [
            { id, history: 'Old history', medications: 'Old medication', allergies: [] },
            { id: other, history: '', medications: '', allergies: [] },
          ],
          notes: [note],
        },
      }),
    );
    const store = TestBed.inject(ClinicStore);
    const entries = store.medicalHistoryFor(id);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      type: 4,
      description: note.text,
      author: note.author,
      recordedAt: note.at,
      resolvedAt: null,
    });
    expect(entries.find((e) => e.type === 2)).toMatchObject({
      description: 'Old medication',
      recordedAt: null,
    });
    expect(entries.find((e) => e.type === 5)).toMatchObject({
      description: 'Old history',
      recordedAt: null,
    });
    expect(store.data().notes).toEqual([]);
    expect(store.medicalHistoryFor(other)).toEqual([]);
    await store.saveMedicalHistory(id, draft);
    expect(JSON.parse(localStorage.getItem(key)!).version).toBe(6);
    TestBed.resetTestingModule();
    const reopened = TestBed.inject(ClinicStore);
    expect(reopened.medicalHistoryFor(id)).toHaveLength(4);
    expect(reopened.medicalHistoryFor(id).filter((e) => e.type === 4)).toHaveLength(1);
    expect(
      reopened
        .medicalHistoryFor(id)
        .map((e) => e.historyId)
        .sort(),
    ).toEqual([1, 2, 3, 4]);
  });
  it('keeps older archived history isolated without blocking other patients', async () => {
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 5,
        anchor: '2026-09-15',
        changes: {
          removed: {
            patients: [{ id: 'P-old', history: 'Archived text', medications: '', allergies: [] }],
          },
        },
      }),
    );
    const store = TestBed.inject(ClinicStore);
    expect(store.medicalHistoryFor('P-old')).toEqual([]);
    await store.saveMedicalHistory(id, draft);
    await TestBed.inject(RecordCorrections).restore('patients', 'P-old');
    expect(store.medicalHistoryFor('P-old')[0]).toMatchObject({
      description: 'Archived text',
      type: 5,
    });
  });
  it('keeps an entry ID and recording time through resolve, correction and reopen', async () => {
    const store = TestBed.inject(ClinicStore);
    await store.saveMedicalHistory(other, draft);
    const original = store.medicalHistoryFor(other)[0];
    expect(original).toMatchObject({
      patientId: other,
      type: 1,
      description: 'Example entry',
      resolvedAt: null,
    });
    expect(original.recordedAt).toBeTruthy();
    await store.saveMedicalHistory(other, { ...draft, resolved: true }, original);
    const closed = store.medicalHistoryFor(other)[0];
    expect(Date.parse(closed.resolvedAt!)).toBeGreaterThanOrEqual(Date.parse(original.recordedAt!));
    await expect(store.saveMedicalHistory(other, draft, original)).rejects.toThrow(/changed/);
    await store.saveMedicalHistory(other, { ...draft, type: Type.Surgery }, closed);
    const edited = store.medicalHistoryFor(other)[0];
    expect(edited).toEqual({ ...closed, type: 3 });
    await store.saveMedicalHistory(other, { ...draft, resolved: false }, edited);
    expect(store.medicalHistoryFor(other)).toEqual([original]);
  });
  it('commits new patient history together, rejects invalid input and protects linked records', async () => {
    const store = TestBed.inject(ClinicStore);
    const patient = { ...store.patient(id)!, id: '', firstName: 'History', middleName: 'Test' };
    const before = store.data();
    await expect(
      store.savePatient(patient, [draft, { type: 2, description: '  ' }]),
    ).rejects.toThrow(/description/);
    await expect(store.saveMedicalHistory(id, { ...draft, type: 9 as Type })).rejects.toThrow(
      /type/,
    );
    expect(store.data()).toBe(before);
    const registered = await store.savePatient(patient, [draft, { type: 2, description: 'Med' }]);
    expect(
      store
        .medicalHistoryFor(registered)
        .map((e) => e.type)
        .sort(),
    ).toEqual([1, 2]);
    expect(
      TestBed.inject(RecordCorrections).removalBlock('patients', store.patient(registered)!),
    ).toContain('linked records');
  });
  it('rejects cross-patient edits and attachment links and limits history to clinical staff', async () => {
    const store = TestBed.inject(ClinicStore);
    const files = TestBed.inject(ClinicFiles);
    const original = store.medicalHistoryFor(id)[0];
    const testFile = new File(['example'], 'scan.txt');
    await expect(store.saveMedicalHistory(other, draft, original)).rejects.toThrow(/changed/);
    await expect(files.uploadPatientFile(other, testFile, original.historyId)).rejects.toThrow(
      /this patient/,
    );
    await expect(
      files.setPatientFileHistory(
        { id: 'file', patientId: other, name: 'scan', size: 1, date: '2026-12-01' },
        original.historyId,
      ),
    ).rejects.toThrow(/this patient/);
    expect(store.medicalHistoryFor(other)).toEqual([]);
    store.switchProfile('dina');
    expect(store.medicalHistoryFor(id)).toEqual([]);
    await expect(store.saveMedicalHistory(id, draft)).rejects.toThrow(/unavailable/);
    await expect(files.listPatientFiles(id)).rejects.toThrow(/unavailable/);
    await expect(files.uploadPatientFile(id, testFile)).rejects.toThrow(/unavailable/);
  });
});
