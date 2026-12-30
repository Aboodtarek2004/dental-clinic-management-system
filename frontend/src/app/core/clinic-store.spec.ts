import { AppointmentStatus, VisitType, PlanStatus, Appointment } from './models';
import { TestBed } from '@angular/core/testing';
import { ClinicStore } from './clinic-store';
import { balances, invoiceStatus, paymentLimit, toFils } from './finance';
import { scheduleError } from './scheduling';
import { shiftDay } from './date';

describe('clinic workflows', () => {
  let clinic: ClinicStore;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({});
    clinic = TestBed.inject(ClinicStore);
  });
  function visit(start: string, overrides: Partial<Appointment> = {}): Appointment {
    return {
      id: 'test-visit',
      roomId: 'R1',
      patientId: 'P-1042',
      dentistId: 'lina',
      type: VisitType.Treatment,
      date: clinic.today(),
      start,
      minutes: 30,
      status: AppointmentStatus.Confirmed,
      notes: '',
      ...overrides,
    };
  }
  it('records a retried payment once and rejects a second booking for the same slot', async () => {
    const payment = {
      payer: 'Patient' as const,
      amount: 1000,
      method: 'Cash',
      date: clinic.today(),
    };
    await Promise.all([
      clinic.recordPayment('INV-0248', payment, 'same-submission'),
      clinic.recordPayment('INV-0248', payment, 'same-submission'),
    ]);
    const invoice = clinic.data().invoices.find((i) => i.id === 'INV-0248')!;
    expect(balances(invoice).patientPaid).toBe(31000);
    expect(invoice.payments.filter((p) => p.requestId === 'same-submission')).toHaveLength(1);
    const visits = await Promise.allSettled([
      clinic.saveAppointment(visit('08:00', { id: 'first' })),
      clinic.saveAppointment(visit('08:00', { id: 'second' })),
    ]);
    expect(visits.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  });
  it('derives the preview totals from the actual records', async () => {
    const s = clinic.data();
    expect(s.patients).toHaveLength(1284);
    expect(s.appointments.filter((a) => a.date === clinic.today())).toHaveLength(18);
    expect(s.invoices.reduce((n, i) => n + balances(i).patientBalance, 0)).toBe(320000);
    expect(s.invoices.flatMap((i) => i.payments).reduce((n, p) => n + p.amount, 0)).toBe(640000);
  });
  it('rejects dentist overlaps and patient overlaps across dentists but allows touching time slots', async () => {
    const existing = [visit('09:00', { id: 'existing' })];
    const dentist = clinic.dentists()[0];
    expect(scheduleError(visit('09:15', { patientId: 'P-1043' }), existing, dentist)).toContain(
      'dentist already',
    );
    expect(
      scheduleError(visit('09:15', { dentistId: 'omar' }), existing, clinic.dentists()[1]),
    ).toContain('patient already');
    expect(scheduleError(visit('09:30'), existing, dentist)).toBe('');
    expect(scheduleError(visit('09:00', { id: 'existing' }), existing, dentist)).toBe('');
  });
  it('frees cancelled appointments and checks the entire duration against working hours', async () => {
    expect(
      scheduleError(
        visit('09:00'),
        [visit('09:00', { id: 'old', status: AppointmentStatus.Cancelled })],
        clinic.dentists()[0],
      ),
    ).toBe('');
    expect(scheduleError(visit('17:45'), [], clinic.dentists()[0])).toContain('working hours');
  });
  it('only removes a waiting-list entry when the linked appointment is successfully booked', async () => {
    const waiting = clinic.data().waiting[0];
    await expect(
      clinic.saveAppointment(visit('09:00', { patientId: waiting.patientId }), waiting.id),
    ).rejects.toThrow();
    expect(clinic.data().waiting.some((w) => w.id === waiting.id)).toBe(true);
    await clinic.saveAppointment(visit('08:00', { patientId: waiting.patientId }), waiting.id);
    expect(clinic.data().waiting.some((w) => w.id === waiting.id)).toBe(false);
    await expect(
      clinic.saveAppointment(
        visit('08:30', { patientId: waiting.patientId, id: 'repeat' }),
        waiting.id,
      ),
    ).rejects.toThrow();
  });
  it('preserves the patient and tooth from plan to invoice and prevents a second invoice', async () => {
    const id = await clinic.savePatient({
      ...clinic.data().patients[0],
      id: '',
      firstName: 'Test',
      middleName: 'New',
      lastName: 'Patient',
    });
    const plan = await clinic.savePlan({
      id: '',
      patientId: id,
      dentistId: 'lina',
      title: 'Follow-up',
      date: clinic.today(),
      status: PlanStatus.InProgress,
      sessions: [],
      procedures: [{ label: 'Single restoration', tooth: 16, fee: toFils(35.125) }],
    });
    const saved = clinic.data().plans.find((p) => p.id === plan)!;
    const draft = {
      id: '',
      patientId: id,
      planId: plan,
      doctorCommission: { doctorId: 'lina', percent: 32, standaloneCompleted: false },
      date: clinic.today(),
      items: saved.procedures,
      insurerShare: 0,
      discount: 0,
      payments: [],
    };
    const invoiceId = await clinic.issueInvoice(draft);
    const invoice = clinic.data().invoices.find((i) => i.id === invoiceId)!;
    expect(invoice.items[0].tooth).toBe(16);
    expect(invoice.patientId).toBe(id);
    await expect(clinic.issueInvoice(draft)).rejects.toThrow('already');
    expect(balances(invoice).total).toBe(35125);
  });
  it('keeps partial patient receipts, insurer approval and actual insurer payments separate', async () => {
    const invoiceId = 'INV-0248';
    const payment = {
      payer: 'Patient' as const,
      amount: 12500,
      method: 'Card',
      date: clinic.today(),
    };
    await clinic.recordPayment(invoiceId, payment);
    let invoice = clinic.data().invoices.find((i) => i.id === invoiceId)!;
    expect(balances(invoice).patientBalance).toBe(17500);
    expect(balances(invoice).insurerBalance).toBe(40000);
    await expect(clinic.recordPayment(invoiceId, { ...payment, amount: 18000 })).rejects.toThrow(
      'available balance',
    );
    await clinic.recordPayment(invoiceId, { ...payment, payer: 'Insurer', amount: 40000 });
    invoice = clinic.data().invoices.find((i) => i.id === invoiceId)!;
    expect(balances(invoice).insurerBalance).toBe(0);
    expect(clinic.data().claims.find((c) => c.invoiceId === invoiceId)?.status).toBe('Paid');
    expect(invoiceStatus(invoice)).toBe('Partially paid');
    await clinic.recordPayment(invoiceId, { ...payment, amount: 17500 });
    expect(invoiceStatus(clinic.data().invoices.find((i) => i.id === invoiceId)!)).toBe('Paid');
  });
  it('does not treat an estimate as an approved insurer payment', async () => {
    const invoice = clinic.data().invoices[1];
    const claim = clinic.data().claims.find((c) => c.invoiceId === invoice.id)!;
    expect(paymentLimit(invoice, 'Insurer', claim)).toBe(0);
    await expect(
      clinic.recordPayment(invoice.id, {
        payer: 'Insurer',
        amount: 1,
        method: 'Transfer',
        date: clinic.today(),
      }),
    ).rejects.toThrow();
    await expect(
      clinic.saveClaim({ ...claim, status: 'Paid', approved: claim.requested }),
    ).rejects.toThrow();
    await clinic.saveClaim({ ...claim, status: 'Partially Approved', approved: 10000 });
    expect(
      paymentLimit(
        invoice,
        'Insurer',
        clinic.data().claims.find((c) => c.id === claim.id),
      ),
    ).toBe(10000);
  });
  it('restores saved records in a new application instance and restricts the dentist directory', async () => {
    const tomorrow = shiftDay(clinic.today(), 1);
    await clinic.saveAppointment(visit('08:00', { date: tomorrow }));
    clinic.switchProfile('lina');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reopened = TestBed.inject(ClinicStore);
    expect(reopened.visits().some((a) => a.id === 'test-visit' && a.date === tomorrow)).toBe(true);
    expect(reopened.patients().length).toBeLessThan(reopened.data().patients.length);
    expect(reopened.visits().every((a) => a.dentistId === 'lina')).toBe(true);
  });
});
