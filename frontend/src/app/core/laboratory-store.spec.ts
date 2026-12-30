import { PlanStatus } from './models';
import { TestBed } from '@angular/core/testing';
import { ClinicStore } from './clinic-store';
import { shiftDay } from './date';
import {
  LabOrderSpecs,
  labCorrectionTargets,
  labDeadline,
  labExpenseActivity,
  labNeedsAttention,
  labPaid,
  labStatusPath,
  labStatusVersion,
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

  it('keeps an audit trail and concurrent edits, and only offers stages on the current path', async () => {
    const id = 'LO-0100';
    const original = order(id);
    const choices = labCorrectionTargets(original, clinic.role());
    expect(choices.map((event) => event.action)).toEqual([
      'Accepted',
      'Sent to laboratory',
      'Draft',
    ]);
    await labs.addNote(id, 'Keep this note', []);
    await labs.changeCost(id, 65000, 66000);
    await labs.recordPayment(id, {
      id: 'paid',
      date: clinic.today(),
      amount: 1000,
      method: 'Cash',
    });
    const before = order(id);
    await expect(labs.correctStatus(original, before.history.at(-1)!.id)).rejects.toThrow();
    await labs.correctStatus(original, choices[1].id, '  Wrong order  ');
    const saved = order(id);
    expect(saved.status).toBe('Sent to laboratory');
    expect(saved.cost).toBe(before.cost);
    expect(saved.payments).toEqual(before.payments);
    expect(saved.history.slice(0, -1)).toEqual(before.history);
    expect(saved.history.at(-1)).toMatchObject({
      action: 'Status corrected',
      author: clinic.profile().name,
      note: 'Wrong order',
      correction: { from: 'In Progress', to: 'Sent to laboratory', restoreEventId: choices[1].id },
    });
    expect(labCorrectionTargets(saved, clinic.role()).map((s) => s.action)).toEqual(['Draft']);
    await expect(labs.correctStatus(saved, choices[0].id)).rejects.toThrow();
    await labs.changeStatus(id, 'Sent to laboratory', 'Accepted', '', '');
    await labs.changeStatus(id, 'Accepted', 'In Progress', '', '');
    await expect(labs.correctStatus(original, choices[1].id)).rejects.toThrow('changed');
    await expect(
      labs.changeStatus(
        id,
        'In Progress',
        'Ready for delivery',
        '',
        '',
        labStatusVersion(original),
      ),
    ).rejects.toThrow();
    const latest = order(id);
    const target = labCorrectionTargets(latest, clinic.role())[0];
    expect(target.id).not.toBe(choices[0].id);
    const corrections = await Promise.allSettled([
      labs.correctStatus(latest, target.id),
      labs.correctStatus(latest, target.id),
    ]);
    expect(corrections.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    TestBed.resetTestingModule();
    clinic = TestBed.inject(ClinicStore);
    expect(order(id).status).toBe('Accepted');
    expect(labStatusPath(order(id)).at(-1)?.id).toBe(target.id);
    expect(order(id).history.filter((e) => e.action === 'Status corrected')).toHaveLength(2);
  });

  it('restores the right delivery after a remake and reactivates deadlines when receipt was premature', async () => {
    const id = 'LO-0100';
    const today = clinic.today();
    const yesterday = shiftDay(today, -1);
    for (const day of [yesterday, today]) {
      await labs.changeStatus(id, 'In Progress', 'Ready for delivery', '', '');
      await labs.changeStatus(id, 'Ready for delivery', 'Delivered to clinic', '', day);
      await labs.changeStatus(id, 'Delivered to clinic', 'Revision required', 'Adjust', '');
      if (day === yesterday)
        await labs.changeStatus(id, 'Revision required', 'In Progress', '', '');
    }
    const choices = labCorrectionTargets(order(id), clinic.role());
    expect(choices.filter((step) => step.action === 'Delivered to clinic')).toHaveLength(1);
    expect(choices[0].deliveryDate).toBe(today);
    await labs.correctStatus(order(id), choices[0].id);
    expect(order(id)).toMatchObject({ status: 'Delivered to clinic', deliveredDate: today });
    expect(labDeadline(order(id), shiftDay(today, 2))).toBe('');
    await labs.correctStatus(order(id), choices[1].id);
    expect(order(id)).toMatchObject({ status: 'Ready for delivery', deliveredDate: '' });
    expect(labDeadline(order(id), shiftDay(today, 2))).toBe('Overdue');
    expect(
      order(id)
        .history.filter((e) => e.action === 'Delivered to clinic')
        .map((e) => e.deliveryDate),
    ).toEqual([yesterday, today]);
  });

  it('reopens a mistaken fitting or cancellation without changing other treatment sessions', async () => {
    const id = 'LO-0100';
    const plan = () => clinic.plans().find((p) => p.id === specs.planId)!;
    const startingSessions = plan().sessions;
    const originalMoney = labTotals([order(id)]);
    await labs.changeStatus(id, 'In Progress', 'Ready for delivery', '', '');
    await labs.changeStatus(id, 'Ready for delivery', 'Delivered to clinic', '', clinic.today());
    const receipt = labStatusVersion(order(id));
    for (const action of ['Fitted / completed', 'Cancelled'] as const) {
      await labs.changeStatus(id, 'Delivered to clinic', action, 'Incorrect step', '');
      const closed = order(id);
      for (const profile of ['dina', 'rana', 'lina']) {
        clinic.switchProfile(profile);
        await expect(labs.correctStatus(closed, receipt)).rejects.toThrow();
      }
      clinic.switchProfile('omar');
      await labs.correctStatus(closed, receipt);
      expect(order(id)).toMatchObject({
        status: 'Delivered to clinic',
        deliveredDate: clinic.today(),
      });
      expect(plan().sessions).toEqual(startingSessions);
      expect(labTotals([order(id)])).toEqual(originalMoney);
      expect(labStatusPath(order(id)).some((e) => e.action === action)).toBe(false);
    }
    await labs.changeStatus(id, 'Delivered to clinic', 'Fitted / completed', 'Final fitting', '');
    expect(plan().sessions.filter((s) => s.labOrderId === id)).toHaveLength(1);
    expect(plan().sessions[0].note).toBe('Final fitting');
  });

  it('rejects a correction atomically when the fitting is referenced by another record', async () => {
    const id = 'LO-0100';
    await labs.changeStatus(id, 'In Progress', 'Ready for delivery', '', '');
    await labs.changeStatus(id, 'Ready for delivery', 'Delivered to clinic', '', clinic.today());
    const receipt = labStatusVersion(order(id));
    await labs.changeStatus(id, 'Delivered to clinic', 'Fitted / completed', 'Linked fitting', '');
    const fittingId = labStatusVersion(order(id));
    await clinic.mutate((data) => ({
      ...data,
      plans: data.plans.map((p) =>
        p.id === specs.planId
          ? {
              ...p,
              procedures: p.procedures.map((row, i) =>
                i === 0 ? { ...row, completedSessionId: fittingId } : row,
              ),
            }
          : p,
      ),
    }));
    const before = clinic.data();
    await expect(labs.correctStatus(order(id), receipt)).rejects.toThrow('linked fitting');
    expect(clinic.data()).toBe(before);
  });

  it('allows reception to correct logistics but stops at clinical decisions', async () => {
    const id = await labs.saveOrder(specs, 0, []);
    expect(labCorrectionTargets(order(id), clinic.role())).toEqual([]);
    const draft = order(id).history[0].id;
    clinic.switchProfile('dina');
    await labs.changeStatus(id, 'Draft', 'Sent to laboratory', '', '');
    await labs.correctStatus(order(id), draft);
    expect(order(id).status).toBe('Draft');
    await labs.changeStatus(id, 'Draft', 'Sent to laboratory', '', '');
    await labs.changeStatus(id, 'Sent to laboratory', 'Accepted', '', '');
    clinic.switchProfile('omar');
    await labs.changeStatus(id, 'Accepted', 'Revision required', 'New scan', '');
    clinic.switchProfile('dina');
    expect(labCorrectionTargets(order(id), clinic.role())).toEqual([]);
    await labs.changeStatus(id, 'Revision required', 'In Progress', '', '');
    await labs.changeStatus(id, 'In Progress', 'Ready for delivery', '', '');
    await expect(labs.correctStatus(order(id), draft)).rejects.toThrow();
    await labs.correctStatus(order(id), labCorrectionTargets(order(id), clinic.role())[0].id);
    expect(order(id).status).toBe('In Progress');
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
    const { firstName, middleName, lastName, ...old } = clinic.data().patients[0];
    const patient = { ...old, name: 'Existing patient' };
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
