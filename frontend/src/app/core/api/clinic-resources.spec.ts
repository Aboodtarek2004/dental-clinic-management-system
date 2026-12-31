import { alertsQuery } from '../../features/alerts/alerts.api';
import {
  VisitType,
  AppointmentStatus,
  PlanStatus,
  ToothProblem,
  ToothSurface,
  AllergySeverity,
  AllergyStatus,
  AllergyType,
  type Patient,
  type Staff,
  type Invoice,
  type Claim,
} from '../models';
import { financialSummary } from '../accounts';
import { AccountStore } from '../account-store';
import { provideRouter } from '@angular/router';
import { Reports } from '../../features/operations/reports';
import { WorkspaceSearch } from '../../ui/workspace-search';
import { Overview } from '../../features/overview/overview';
import { FinanceOverview } from '../../features/finance/finance-overview';
import { WorkspaceHeader } from '../../ui/workspace-header';
import { ClinicResources } from './clinic-resources';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ClinicStore } from '../clinic-store';
import { ClinicFiles } from '../attachments';
import { API_BASE, reloadWorkspace } from './api-client';
import { RecordCorrections } from '../record-corrections';
import { LaboratoryStore } from '../laboratory-store';
import { createDemo } from '../seed';

const person: Staff = {
  id: 'server-staff',
  role: 'Clinic administrator',
  active: true,
  firstName: 'Salma',
  middleName: 'Rami',
  lastName: 'Ali',
  name: 'Salma Rami Ali',
  email: '',
  start: '08:00',
  end: '17:00',
};
const patient: Patient = {
  id: 'p1',
  firstName: 'Maya',
  middleName: 'Nour',
  lastName: 'Saad',
  name: 'Maya Nour Saad',
  phone: '',
  email: '',
  birthDate: '',
  allergies: [],
  medications: '',
  history: '',
  registered: '2026-01-01',
};
describe('connected clinic workspace', () => {
  let store: ClinicStore;
  let http: HttpTestingController;
  const me = '/api/me';
  const patients = '/api/patients';
  // Resume the callbacks scheduled by the HTTP promise and the serialized save queue.
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  beforeEach(() => {
    localStorage.setItem('dental-clinic-os.v2', 'demo-sentinel');
    sessionStorage.setItem('dental-profile', 'salma');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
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
    expect(localStorage.getItem('dental-clinic-os.v2')).toBe('demo-sentinel');
    localStorage.removeItem('dental-clinic-os.v2');
    sessionStorage.removeItem('dental-profile');
  });
  async function load(staff: Staff[] = [person], collections: Record<string, object[]> = {}) {
    const pending = store.initialize();
    const session = http.expectOne({ method: 'GET', url: me });
    expect(session.request.headers.has('If-Match')).toBe(false);
    session.flush({ profileId: person.id });
    await tick();
    const requests = http.match((r) => r.method === 'GET');
    expect(requests.some((r) => r.request.url === patients)).toBe(true);
    for (const req of requests) {
      expect(req.request.headers.has('If-Match')).toBe(false);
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
  it.each([false, true])(
    'reads and writes staff using separate name fields (existing=%s)',
    async (existing) => {
      const staff = TestBed.inject(ClinicResources).staff;
      const { name, ...fields } = person;
      const list = staff.listStaff();
      http.expectOne('/api/staff').flush([fields]);
      expect(await list).toEqual([person]);
      const save = staff.save(person, existing).send();
      const request = http.expectOne({
        method: existing ? 'PUT' : 'POST',
        url: existing ? '/api/staff/' + person.id : '/api/staff',
      });
      expect(request.request.body).not.toHaveProperty('name');
      expect(request.request.body).toMatchObject(fields);
      request.flush(null);
      await save;
    },
  );
  it('confirms the clinic pay setting from the API, omits commission terms, and filters legacy reports', async () => {
    await load();
    expect(store.commissions()).toBe(true);
    const pending = store.setDoctorCommissions(false);
    await tick();
    const change = http.expectOne({ method: 'PUT', url: '/api/settings/doctor-commissions' });
    expect(change.request.headers.has('If-Match')).toBe(false);
    expect(change.request.body).toEqual({ enabled: false });
    change.flush(null);
    await tick();
    http.expectOne(me).flush({ profileId: person.id, doctorCommissions: false });
    await pending;
    expect(store.commissions()).toBe(false);
    const invoice = store.issueInvoice({
      id: '',
      patientId: patient.id,
      planId: null,
      date: store.today(),
      discount: 0,
      insurerShare: 0,
      items: [{ label: 'Consultation', fee: 10000, tooth: null }],
      payments: [],
    });
    await tick();
    const post = http.expectOne({ method: 'POST', url: '/api/invoices' });
    expect(post.request.body).not.toHaveProperty('doctorCommission');
    expect(post.request.headers.has('If-Match')).toBe(false);
    post.flush(null);
    await tick();
    http.expectOne('/api/invoices').flush([post.request.body]);
    await invoice;
    const fixture = TestBed.createComponent(Reports);
    fixture.componentRef.setInput('report', 'payments');
    fixture.detectChanges();
    await tick();
    const report = http.expectOne((r) => r.url === '/api/reports');
    expect(report.request.params.has('kind')).toBe(false);
    report.flush({
      sections: [
        { title: 'Doctor earnings', columns: ['Commission percentage'], rows: [[50]] },
        { title: 'Doctor payments', columns: ['Dentist'], rows: [['Doctor A']] },
        { title: 'Rates', columns: ['Commission percentage'], rows: [[40]] },
        {
          title: 'Daily cash activity (JOD)',
          columns: ['Expense payments', 'Doctor payments', 'Net cash flow'],
          rows: [[12.1, 3.2, -15.3]],
        },
      ],
      metrics: [
        { label: 'Doctor balances', value: 8 },
        { label: 'Net cash flow', value: -15.3 },
      ],
    });
    await tick();
    fixture.detectChanges();
    expect(fixture.componentInstance.sections()).toEqual([
      {
        title: 'Daily cash activity (JOD)',
        columns: ['Operating payments', 'Net cash flow'],
        rows: [[15.3, -15.3]],
      },
    ]);
    expect(fixture.componentInstance.cards()).toEqual([{ label: 'Net cash flow', value: -15.3 }]);
  });
  it('refreshes active queries only after saved records have been read back', async () => {
    const alerts = TestBed.runInInjectionContext(() => alertsQuery(() => '2026-01-02'))!;
    TestBed.tick();
    await tick();
    const url = '/api/alerts?date=2026-01-02';
    http.expectNone(url);
    await load();
    TestBed.tick();
    await tick();
    const counts = { labFollowUp: 0, pendingClaims: 0, lowStock: 0, pendingVisits: 1 };
    http.expectOne(url).flush(counts);
    await tick();
    expect(alerts.value()?.pendingVisits).toBe(1);

    const edit = store.savePatient({ ...patient, firstName: 'Renamed' });
    await tick();
    const put = http.expectOne({ method: 'PUT', url: patients + '/p1' });
    expect(put.request.headers.has('If-Match')).toBe(false);
    put.flush(null, { status: 204, statusText: 'No Content' });
    await tick();
    http.expectNone(url);
    http.expectOne(patients).flush([{ ...patient, firstName: 'Renamed' }]);
    await edit;
    TestBed.tick();
    await tick();
    const refresh = http.expectOne(url);
    expect(refresh.request.headers.has('If-Match')).toBe(false);
    refresh.flush({ ...counts, pendingVisits: 2 });
    await tick();
    expect(alerts.value()?.pendingVisits).toBe(2);
  });
  it('requests the selected report and disables export after a failed filter change', async () => {
    await load();
    const fixture = TestBed.createComponent(Reports);
    const report = fixture.componentInstance;
    report.period.set('Day');
    report.date.set('2026-12-02');
    fixture.detectChanges();
    await tick();
    const req = http.expectOne((r) => r.url === '/api/reports');
    expect(req.request.params.get('start')).toBe('2026-12-02');
    expect(req.request.params.get('end')).toBe('2026-12-02');
    expect(req.request.headers.has('If-Match')).toBe(false);
    req.flush({
      metrics: [],
      sections: [{ title: 'Clinic activity', columns: ['Count'], rows: [[75]] }],
    });
    await tick();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('75');
    report.date.set('2026-12-03');
    fixture.detectChanges();
    await tick();
    http
      .expectOne((r) => r.url === '/api/reports')
      .flush({}, { status: 503, statusText: 'Offline' });
    await tick();
    fixture.detectChanges();
    expect(report.ready()).toBe(false);
    expect(report.sections()).toEqual([]);
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();
  });
  it('cancels superseded searches and only displays the new results', async () => {
    await load();
    const search = TestBed.runInInjectionContext(() => new WorkspaceSearch());
    search.query.set('First');
    TestBed.tick();
    await tick();
    const first = http.expectOne((r) => r.url === '/api/search');
    search.query.set('Second');
    TestBed.tick();
    await tick();
    expect(first.cancelled).toBe(true);
    const req = http.expectOne((r) => r.url === '/api/search');
    expect(req.request.params.get('q')).toBe(search.term());
    req.flush([
      {
        label: 'Patients',
        icon: 'users',
        records: [{ title: 'Second result', detail: 'P2', path: ['/patients', 'P2'] }],
      },
      {
        label: 'Appointments',
        icon: 'calendar',
        records: [
          {
            title: 'Visit',
            detail: '26 Dec · 15:45:46.123 – 04:15:30 PM',
            path: ['/appointments'],
          },
        ],
      },
    ]);
    await tick();
    TestBed.tick();
    expect(search.groups()[0].records[0].title).toBe('Second result');
    expect(search.groups()[1].records[0].detail).toBe('26 Dec · 03:45 PM – 04:15 PM');
  });
  it('loads the two dashboards and alert counts through their feature endpoints', async () => {
    await load();
    const overview = TestBed.createComponent(Overview);
    const finance = TestBed.createComponent(FinanceOverview);
    const header = TestBed.createComponent(WorkspaceHeader);
    header.componentRef.setInput('title', 'Overview');
    overview.detectChanges();
    finance.detectChanges();
    header.detectChanges();
    await tick();
    http
      .expectOne((r) => r.url === '/api/overview')
      .flush({
        appointments: [],
        claims: [],
        stock: [],
        deliveries: [],
        receipts: {},
        obligations: { suppliers: 0, doctors: 0, unpaidExpenses: 0 },
        totals: {
          patients: 243,
          monthRegistrations: 0,
          openInvoices: 0,
          patientBalance: 0,
          pendingClaims: 0,
          requested: 0,
          lowStock: 0,
        },
      });
    http
      .expectOne((r) => r.url === '/api/finance/overview')
      .flush({ summary: { ...financialSummary(store.data()), revenue: 123000 }, receipts: {} });
    http
      .expectOne((r) => r.url === '/api/alerts')
      .flush({ labFollowUp: 0, pendingClaims: 5, lowStock: 0, pendingVisits: 0 });
    await tick();
    overview.detectChanges();
    finance.detectChanges();
    header.detectChanges();
    expect(overview.componentInstance.cards()[1].value).toBe('243');
    expect(finance.componentInstance.summary().revenue).toBe(123000);
    expect(header.componentInstance.alerts()[0].count).toBe(5);
  });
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
  it('submits a settled expense in one write and refreshes bills and payments', async () => {
    await load();
    const row = createDemo(store.today()).expenses[0];
    const p = {
      id: 'first',
      amount: row.amount,
      date: store.today(),
      method: 'Cash' as const,
      reference: '',
      notes: '',
    };
    const pending = TestBed.inject(AccountStore).expense(row, undefined, p);
    await tick();
    const post = http.expectOne({ method: 'POST', url: '/api/expenses' });
    expect(post.request.body).toEqual({ ...row, initialPayment: p });
    post.flush(null);
    await tick();
    http.expectOne('/api/expenses').flush([row]);
    http.expectOne('/api/expense-payments').flush([{ ...p, expenseId: row.id }]);
    await pending;
    expect(store.data().expensePayments[0].date).toBe(p.date);
  });
  it('voids a selected expense payment and refreshes the payment history', async () => {
    const row = createDemo(store.today()).expenses[0];
    const payment = {
      id: 'p1',
      expenseId: row.id,
      amount: row.amount,
      date: store.today(),
      method: 'Cash' as const,
      reference: '',
      notes: '',
    };
    await load([person], { '/api/expenses': [row], '/api/expense-payments': [payment] });
    const pending = TestBed.inject(AccountStore).voidExpensePayment(payment, 0, 'duplicate');
    await tick();
    const post = http.expectOne({
      method: 'POST',
      url: '/api/expenses/' + row.id + '/payments/p1/void',
    });
    expect(post.request.body).toEqual({ reason: 'duplicate', expectedBalance: 0 });
    post.flush(null);
    await tick();
    http
      .expectOne('/api/expense-payments')
      .flush([{ ...payment, voided: { date: store.today(), reason: 'duplicate' } }]);
    await pending;
    expect(financialSummary(store.data()).expensesPaid).toBe(0);
  });
  it('updates an expense by ID and reloads the server row', async () => {
    const original = createDemo(store.today()).expenses[0];
    await load([person], { '/api/expenses': [original] });
    const changed = { ...original, amount: 124125 };
    const pending = TestBed.inject(AccountStore).expense(changed, original);
    await tick();
    const put = http.expectOne({ method: 'PUT', url: '/api/expenses/' + original.id });
    expect(put.request.body).toEqual(changed);
    expect(put.request.headers.has('If-Match')).toBe(false);
    expect(store.data().expenses[0]).toEqual(original);
    put.flush(null);
    await tick();
    const get = http.expectOne({ method: 'GET', url: '/api/expenses' });
    expect(get.request.headers.has('If-Match')).toBe(false);
    get.flush([changed]);
    await pending;
    expect(store.data().expenses).toEqual([changed]);
  });
  it('creates a patient with a plain JSON body and publishes the server record', async () => {
    await load();
    const pending = store.savePatient({ ...patient, id: '' });
    await tick();
    const post = http.expectOne({ method: 'POST', url: patients });
    const id = post.request.body.id;
    const { name, ...fields } = patient;
    expect(post.request.body).toEqual({ ...fields, id });
    expect(post.request.headers.has('If-Match')).toBe(false);
    expect(store.patient(id)).toBeUndefined();
    post.flush(null, { status: 201, statusText: 'Created' });
    await tick();
    const get = http.expectOne({ method: 'GET', url: patients });
    expect(get.request.headers.has('If-Match')).toBe(false);
    get.flush([{ ...fields, id, firstName: 'Canonical' }]);
    expect(await pending).toBe(id);
    expect(store.patient(id)?.name).toBe('Canonical Nour Saad');
  });
  it('queues a soft delete after an edit and refreshes both patient lists', async () => {
    await load();
    const canonical = { ...patient, firstName: 'Renamed', name: 'Renamed Nour Saad' };
    const edit = store.savePatient(canonical);
    const deleted = TestBed.inject(RecordCorrections).remove('patients', canonical);
    await tick();
    const put = http.expectOne({ method: 'PUT', url: patients + '/p1' });
    expect(put.request.body).not.toHaveProperty('name');
    expect(put.request.body).toMatchObject({
      firstName: 'Renamed',
      middleName: 'Nour',
      lastName: 'Saad',
    });
    put.flush(null);
    await tick();
    http.expectOne(patients).flush([canonical]);
    await edit;
    await tick();
    const del = http.expectOne({ method: 'DELETE', url: patients + '/p1' });
    expect(del.request.headers.has('If-Match')).toBe(false);
    del.flush(null);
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
    post.flush(null);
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
  it.each([
    ['/api/appointments', { status: 6, type: 1 }],
    ['/api/waiting-list', { type: '2' }],
    ['/api/treatment-plans', { status: 'Planned' }],
    ['/api/tooth-findings', { condition: 0 }],
    ['/api/tooth-findings', { condition: 1, surface: 9 }],
  ] as const)('rejects unsupported codes from %s', async (path, row) => {
    await expect(load([person], { [path]: [row] })).rejects.toThrow('unsupported clinic code');
    expect(store.data().appointments).toEqual([]);
  });
  it('posts numeric plan, tooth and allergy codes and preserves both unknown zeros', async () => {
    const api = TestBed.inject(ClinicResources);
    const plan = api.plans
      .save(
        {
          id: 'p',
          title: 'Care',
          status: PlanStatus.InProgress,
          procedures: [],
          sessions: [],
          patientId: 'p1',
          dentistId: 'd1',
          date: '2026-01-02',
        },
        false,
      )
      .send();
    const planReq = http.expectOne('/api/treatment-plans');
    expect(planReq.request.body.status).toBe(1);
    planReq.flush(null);
    await plan;
    const finding = api.patients
      .addFinding({
        id: 'f',
        patientId: 'p1',
        tooth: 16,
        condition: ToothProblem.Caries,
        surface: ToothSurface.Palatal,
        note: '',
        at: '2026-01-02T08:00:00Z',
        author: 'Test',
      })
      .send();
    const req = http.expectOne('/api/patients/p1/findings');
    expect(req.request.body).toMatchObject({ condition: 1, surface: 8 });
    req.flush(null);
    await finding;
    const update = api.patients
      .update({
        ...patient,
        allergies: [
          {
            id: 'a',
            allergen: 'test',
            reaction: '',
            author: 'Test',
            updatedAt: '2026-01-02T08:00:00Z',
            type: AllergyType.Material,
            severity: AllergySeverity.Unknown,
            status: AllergyStatus.Unknown,
          },
        ],
      })
      .send();
    const patientReq = http.expectOne('/api/patients/p1');
    expect(patientReq.request.body.allergies[0]).toMatchObject({ type: 3, severity: 0, status: 0 });
    patientReq.flush(null);
    await update;
  });
  it('submits a lab status correction with the original event and refreshes the order and plan together', async () => {
    const { labOrders, plans } = createDemo('2026-01-02');
    const order = labOrders[0];
    await load([person], { '/api/lab-orders': labOrders, '/api/treatment-plans': plans });
    const restoreEventId = order.history[2].id;
    const expectedEventId = order.history[3].id;
    const saved = TestBed.inject(LaboratoryStore).correctStatus(
      order,
      restoreEventId,
      ' Wrong stage ',
    );
    await tick();
    const put = http.expectOne({ method: 'PUT', url: '/api/lab-orders/' + order.id + '/status' });
    expect(put.request.headers.has('If-Match')).toBe(false);
    expect(put.request.body).toEqual({
      from: 'In Progress',
      to: 'Accepted',
      note: 'Wrong stage',
      deliveryDate: '',
      correction: { expectedEventId, restoreEventId },
    });
    put.flush(null);
    await tick();
    const event = {
      action: 'Status corrected',
      id: 'server-correction',
      author: person.name,
      at: '2026-01-02T11:00:00Z',
      note: 'Wrong stage',
      correction: { from: 'In Progress', to: 'Accepted', restoreEventId },
    };
    http
      .expectOne('/api/lab-orders')
      .flush([{ ...order, status: 'Accepted', history: [...order.history, event] }]);
    http.expectOne('/api/treatment-plans').flush(plans);
    await saved;
    expect(store.labOrders()[0].status).toBe('Accepted');
    expect(store.labOrders()[0].history.at(-1)).toEqual(event);
  });
  it('books a waiting-list patient with one server transaction', async () => {
    await load();
    const booking = TestBed.inject(ClinicResources).appointments.save(
      {
        id: 'v1',
        patientId: 'p1',
        dentistId: 'd1',
        roomId: 'R1',
        date: '2026-01-02',
        start: '09:00',
        minutes: 30,
        type: VisitType.Consultation,
        status: AppointmentStatus.Pending,
        notes: '',
      },
      false,
      'w/1',
    );
    const pending = booking.send();
    const req = http.expectOne({ method: 'POST', url: '/api/appointments?waitingId=w%2F1' });
    expect(req.request.body).toMatchObject({ patientId: 'p1', type: 1, status: 1 });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await pending;
    http.expectNone('/api/waiting-list/w%2F1');
  });
  it.each([409, 503])(
    'blocks further writes after conflict or uncertain commit (%s)',
    async (status) => {
      await load();
      const pending = store.savePatient({ ...patient, firstName: 'Edit' });
      await tick();
      http.expectOne(patients + '/p1').flush({}, { status, statusText: 'Failed' });
      await expect(pending).rejects.toThrow();
      expect(store.patient('p1')).toEqual(patient);
      await expect(store.savePatient(patient)).rejects.toThrow(reloadWorkspace);
    },
  );
  it('requires reconciliation when re-reading after an accepted edit fails', async () => {
    await load();
    const pending = store.savePatient({ ...patient, firstName: 'Edit' });
    await tick();
    http.expectOne(patients + '/p1').flush(null);
    await tick();
    http.expectOne(patients).flush({}, { status: 403, statusText: 'Forbidden' });
    await expect(pending).rejects.toThrow(reloadWorkspace);
    expect(store.storageNotice()).toBe(reloadWorkspace);
  });
  it('keeps the editor usable after rejected validation', async () => {
    await load();
    const pending = store.savePatient({ ...patient, firstName: 'Edit' });
    await tick();
    http
      .expectOne(patients + '/p1')
      .flush({ detail: 'Invalid name.' }, { status: 422, statusText: 'Invalid' });
    await expect(pending).rejects.toThrow('Invalid name.');
    expect(store.storageNotice()).toBe('');
  });
  it('posts numeric history codes and uses the persisted ID for edits and patient file links', async () => {
    await load();
    const history = '/api/medical-history';
    const path = patients + '/p1/medical-history';
    const draft = { type: 3 as const, description: 'Surgery example' };
    const created = store.saveMedicalHistory('p1', draft);
    await tick();
    const post = http.expectOne({ method: 'POST', url: path });
    expect(post.request.body).toEqual({
      ...draft,
      patientId: 'p1',
      recordedAt: expect.any(String),
      resolvedAt: null,
    });
    expect(post.request.headers.has('If-Match')).toBe(false);
    const entry = { ...post.request.body, historyId: 501 };
    post.flush(null);
    await tick();
    http.expectOne(history).flush([entry]);
    await created;
    expect(store.medicalHistoryFor('p1')).toEqual([entry]);
    const changed = store.saveMedicalHistory('p1', { ...draft, resolved: true }, entry);
    await tick();
    const put = http.expectOne({ method: 'PUT', url: path + '/501' });
    expect(put.request.body).toEqual({ ...entry, resolvedAt: expect.any(String) });
    put.flush(null);
    await tick();
    http.expectOne(history).flush([put.request.body]);
    await changed;
    const files = TestBed.inject(ClinicFiles);
    const file = new File(['fake'], 'test.txt');
    const attach = files.uploadPatientFile('p1', file, 501);
    const multipart = http.expectOne({ method: 'POST', url: patients + '/p1/files' });
    expect(multipart.request.body.get('historyId')).toBe('501');
    expect(multipart.request.body.get('file').name).toBe('test.txt');
    multipart.flush(null);
    await attach;
    const meta = {
      id: 'scan/1',
      patientId: 'p1',
      name: 'test.txt',
      date: '2026-12-10',
      size: 4,
      historyId: 501,
    };
    const read = files.listPatientFiles('p1');
    http.expectOne(patients + '/p1/files').flush([meta, { ...meta, patientId: 'p2' }]);
    expect(await read).toEqual([meta]);
    const detach = files.setPatientFileHistory(meta, null);
    const saved = http.expectOne({ method: 'PUT', url: patients + '/p1/files/scan%2F1/history' });
    expect(saved.request.body).toEqual({ historyId: null, previousHistoryId: 501 });
    saved.flush(null);
    await detach;
  });
  it('rejects unsupported medical history codes from the server', async () => {
    await expect(
      load([person], {
        '/api/medical-history': [
          {
            patientId: patient.id,
            historyId: 501,
            type: 6,
            description: 'test',
            recordedAt: '2026-12-10T09:00:00Z',
            resolvedAt: null,
          },
        ],
      }),
    ).rejects.toThrow(/unsupported clinic code/);
  });
  it('routes patient files over HTTP and waits for a lab upload before linking it', async () => {
    const files = TestBed.inject(ClinicFiles);
    const file = new File(['test'], 'scan.txt');
    const patientUpload = TestBed.inject(ClinicResources).patients.uploadFile('P/1', file);
    const request = http.expectOne({ method: 'POST', url: '/api/patients/P%2F1/files' });
    expect(request.request.body.get('file').name).toBe('scan.txt');
    expect(request.request.body.has('historyId')).toBe(false);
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
