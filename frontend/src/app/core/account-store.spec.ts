import { TestBed } from '@angular/core/testing';
import { ClinicStore } from './clinic-store';
import { AccountStore, setRate } from './account-store';
import {
  CashPayment,
  doctorAccount,
  expenseAccount,
  financialSummary,
  purchaseAccount,
  stockValue,
  supplierAccount,
} from './accounts';
import { ProcedureChange, postProcedures, quoteProcedure } from './doctor-accounting';
import { shiftDay } from './date';
import { invoiceCommissionPreview } from './invoice-commission';
import { procedureRef } from './accounts';
import { Invoice, InvoiceCommission } from './models';
import { applyMovement } from './inventory-accounting';
import { accountReport } from './account-reports';

describe('inventory and finance postings', () => {
  let store: ClinicStore, accounts: AccountStore, day: string;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(ClinicStore);
    accounts = TestBed.inject(AccountStore);
    day = store.today();
  });
  const pay = (id: string, amount: number): CashPayment => ({
    id,
    amount,
    date: day,
    method: 'Cash',
    reference: 'voucher',
    notes: '',
  });
  function post(planId: string, changes: ProcedureChange[], reason = '') {
    return store.mutate((s) => {
      const plan = s.plans.find((p) => p.id === planId)!;
      const preview = changes.map((c) => quoteProcedure(s, plan, c));
      return postProcedures(
        s,
        planId,
        changes,
        day,
        reason,
        JSON.stringify([plan.status, plan.procedures, preview]),
      );
    });
  }
  it('separates a purchase, partial receipts, consumption and payments in integer fils', async () => {
    const initial = financialSummary(store.data()),
      item = store.data().inventory[0];
    const invoice = {
      id: 'PO-test',
      number: 'ADS-2002',
      date: day,
      supplierId: 'SUP-0001',
      lines: [
        { materialId: item.id, quantity: 3, unitCost: 18500 },
        { materialId: store.data().inventory[1].id, quantity: 2, unitCost: 1000 },
      ],
    };
    await accounts.purchase(invoice);
    expect(store.data().inventory[0]).toEqual(item);
    expect(financialSummary(store.data()).outflows).toBe(initial.outflows);
    const line = {
      materialId: item.id,
      quantity: 2,
      batch: 'A-15',
      expiry: shiftDay(day, 50),
      previous: 0,
    };
    await accounts.receive('R1', invoice.id, day, [line]);
    await accounts.receive('R1', invoice.id, day, [line]);
    await expect(accounts.receive('R2', invoice.id, day, [line])).rejects.toThrow();
    await expect(
      accounts.receive('R2', invoice.id, day, [{ ...line, previous: 2 }]),
    ).rejects.toThrow();
    let onHand = store.data().inventory[0];
    expect(onHand.onHand).toBe(item.onHand + 2);
    expect(stockValue(onHand)).toBe(stockValue(item) + 37000);
    expect(purchaseAccount(store.data(), invoice).receiptStatus).toBe('Partially received');
    await accounts.receive('R3', invoice.id, day, [
      { ...line, previous: 2, quantity: 1 },
      { ...line, materialId: invoice.lines[1].materialId },
    ]);
    expect(purchaseAccount(store.data(), invoice).receiptStatus).toBe('Received');
    expect(financialSummary(store.data()).result).toBe(initial.result);
    const stock = store.data().inventory;
    await accounts.pay(
      { kind: 'supplier', supplierId: invoice.supplierId, purchaseId: invoice.id },
      pay('SP-test', 10000),
    );
    expect(store.data().inventory).toEqual(stock);
    expect(purchaseAccount(store.data(), invoice)).toMatchObject({
      paid: 10000,
      balance: 47500,
      status: 'Partially paid',
    });
    onHand = store.data().inventory[0];
    expect(() =>
      applyMovement(onHand, {
        id: 'out',
        date: day,
        delta: -onHand.onHand - 1,
        note: 'Clinic use',
      }),
    ).toThrow();
    const consumed = applyMovement(onHand, { id: 'out', date: day, delta: -2, note: 'Clinic use' });
    const recorded = consumed.movements[0].cost!;
    expect(stockValue(consumed) + recorded).toBe(stockValue(onHand));
    const later = applyMovement(
      consumed,
      { id: 'in', date: day, delta: 1, note: 'Donation' },
      90000,
    );
    const report = accountReport(
      'consumption',
      { ...store.data(), inventory: [later] },
      day,
      day,
      (s) => s,
      (s) => s,
    );
    expect(report.rows[0][2]).toBe(recorded / 1000);
  });
  it('records an unpaid utility bill and only posts actual payments to cash', async () => {
    const before = financialSummary(store.data());
    const expense = {
      id: 'electric',
      description: 'November bill',
      category: 'Electricity' as const,
      amount: 150000,
      date: day,
      due: day,
    };
    await accounts.expense(expense);
    expect(financialSummary(store.data()).outflows).toBe(before.outflows);
    expect(financialSummary(store.data()).operating).toBe(before.operating + 150000);
    const target = { kind: 'expense' as const, expenseId: expense.id };
    await Promise.all([
      accounts.pay(target, pay('EP1', 100000)),
      accounts.pay(target, pay('EP1', 100000)),
    ]);
    expect(expenseAccount(store.data(), expense)).toMatchObject({
      balance: 50000,
      status: 'Partially paid',
    });
    for (const amount of [0, -1000, 51000])
      await expect(accounts.pay(target, pay('invalid', amount))).rejects.toThrow();
    await accounts.pay(target, pay('EP2', 50000));
    expect(expenseAccount(store.data(), expense).status).toBe('Paid');
    expect(financialSummary(store.data()).outflows).toBe(before.outflows + 150000);
    expect(financialSummary(store.data()).result).toBe(before.result - 150000);
  });
  it('posts earnings on completed treatment, freezes rates and appends adjustments after payment', async () => {
    const plan = 'PL-0103',
      doctor = 'omar';
    const c: ProcedureChange = { index: 0, status: 'Completed', value: 150000 };
    const original = financialSummary(store.data());
    const patientInvoices = store.data().invoices;
    const p = store.data().plans.find((p) => p.id === plan)!;
    await post(plan, [c]);
    await post(plan, [c]);
    expect(store.data().earnings.filter((e) => e.planId === plan)).toHaveLength(0);
    expect(store.data().invoices).toEqual(patientInvoices);
    const invoiceId = await store.issueInvoice({
      id: '',
      planId: plan,
      patientId: p.patientId,
      date: day,
      items: p.procedures.map((r, i) => ({ ...r, id: r.id ?? procedureRef(p.id, i) })),
      discount: 0,
      insurerShare: 0,
      payments: [],
      doctorCommission: { doctorId: doctor, percent: 30, standaloneCompleted: false },
    });
    const invoicedRevenue = p.procedures.reduce((n, r) => n + r.fee, 0);
    let rows = store.data().earnings.filter((e) => e.planId === plan);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ value: 150000, rate: 30, amount: 45000 });
    expect(store.data().invoices.find((i) => i.id === invoiceId)?.payments).toEqual([]);
    await store.mutate((s) => setRate(s, { doctorId: doctor, percent: 40, effectiveFrom: day }));
    await post(plan, [{ ...c, index: 1, value: 150000 }]);
    expect(doctorAccount(store.data(), doctor).balance).toBe(90000);
    await accounts.pay({ kind: 'doctor', doctorId: doctor }, pay('DP1', 60000));
    expect(doctorAccount(store.data(), doctor).balance).toBe(30000);
    expect(financialSummary(store.data()).result).toBe(original.result + invoicedRevenue - 90000);
    await expect(
      accounts.pay({ kind: 'doctor', doctorId: doctor }, pay('DP2', 31000)),
    ).rejects.toThrow();
    await expect(post(plan, [{ ...c, value: 100000 }])).rejects.toThrow('reason');
    await post(plan, [{ ...c, value: 100000 }], 'Correct finalized fee');
    rows = store.data().earnings.filter((e) => e.planId === plan);
    expect(rows[0]).toMatchObject({
      kind: 'Adjustment',
      rate: 30,
      value: 100000,
      valueChange: -50000,
      amount: -15000,
    });
    expect(rows.at(-1)?.amount).toBe(45000);
    await post(plan, [{ ...c, status: 'Cancelled', value: 100000 }], 'Procedure cancelled');
    expect(doctorAccount(store.data(), doctor)).toMatchObject({
      total: 45000,
      paid: 60000,
      balance: -15000,
    });
    expect(financialSummary(store.data()).outflows).toBe(original.outflows + 60000);
    expect(financialSummary(store.data()).doctors).toBe(original.doctors);
  });
  it('keeps independent rates for two standalone invoices, including zero, and posts only confirmed services', async () => {
    const make = (rate: number, done: boolean, requestId: string): Invoice => ({
      id: '',
      requestId,
      planId: null,
      patientId: 'P-1042',
      date: day,
      items: [{ label: 'Cleaning', fee: 150000, tooth: null }],
      discount: 10000,
      insurerShare: 50000,
      payments: [],
      doctorCommission: { doctorId: 'lina', percent: rate, standaloneCompleted: done },
    });
    const first = make(20, true, 'one');
    const id = await store.issueInvoice(first);
    expect(await store.issueInvoice(first)).toBe(id);
    const second = await store.issueInvoice(make(35, false, 'two'));
    expect(store.data().earnings.filter((e) => e.invoiceId === id)).toMatchObject([
      { rate: 20, amount: 28000 },
    ]);
    expect(store.data().earnings.filter((e) => e.invoiceId === second)).toHaveLength(0);
    const change = async (id: string, terms: InvoiceCommission, reason = '') => {
      const i = store.data().invoices.find((i) => i.id === id)!;
      await store.updateInvoiceCommission(
        id,
        terms,
        reason,
        invoiceCommissionPreview(store.data(), i, terms).snapshot,
      );
    };
    const terms = { doctorId: 'lina', percent: 35, standaloneCompleted: true };
    await change(second, terms);
    await change(second, terms);
    await store.recordPayment(second, {
      amount: 20000,
      date: day,
      method: 'Cash',
      payer: 'Patient',
    });
    expect(store.data().earnings.filter((e) => e.invoiceId === second)).toMatchObject([
      { rate: 35, amount: 49000 },
    ]);
    await expect(change(id, { ...terms, percent: 0 })).rejects.toThrow('reason');
    await change(id, { ...terms, percent: 0 }, 'Agreed fee waiver');
    expect(store.data().earnings.filter((e) => e.invoiceId === id)).toMatchObject([
      { rate: 0, amount: -28000, kind: 'Adjustment' },
      { rate: 20, amount: 28000 },
    ]);
    expect(store.data().invoices.find((i) => i.id === second)?.doctorCommission?.percent).toBe(35);
    for (const rate of [-1, 100.01, 1.234, NaN])
      await expect(store.issueInvoice(make(rate, true, 'invalid'))).rejects.toThrow();
    TestBed.resetTestingModule();
    expect(
      TestBed.inject(ClinicStore)
        .data()
        .invoices.find((i) => i.id === id)?.doctorCommission?.percent,
    ).toBe(0);
  });
  it('reconciles old plan earnings when an invoice rate is set and rejects a stale edit', async () => {
    const invoice = store.data().invoices.find((i) => i.planId === 'PL-0102')!;
    const terms = { doctorId: 'lina', percent: 25, standaloneCompleted: false };
    const preview = invoiceCommissionPreview(store.data(), invoice, terms);
    expect(preview.delta).toBe(-15000);
    await store.updateInvoiceCommission(invoice.id, terms, 'Agreed invoice rate', preview.snapshot);
    const posted = store.data().earnings.filter((e) => e.invoiceId === invoice.id);
    expect(posted.map((e) => e.kind)).toEqual(['Adjustment', 'Adjustment']);
    await expect(
      store.updateInvoiceCommission(invoice.id, terms, 'Retry', preview.snapshot),
    ).rejects.toThrow('preview');
    const current = store.data().invoices.find((i) => i.id === invoice.id)!;
    await store.updateInvoiceCommission(
      invoice.id,
      terms,
      '',
      invoiceCommissionPreview(store.data(), current, terms).snapshot,
    );
    expect(store.data().earnings.filter((e) => e.invoiceId === invoice.id)).toHaveLength(2);
  });
  it('allows repeat saves of a legacy completed plan and requires review for changes', async () => {
    const plan = store.data().plans.find((p) => p.status === 'Completed')!;
    const count = store.data().earnings.length;
    await store.savePlan(plan);
    await store.savePlan(plan);
    expect(store.data().earnings).toHaveLength(count);
    await expect(
      store.savePlan({
        ...plan,
        procedures: plan.procedures.map((p) => ({ ...p, fee: p.fee + 1000 })),
      }),
    ).rejects.toThrow('Review');
  });
  it('keeps financial history on reload and avoids importing demo transactions into older workspaces', async () => {
    expect(supplierAccount(store.data(), 'SUP-0001')).toMatchObject({
      total: 180000,
      paid: 100000,
      balance: 80000,
    });
    const target = { kind: 'supplier' as const, supplierId: 'SUP-0001', purchaseId: 'PO-0001' };
    await expect(accounts.pay(target, pay('extra', 81000))).rejects.toThrow();
    await accounts.pay(target, pay('close', 80000));
    TestBed.resetTestingModule();
    expect(supplierAccount(TestBed.inject(ClinicStore).data(), 'SUP-0001').balance).toBe(0);
    TestBed.resetTestingModule();
    localStorage.setItem(
      'dental-clinic-os.v1',
      JSON.stringify({ version: 2, anchor: day, changes: {} }),
    );
    const old = TestBed.inject(ClinicStore);
    expect(old.data().earnings).toEqual([]);
    expect(old.data().purchases).toEqual([]);
    expect(old.data().inventory.length).toBeGreaterThan(0);
    expect(old.data().labOrders.length).toBeGreaterThan(0);
  });
});
