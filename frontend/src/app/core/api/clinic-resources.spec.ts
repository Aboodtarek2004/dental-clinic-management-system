import { ClinicResources } from './clinic-resources';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ClinicStore } from '../clinic-store';
import { ClinicFiles } from '../attachments';
import { API_BASE, reloadWorkspace } from './api-client';
import { RecordCorrections } from '../record-corrections';
import type { Patient, Staff, Invoice, Claim } from '../models';

const person: Staff = {
  id: 'server-staff',
  role: 'Clinic administrator',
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
describe('connected clinic workspace', () => {
  let store: ClinicStore;
  let http: HttpTestingController;
  const me = '/api/me';
  const patients = '/api/patients';
  const etag = { ETag: '"v1"' };
  const updated = { ETag: '"v2"' };
  // Resume the callbacks scheduled by the HTTP promise and the serialized save queue.
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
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
  async function load(staff: Staff[] = [person], collections: Record<string, object[]> = {}) {
    const pending = store.initialize();
    http.expectOne({ method: 'GET', url: me }).flush({ profileId: person.id }, { headers: etag });
    await tick();
    const requests = http.match((r) => r.method === 'GET');
    expect(requests.some((r) => r.request.url === patients)).toBe(true);
    for (const req of requests) {
      expect(req.request.headers.get('If-Match')).toBe(etag.ETag);
      req.flush(
        req.request.url === patients
          ? [patient]
          : req.request.url === '/api/staff'
            ? staff
            : (collections[req.request.url] ?? []),
      );
    }
    return pending;
  }
  it('requires a signed-in session before requesting records', async () => {
    const pending = store.initialize();
    http.expectOne(me).flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(pending).rejects.toThrow('Sign in');
    http.expectNone(patients);
    expect(store.data().patients).toEqual([]);
  });
  it('requires an active staff record for the employee', async () => {
    await expect(load([])).rejects.toThrow('invalid employee');
    expect(store.data().patients).toEqual([]);
  });
  it('creates a patient with a plain JSON body and publishes the server record', async () => {
    await load();
    const pending = store.savePatient({ ...patient, id: '' });
    await tick();
    const post = http.expectOne({ method: 'POST', url: patients });
    const id = post.request.body.id;
    expect(post.request.body).toEqual({ ...patient, id });
    expect(post.request.headers.get('If-Match')).toBe(etag.ETag);
    expect(store.patient(id)).toBeUndefined();
    post.flush(null, { status: 201, statusText: 'Created', headers: updated });
    await tick();
    const get = http.expectOne({ method: 'GET', url: patients });
    expect(get.request.headers.get('If-Match')).toBe(updated.ETag);
    get.flush([{ ...patient, id, name: 'Canonical' }]);
    expect(await pending).toBe(id);
    expect(store.patient(id)?.name).toBe('Canonical');
  });
  it('queues a soft delete after an edit and refreshes both patient lists', async () => {
    await load();
    const canonical = { ...patient, name: 'Renamed' };
    const edit = store.savePatient(canonical);
    const deleted = TestBed.inject(RecordCorrections).remove('patients', canonical);
    await tick();
    http.expectOne({ method: 'PUT', url: patients + '/p1' }).flush(null, { headers: updated });
    await tick();
    http.expectOne(patients).flush([canonical]);
    await edit;
    await tick();
    const del = http.expectOne({ method: 'DELETE', url: patients + '/p1' });
    expect(del.request.headers.get('If-Match')).toBe(updated.ETag);
    del.flush(null, { headers: { ETag: '"v3"' } });
    await tick();
    http.expectOne(patients).flush([]);
    http.expectOne(patients + '?deleted=true').flush([canonical]);
    await deleted;
    expect(store.data().removed?.patients).toEqual([canonical]);
  });
  it('posts an insurer payment once and refreshes the invoice and claim from the server', async () => {
    const invoice: Invoice = {
      id: 'i1',
      patientId: 'p1',
      planId: null,
      date: '2026-01-01',
      items: [{ label: 'Exam', fee: 10000, tooth: null }],
      discount: 0,
      insurerShare: 5000,
      payments: [],
    };
    const claim: Claim = {
      id: 'c1',
      invoiceId: 'i1',
      provider: 'Test',
      member: 'M1',
      requested: 5000,
      approved: 5000,
      status: 'Approved',
    };
    await load([person], { '/api/invoices': [invoice], '/api/insurance/claims': [claim] });
    const payment = { payer: 'Insurer' as const, amount: 5000, method: 'Cash', date: '2026-01-02' };
    const saved = store.recordPayment(invoice.id, payment, 'payment-1');
    await tick();
    const post = http.expectOne({ method: 'POST', url: '/api/invoices/i1/payments' });
    expect(post.request.body).toEqual({ ...payment, requestId: 'payment-1' });
    post.flush(null, { headers: updated });
    await tick();
    http
      .expectOne('/api/invoices')
      .flush([{ ...invoice, payments: [{ ...payment, id: 'receipt-1', requestId: 'payment-1' }] }]);
    http.expectOne('/api/insurance/claims').flush([{ ...claim, status: 'Paid' }]);
    await saved;
    expect(store.invoices()[0].payments[0].id).toBe('receipt-1');
    expect(store.data().claims[0].status).toBe('Paid');
    await store.recordPayment(invoice.id, payment, 'payment-1');
  });
  it('books a waiting-list patient with one server transaction', async () => {
    await load();
    const booking = TestBed.inject(ClinicResources).appointments.save(
      {
        id: 'v1',
        patientId: 'p1',
        dentistId: 'd1',
        date: '2026-01-02',
        start: '09:00',
        minutes: 30,
        type: 'Visit',
        status: 'Pending',
        notes: '',
      },
      false,
      'w/1',
    );
    const pending = booking.send(etag.ETag);
    const req = http.expectOne({ method: 'POST', url: '/api/appointments?waitingId=w%2F1' });
    expect(req.request.body.patientId).toBe('p1');
    req.flush(null, { headers: updated });
    expect(await pending).toBe(updated.ETag);
    http.expectNone('/api/waiting-list/w%2F1');
  });
  it.each([409, 503])(
    'blocks further writes after conflict or uncertain commit (%s)',
    async (status) => {
      await load();
      const pending = store.savePatient({ ...patient, name: 'Edit' });
      await tick();
      http.expectOne(patients + '/p1').flush({}, { status, statusText: 'Failed' });
      await expect(pending).rejects.toThrow();
      expect(store.patient('p1')).toEqual(patient);
      await expect(store.savePatient(patient)).rejects.toThrow(reloadWorkspace);
    },
  );
  it('requires reconciliation when re-reading after an accepted edit fails', async () => {
    await load();
    const pending = store.savePatient({ ...patient, name: 'Edit' });
    await tick();
    http.expectOne(patients + '/p1').flush(null, { headers: updated });
    await tick();
    http.expectOne(patients).flush({}, { status: 403, statusText: 'Forbidden' });
    await expect(pending).rejects.toThrow(reloadWorkspace);
    expect(store.storageNotice()).toBe(reloadWorkspace);
  });
  it('keeps the editor usable after rejected validation', async () => {
    await load();
    const pending = store.savePatient({ ...patient, name: 'Edit' });
    await tick();
    http
      .expectOne(patients + '/p1')
      .flush({ detail: 'Invalid name.' }, { status: 422, statusText: 'Invalid' });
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
