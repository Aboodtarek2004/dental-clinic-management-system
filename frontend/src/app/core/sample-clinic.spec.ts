import { procedureRef } from './procedures';
import { signal } from '@angular/core';
import { DemoWorkspace } from './demo-workspace';
import { createSampleClinic, sampleClinic } from './sample-clinic';
import { populateExampleFiles } from './sample-files';
import { AppointmentStatus, claimStatuses, type ClinicData } from './models';
import { shiftDay } from './date';
import { scheduleError } from './scheduling';
import { sessionProgress } from './plan-sessions';
import { labStatuses, labStatusPath, nextLabStatuses, labPaid } from './laboratory';
import { validateAllergies } from './allergies';
import { validateInvoiceDraft, balances } from './finance';
import { claimShare, receivedFor } from './insurance-shares';
import { doctorAccount, expenseAccount, purchaseAccount } from './accounts';

describe('The populated demo clinic', () => {
  const today = '2026-12-28';
  const data = createSampleClinic(today);

  it('can be edited, reopened and used alongside a saved original workspace', async () => {
    localStorage.clear();
    const key = 'dental-clinic-os.v2';
    const original = JSON.stringify({ version: 6, anchor: today, changes: { notes: [] } });
    localStorage.setItem(key, original);
    let records!: ClinicData;
    const notice = signal('');
    const start = () => new DemoWorkspace(notice, (d) => (records = d), sampleClinic);
    const instance = start();
    try {
      await instance.mutate((current) => ({ ...current, notes: current.notes.slice(1) }));
      window.dispatchEvent(new StorageEvent('storage', { key }));
      expect(records.notes).toHaveLength(data.notes.length - 1);
    } finally {
      instance.destroy();
    }
    const reopened = start();
    try {
      expect(records.notes).toHaveLength(data.notes.length - 1);
      expect(localStorage.getItem(key)).toBe(original);
      expect(notice()).toBe('');
    } finally {
      reopened.destroy();
      localStorage.clear();
    }
  });

  it('uses valid visits, completed session links and non-overlapping rooms', () => {
    expect(data.appointments.length).toBeGreaterThan(900);
    expect(new Set(data.appointments.map((v) => v.id)).size).toBe(data.appointments.length);
    expect(data.appointments.some((v) => v.date === shiftDay(today, 14))).toBe(true);
    for (const v of data.appointments) {
      const doctor = data.staff.find((d) => d.id === v.dentistId);
      expect(scheduleError(v, data.appointments, doctor), v.id).toBe('');
      expect(data.patients.find((p) => p.id === v.patientId)!.registered <= v.date).toBe(true);
      if (v.status === AppointmentStatus.Completed)
        expect(v.actualStart! < v.actualEnd!).toBe(true);
      if (v.planId)
        expect(data.plans.find((p) => p.id === v.planId)).toMatchObject({
          patientId: v.patientId,
          dentistId: v.dentistId,
        });
    }
    for (const p of data.plans) {
      for (const session of p.sessions.filter((s) => s.appointmentId)) {
        expect(data.appointments.find((v) => v.id === session.appointmentId)).toMatchObject({
          status: AppointmentStatus.Completed,
          planId: p.id,
        });
      }
      for (const proc of p.procedures.filter((r) => r.status === 'Completed'))
        expect(p.sessions.some((s) => s.id === proc.completedSessionId)).toBe(true);
    }
    const plan = data.plans.find((p) => p.id === 'PL-0106')!;
    expect(sessionProgress(plan, procedureRef(plan.id, 0), data.appointments, today)).toMatchObject(
      { expected: 2, completed: 3, additional: 1 },
    );
  });

  it('matches patient files to their own history and gives every lab stage a valid trail', () => {
    const records = new Map<
      string,
      { id: string; file: File; patientId?: string; historyId?: number }
    >();
    populateExampleFiles(
      { add: (r: { id: string; file: File }) => records.set(r.id, r) } as unknown as IDBObjectStore,
      today,
    );
    for (const f of records.values()) {
      expect(f.file.size).toBeGreaterThan(0);
      if (f.historyId)
        expect(data.medicalHistory.find((h) => h.historyId === f.historyId)?.patientId).toBe(
          f.patientId,
        );
    }
    for (const p of data.patients) validateAllergies(p.allergies);
    expect(new Set(data.labOrders.map((o) => o.status))).toEqual(new Set(labStatuses));
    for (const o of data.labOrders) {
      expect(data.plans.find((p) => p.id === o.planId)?.patientId).toBe(o.patientId);
      expect(labPaid(o)).toBeLessThanOrEqual(o.cost);
      const history = labStatusPath(o);
      expect(history.at(-1)?.action).toBe(o.status);
      for (let j = 1; j < history.length; j++)
        expect(nextLabStatuses(history[j - 1].action, 'Clinic administrator')).toContain(
          history[j].action,
        );
      expect(records.has(o.attachments[0].id)).toBe(true);
    }
  });

  it('balances the two insurers, claims, payouts and stock receipts', () => {
    const first = data.invoices.find((i) => i.id === 'INV-0248')!;
    expect(first.coverage?.map((s) => s.percent)).toEqual([20, 30]);
    expect(balances(first)).toMatchObject({
      total: 100000,
      patientShare: 50000,
      insurerBalance: 50000,
    });
    for (const bill of data.invoices) {
      validateInvoiceDraft(data, bill, bill);
      expect(balances(bill).patientBalance).toBeGreaterThanOrEqual(0);
      expect(balances(bill).insurerBalance).toBeGreaterThanOrEqual(0);
    }
    expect(new Set(data.claims.map((c) => c.status))).toEqual(new Set(claimStatuses));
    for (const claim of data.claims) {
      const invoice = data.invoices.find((i) => i.id === claim.invoiceId)!;
      expect(claimShare(invoice, claim)).toBe(claim.requested);
      expect(receivedFor(invoice, claim)).toBe(claim.status === 'Paid' ? claim.approved : 0);
    }
    for (const r of data.rates) expect(doctorAccount(data, r.doctorId).balance).toBeGreaterThan(0);
    expect(new Set(data.expenses.map((e) => expenseAccount(data, e).status))).toEqual(
      new Set(['Paid', 'Partially paid', 'Unpaid']),
    );
    expect(new Set(data.purchases.map((p) => purchaseAccount(data, p).receiptStatus))).toEqual(
      new Set(['Not received', 'Partially received', 'Received']),
    );
    for (const item of data.inventory)
      expect(item.movements.reduce((sum, m) => sum + m.delta, 0)).toBe(item.onHand);
  });
});
