import { PlanStatus } from './models';
import { TestBed } from '@angular/core/testing';
import { ClinicStore } from './clinic-store';
import { shiftDay } from './date';
import {
  LabOrderSpecs,
  labDeadline,
  labExpenseActivity,
  labNeedsAttention,
  labPaid,
  labTotals,
} from './laboratory';
import { LaboratoryStore } from './laboratory-store';

describe('laboratory workflow', () => {
  let clinic: ClinicStore;
  let labs: LaboratoryStore;
  let specs: LabOrderSpecs;
  const order = (id: string) => clinic.data().labOrders.find((o) => o.id === id)!;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({});
    clinic = TestBed.inject(ClinicStore);
    labs = TestBed.inject(LaboratoryStore);
    specs = {
      patientId: 'P-1043',
      planId: 'PL-0103',
      laboratoryId: 'LAB-0001',
      workType: 'Implant crown',
      teeth: [26],
      material: 'Zirconia',
      shade: 'A2',
      implant: 'Test platform',
      quantity: 1,
      instructions: '',
      dueDate: clinic.today(),
    };
  });

  it('validates the patient, plan, service, FDI selection, quantity and date before creating the draft', async () => {
    const before = clinic.data().labOrders.length;
    for (const invalid of [
      { patientId: 'P-1042' },
      { planId: 'missing' },
      { laboratoryId: 'missing' },
      { workType: 'Denture' as const },
      { teeth: [59] },
      { teeth: [] },
      { quantity: 1.2 },
      { dueDate: '2026-02-31' },
    ])
      await expect(labs.saveOrder({ ...specs, ...invalid }, 0, [])).rejects.toThrow();
    expect(clinic.data().labOrders).toHaveLength(before);
    const id = await labs.saveOrder({ ...specs, teeth: [26, 55, 26] }, 0, []);
    expect(order(id)).toMatchObject({ status: 'Draft', teeth: [26, 55], planId: specs.planId });
  });

  it('keeps each delivery, required revision reason and fitting in sequence and stops deadline alerts on receipt', async () => {
    const today = clinic.today();
    const id = await labs.saveOrder(specs, 0, []);
    await expect(labs.changeStatus(id, 'Draft', 'Fitted / completed', '', '')).rejects.toThrow();
    await labs.changeStatus(id, 'Draft', 'Sent to laboratory', '', '');
    await labs.changeStatus(id, 'Sent to laboratory', 'Accepted', '', '');
    await labs.changeStatus(id, 'Accepted', 'In Progress', '', '');
    await labs.changeStatus(id, 'In Progress', 'Ready for delivery', '', '');
    await expect(
      labs.changeStatus(id, 'Ready for delivery', 'Delivered to clinic', '', shiftDay(today, 1)),
    ).rejects.toThrow();
    await labs.changeStatus(id, 'Ready for delivery', 'Delivered to clinic', '', today);
    expect(labDeadline(order(id), shiftDay(today, 1))).toBe('');
    await expect(
      labs.changeStatus(id, 'Delivered to clinic', 'Revision required', ' ', ''),
    ).rejects.toThrow();
    await labs.changeStatus(id, 'Delivered to clinic', 'Revision required', 'Adjust contact', '');
    expect(order(id).deliveredDate).toBe('');
    expect(labDeadline(order(id), shiftDay(today, 1))).toBe('Overdue');
    await labs.reschedule(id, today, shiftDay(today, 9));
    expect(labNeedsAttention(order(id), today)).toBe(true);
    await labs.changeStatus(id, 'Revision required', 'In Progress', '', '');
    await labs.changeStatus(id, 'In Progress', 'Ready for delivery', '', '');
    await labs.changeStatus(id, 'Ready for delivery', 'Delivered to clinic', '', today);
    await labs.changeStatus(id, 'Delivered to clinic', 'Fitted / completed', 'Fit checked', '');
    const saved = order(id);
    expect(saved.history.filter((h) => h.deliveryDate === today)).toHaveLength(2);
    expect(saved.history.find((h) => h.action === 'Revision required')?.note).toBe(
      'Adjust contact',
    );
    expect(saved.history.at(-1)).toMatchObject({
      action: 'Fitted / completed',
      note: 'Fit checked',
      author: clinic.profile().name,
    });
    const plan = clinic.plans().find((p) => p.id === saved.planId)!;
    expect(plan.sessions.filter((s) => s.labOrderId === id)).toHaveLength(1);
    expect(plan.status).toBe(PlanStatus.InProgress);
    expect(labNeedsAttention(saved, today)).toBe(false);
  });

  it('records a partial supplier payment once and reports costs and cash on their effective dates', async () => {
    const id = 'LO-0100';
    const today = clinic.today();
    const invoices = structuredClone(clinic.data().invoices);
    const payment = { id: 'one-payment', date: today, method: 'Bank transfer', amount: 15125 };
    await Promise.all([labs.recordPayment(id, payment), labs.recordPayment(id, payment)]);
    await expect(
      labs.recordPayment(id, { ...payment, id: 'over', amount: 30000 }),
    ).rejects.toThrow();
    await expect(labs.changeCost(id, 65000, 35000)).rejects.toThrow();
    await labs.changeCost(id, 65000, 70000);
    const saved = order(id);
    expect(labPaid(saved)).toBe(35125);
    expect(labTotals([saved])).toEqual({ cost: 70000, paid: 35125, balance: 34875 });
    expect(labExpenseActivity(saved, today, today)).toEqual({
      cost: 5000,
      paid: 15125,
      balance: 34875,
    });
    const yesterday = shiftDay(today, -1);
    expect(labExpenseActivity(saved, yesterday, yesterday)).toEqual({
      cost: 0,
      paid: 20000,
      balance: 45000,
    });
    expect(clinic.data().invoices).toEqual(invoices);
  });

  it('merges concurrent notes into edits, rejects stale edits and preserves order records across reloads', async () => {
    const id = await labs.saveOrder(specs, 0, []);
    const old = order(id);
    const file = {
      id: 'scan-id',
      name: 'scan.stl',
      category: 'Intraoral scan' as const,
      date: clinic.today(),
    };
    await labs.addNote(id, 'Scan received', [file]);
    await labs.saveOrder({ ...specs, shade: 'A3' }, 0, [], old);
    await expect(labs.saveOrder({ ...specs, shade: 'A1' }, 0, [], old)).rejects.toThrow();
    TestBed.resetTestingModule();
    clinic = TestBed.inject(ClinicStore);
    expect(order(id)).toMatchObject({ attachments: [file], shade: 'A3' });
    expect(order(id).history.some((h) => h.note === 'Scan received')).toBe(true);
  });

  it('limits clinical records to the treating dentist and separates reception, clinical and accounting actions', async () => {
    clinic.switchProfile('lina');
    expect(clinic.labOrders()).toHaveLength(0);
    await expect(labs.saveOrder(specs, 0, [])).rejects.toThrow();
    await expect(labs.addNote('LO-0100', 'private', [])).rejects.toThrow();
    clinic.switchProfile('omar');
    const id = await labs.saveOrder(specs, 0, []);
    await expect(labs.changeCost(id, 0, 10000)).rejects.toThrow();
    clinic.switchProfile('dina');
    await labs.changeStatus(id, 'Draft', 'Sent to laboratory', '', '');
    await expect(
      labs.changeStatus(id, 'Sent to laboratory', 'Cancelled', '', ''),
    ).rejects.toThrow();
    clinic.switchProfile('rana');
    await expect(labs.changeStatus(id, 'Sent to laboratory', 'Accepted', '', '')).rejects.toThrow();
    await labs.changeCost(id, 0, 10000);
    clinic.switchProfile('salma');
    await labs.changeStatus(id, 'Sent to laboratory', 'Cancelled', '', '');
    expect(labNeedsAttention(order(id), clinic.today())).toBe(false);
  });

  it('opens an earlier workspace without laboratory collections and retains the existing records', () => {
    const anchor = clinic.today();
    const patient = { ...clinic.data().patients[0], name: 'Existing patient' };
    localStorage.setItem(
      'dental-clinic-os.v2',
      JSON.stringify({ anchor, changes: { patients: [patient, clinic.data().patients[1]] } }),
    );
    TestBed.resetTestingModule();
    clinic = TestBed.inject(ClinicStore);
    expect(clinic.patient(patient.id)?.name).toBe('Existing patient');
    expect(clinic.data().laboratories.length).toBeGreaterThan(0);
    expect(clinic.labOrders()).toEqual([]);
  });
});
