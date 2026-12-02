import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ClinicStore } from './clinic-store';
import { ClinicFiles } from './attachments';
import { API_BASE, emptyClinic, reloadWorkspace } from './workspace-api';
import type { Patient, Staff } from './models';

const person: Staff = {
  id: 'server-staff',
  role: 'Receptionist',
  active: true,
  name: 'Reception',
  email: '',
  start: '08:00',
  end: '17:00',
};
const patient: Patient = {
  id: 'p1',
  name: 'Test',
  phone: '',
  email: '',
  dentistId: '',
  birthDate: '',
  allergies: '',
  medications: '',
  history: '',
  registered: '2026-01-01',
};
const data = { ...emptyClinic(), staff: [person], patients: [patient] };
const snapshot = { revision: 'v1', profileId: person.id, data };

describe('connected clinic workspace', () => {
  let store: ClinicStore;
  let http: HttpTestingController;
  const url = '/api/workspace';
  beforeEach(() => {
    localStorage.setItem('dental-clinic-os.v1', 'demo-sentinel');
    sessionStorage.setItem('dental-profile', 'salma');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE, useValue: '/api' },
      ],
    });
    store = TestBed.inject(ClinicStore);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    expect(localStorage.getItem('dental-clinic-os.v1')).toBe('demo-sentinel');
    localStorage.removeItem('dental-clinic-os.v1');
    sessionStorage.removeItem('dental-profile');
  });
  async function load() {
    const pending = store.initialize();
    http.expectOne({ method: 'GET', url }).flush(snapshot);
    await pending;
  }

  it('uses only the server session and does not expose demo records on a failed load', async () => {
    const pending = store.initialize();
    http.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(pending).rejects.toThrow('Sign in');
    expect(store.data().patients).toEqual([]);
    await load();
    store.switchProfile('salma');
    expect(store.profile().id).toBe(person.id);
    expect(store.role()).toBe('Receptionist');
    expect(store.storageNotice()).toBe('');
  });

  it('rejects an incomplete or unassigned workspace before exposing any records', async () => {
    for (const invalid of [
      { ...snapshot, profileId: 'unknown' },
      { ...snapshot, data: {} },
    ]) {
      const pending = store.initialize();
      http.expectOne(url).flush(invalid);
      await expect(pending).rejects.toThrow('invalid clinic workspace');
      expect(store.data().patients).toEqual([]);
    }
  });

  it('queues writes at the acknowledged revision and displays the canonical response', async () => {
    await load();
    const renamed = { ...patient, name: 'Requested' };
    const first = store.savePatient(renamed);
    let stateSeen = '';
    const second = store.mutate((s) => {
      stateSeen = s.patients[0].name;
      return { ...s, patients: [], removed: { patients: s.patients } };
    });
    await Promise.resolve();
    const req = http.expectOne({ method: 'PATCH', url });
    expect(req.request.body).toEqual({
      revision: 'v1',
      changes: { patients: { upsert: [renamed], deleteIds: [] } },
    });
    expect(store.patient('p1')?.name).toBe('Test');
    const canonical = { ...renamed, name: 'Canonical' };
    req.flush({ ...snapshot, revision: 'v2', data: { ...data, patients: [canonical] } });
    await first;
    await Promise.resolve();
    const remove = http.expectOne(url);
    expect(stateSeen).toBe('Canonical');
    expect(remove.request.body).toEqual({
      revision: 'v2',
      changes: {
        patients: { upsert: [], deleteIds: ['p1'] },
        'removed.patients': { upsert: [canonical], deleteIds: [] },
      },
    });
    remove.flush({
      ...snapshot,
      revision: 'v3',
      data: { ...data, patients: [], removed: { patients: [canonical] } },
    });
    await second;
    expect(store.patient('p1')).toBeUndefined();
  });

  it.each([409, 503])(
    'requires a fresh load after conflict or uncertain commit (%s)',
    async (status) => {
      await load();
      const pending = store.savePatient({ ...patient, name: 'Edit' });
      await Promise.resolve();
      http.expectOne(url).flush({}, { status, statusText: 'Failed' });
      await expect(pending).rejects.toThrow();
      expect(store.patient('p1')).toEqual(patient);
      await expect(store.savePatient(patient)).rejects.toThrow(reloadWorkspace);
      http.expectNone(url);
    },
  );

  it('keeps the editor usable after a validation error', async () => {
    await load();
    const pending = store.savePatient({ ...patient, name: 'Edit' });
    await Promise.resolve();
    http.expectOne(url).flush({ detail: 'Invalid name.' }, { status: 422, statusText: 'Invalid' });
    await expect(pending).rejects.toThrow('Invalid name.');
    expect(store.storageNotice()).toBe('');
  });

  it('routes patient files over HTTP and waits for a lab upload before linking it', async () => {
    const files = TestBed.inject(ClinicFiles);
    const file = new File(['test'], 'scan.txt');
    const patientUpload = files.uploadPatientFile('P/1', file);
    const request = http.expectOne({ method: 'POST', url: '/api/patients/P%2F1/files' });
    expect(request.request.body.get('file').name).toBe('scan.txt');
    request.flush(null);
    await patientUpload;
    let saved = false;
    const pending = files.withLabFiles(
      [{ file, category: 'Supporting document' }],
      async ([meta]) => {
        saved = true;
        return meta.id;
      },
    );
    expect(saved).toBe(false);
    http.expectOne({ method: 'POST', url: '/api/lab-files' }).flush({ id: 'blob1' });
    expect(await pending).toBe('blob1');
  });
});
