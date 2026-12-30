import { procedureRef } from './procedures';
import { PlanStatus, Invoice } from './models';
import { TestBed } from '@angular/core/testing';
import { ClinicStore } from './clinic-store';
import { RecordCorrections } from './record-corrections';
import { balances } from './finance';
import { fixedCommission, invoiceCommissionPreview } from './invoice-commission';
import { LaboratoryStore } from './laboratory-store';
import { postProcedures, quoteProcedure } from './doctor-accounting';

describe('correction of clinic records', () => {
  let store: ClinicStore, corrections: RecordCorrections;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(ClinicStore);
    corrections = TestBed.inject(RecordCorrections);
  });
  const terms = { doctorId: 'lina', percent: 25, standaloneCompleted: false };
  const draft = (): Invoice => ({
    id: '',
    patientId: 'P-1042',
    planId: null,
    date: store.today(),
    items: [{ label: 'Cleaning', fee: 75000, tooth: null }],
    discount: 0,
    insurerShare: 0,
    payments: [],
    doctorCommission: terms,
  });
  const invoice = (id: string) => store.data().invoices.find((i) => i.id === id)!;

  it('corrects the same invoice and adds insurance after a receipt without changing collections', async () => {
    const id = await store.issueInvoice(draft());
    const before = invoice(id);
    const revised = { ...before, doctorCommission: undefined, discount: 5000 };
    await corrections.editInvoice(
      before,
      revised,
      terms,
      invoiceCommissionPreview(store.data(), revised, terms).snapshot,
    );
    expect(balances(invoice(id)).total).toBe(70000);
    await store.recordPayment(id, {
      amount: 10000,
      date: store.today(),
      method: 'Cash',
      payer: 'Patient',
    });
    const paid = invoice(id);
    const rebilled = { ...paid, doctorCommission: undefined, discount: 6000 };
    await corrections.editInvoice(
      paid,
      rebilled,
      terms,
      invoiceCommissionPreview(store.data(), rebilled, terms).snapshot,
    );
    expect(invoice(id).payments).toEqual(paid.payments);
    await expect(
      corrections.editInvoice(invoice(id), { ...rebilled, patientId: 'P-1043' }, terms, ''),
    ).rejects.toThrow('patient and plan');
    await expect(corrections.insurance(before, 10000)).rejects.toThrow('changed');
    await corrections.insurance(invoice(id), 59000);
    expect(balances(invoice(id))).toMatchObject({
      patientPaid: 10000,
      patientBalance: 0,
      insurerBalance: 59000,
      open: 59000,
    });
    await expect(corrections.insurance(invoice(id), 61000)).rejects.toThrow();
    await store.saveClaim({
      id: '',
      invoiceId: id,
      provider: 'Test',
      member: '123',
      requested: 50000,
      approved: 0,
      status: 'Draft',
    });
    await expect(corrections.insurance(invoice(id), 49000)).rejects.toThrow();
    await expect(corrections.remove('invoices', invoice(id))).rejects.toThrow('payments');
  });
  it('restores an accidental deletion, reserves its identifier and rejects stale edits', async () => {
    const id = await store.issueInvoice(draft());
    const original = invoice(id);
    await corrections.remove('invoices', original);
    expect(invoice(id)).toBeUndefined();
    expect(await store.issueInvoice(draft())).not.toBe(id);
    await expect(corrections.insurance(original, 1000)).rejects.toThrow();
    await corrections.restore('invoices', id);
    expect(invoice(id)).toEqual(original);
    const seed = store.data().patients[0];
    const patientId = await store.savePatient({ ...seed, id: '', middleName: 'Duplicate' });
    await corrections.remove('patients', store.patient(patientId)!);
    expect(store.patient(patientId)).toBeUndefined();
    await expect(store.savePatient({ ...seed, id: patientId })).rejects.toThrow();
    await corrections.restore('patients', patientId);
    expect(store.patient(patientId)?.name).toBe('Maya Duplicate Haddad');
    await expect(corrections.remove('patients', store.patient('P-1042')!)).rejects.toThrow(
      'linked',
    );
  });
  it('removes draft lab cost from current totals, restores the order, and protects work already sent', async () => {
    const labs = TestBed.inject(LaboratoryStore);
    const sample = store.data().labOrders[0];
    const id = await labs.saveOrder({ ...sample, dueDate: store.today() }, 45000, []);
    const order = () => store.data().labOrders.find((o) => o.id === id)!;
    await corrections.remove('labOrders', order());
    expect(order()).toBeUndefined();
    await corrections.restore('labOrders', id);
    expect(order().cost).toBe(45000);
    const other = store
      .data()
      .plans.find((p) => p.id !== sample.planId && p.status !== PlanStatus.Cancelled)!;
    await labs.saveOrder(
      { ...order(), patientId: other.patientId, planId: other.id },
      0,
      [],
      order(),
    );
    expect(order().planId).toBe(other.id);
    await labs.changeStatus(id, 'Draft', 'Sent to laboratory', '', '');
    await expect(
      labs.saveOrder(
        { ...order(), patientId: sample.patientId, planId: sample.planId },
        0,
        [],
        order(),
      ),
    ).rejects.toThrow();
    await expect(corrections.remove('labOrders', order())).rejects.toThrow('draft');
  });
  it('posts a fixed amount exactly across two separately completed procedures', async () => {
    const p = store.data().plans.find((p) => p.id === 'PL-0103')!;
    const bill = {
      ...draft(),
      patientId: p.patientId,
      planId: p.id,
      items: p.procedures.map((r, i) => ({ ...r, id: r.id ?? procedureRef(p.id, i) })),
    };
    const rate = { ...terms, doctorId: p.dentistId };
    const allocation = fixedCommission(
      invoiceCommissionPreview(store.data(), bill, rate).rows,
      33333,
    )!;
    const id = await store.issueInvoice({ ...bill, doctorCommission: { ...rate, ...allocation } });
    for (let index = 0; index < p.procedures.length; index++) {
      await store.mutate((s) => {
        const plan = s.plans.find((row) => row.id === p.id)!;
        const change = { index, status: 'Completed' as const, value: plan.procedures[index].fee };
        const quote = quoteProcedure(s, plan, change);
        return postProcedures(
          s,
          plan.id,
          [change],
          store.today(),
          '',
          JSON.stringify([plan.status, plan.procedures, [quote]]),
        );
      });
    }
    expect(
      store
        .data()
        .earnings.filter((e) => e.invoiceId === id)
        .reduce((n, e) => n + e.amount, 0),
    ).toBe(33333);
    await expect(corrections.remove('invoices', invoice(id))).rejects.toThrow('earnings');
  });
});
