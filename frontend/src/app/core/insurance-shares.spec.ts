import { TestBed } from '@angular/core/testing';
import { ClinicStore } from './clinic-store';
import { balances, paymentLimit } from './finance';
import type { Claim, Invoice } from './models';
import { receivedFor, splitInsurance, shareInputs } from './insurance-shares';
import { RecordCorrections } from './record-corrections';
import { clinicActivityReport } from './clinic-reports';
import { LanguageService } from './i18n/language';
import { shiftDay } from './date';

describe('Multiple policies on one invoice', () => {
  let store: ClinicStore, fixes: RecordCorrections;
  const a = 'POL-6402',
    b = 'POL-6407';
  const split = (x = 20, y = 30, total = 100000) =>
    splitInsurance(
      [
        { policyId: a, mode: 'percent', value: x },
        { policyId: b, mode: 'percent', value: y },
      ],
      total,
    );
  const draft = (): Invoice => ({
    id: '',
    patientId: 'P-1042',
    date: store.today(),
    items: [{ label: 'Cleaning', fee: 120000, tooth: null }],
    planId: null,
    discount: 20000,
    payments: [],
    ...split().allocation,
    doctorCommission: { doctorId: 'lina', percent: 10, standaloneCompleted: false },
  });
  const claim = (invoiceId: string, policyId: string, requested: number): Claim => {
    const policy = store.data().policies.find((p) => p.id === policyId)!;
    return {
      id: '',
      invoiceId,
      policyId,
      provider: store.data().providers.find((p) => p.id === policy.providerId)!.name,
      member: policy.member,
      requested,
      approved: requested,
      status: 'Approved',
    };
  };
  const invoice = (id: string) => store.invoices().find((i) => i.id === id)!;
  const pay = (invoiceId: string, amount: number, claimId?: string, key?: string) =>
    store.recordPayment(
      invoiceId,
      {
        payer: 'Insurer',
        method: 'Bank transfer',
        amount,
        claimId,
        date: store.today(),
      },
      key,
    );
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(ClinicStore);
    fixes = TestBed.inject(RecordCorrections);
  });
  it('calculates both percentages on the discounted total, including a full share with odd fils', () => {
    expect(split().rows.map((r) => r.amount)).toEqual([20000, 30000]);
    expect(split().patientShare).toBe(50000);
    expect(split(50, 50, 100001).rows.map((r) => r.amount)).toEqual([50001, 50000]);
    expect(split(50, 50, 100001).patientShare).toBe(0);
    expect(split(90, 10.01).error).toContain('100%');
    expect(split(33.334, 10).error).toBeTruthy();
    expect(
      splitInsurance(
        [
          { policyId: a, mode: 'amount', value: 20 },
          { policyId: b, mode: 'percent', value: 30 },
        ],
        120000,
      ).patientShare,
    ).toBe(64000);
  });
  it('separates manual memberships, even after reloading, and prevents moving a receipt to another insurer', async () => {
    const manual = (provider: string, member: string, value: number) => ({
      provider,
      member,
      value,
      mode: 'percent' as const,
      policyId: '',
    });
    const first = manual('Company A', 'A-01', 20);
    const second = manual('Company B', 'B-02', 30);
    expect(splitInsurance([first, manual(' company a ', 'a-01', 30)], 100000).error).toContain(
      'different',
    );
    expect(splitInsurance([first, manual('Company B', ' ', 30)], 100000).error).toContain(
      'membership ID',
    );
    expect(splitInsurance([first, { ...second, value: 81 }], 100000).error).toContain('100%');
    const result = splitInsurance([first, second], 100000);
    expect(result.error).toBe('');
    const id = await store.issueInvoice({ ...draft(), ...result.allocation });
    expect(balances(invoice(id)).patientShare).toBe(50000);
    const c: Claim = {
      invoiceId: id,
      id: '',
      provider: first.provider,
      member: first.member,
      requested: 20000,
      approved: 20000,
      status: 'Approved',
    };
    const other = { ...c, provider: second.provider, member: second.member };
    await store.saveClaim(c);
    const initial = store.data().claims[0];
    await pay(id, 20000, initial.id);
    await expect(store.saveClaim({ ...other, id: initial.id })).rejects.toThrow('policy');
    await expect(store.saveClaim({ ...c, provider: ' company a ' })).rejects.toThrow('already');
    await expect(store.saveClaim({ ...other, requested: 30001 })).rejects.toThrow('requested');
    await store.saveClaim({ ...other, requested: 30000, approved: 30000 });
    const next = store.data().claims[0];
    await pay(id, 10000, next.id);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    store = TestBed.inject(ClinicStore);
    expect(receivedFor(invoice(id), initial)).toBe(20000);
    expect(receivedFor(invoice(id), next)).toBe(10000);
    expect(paymentLimit(invoice(id), 'Insurer', next)).toBe(20000);
    expect(shareInputs(invoice(id), store.data().claims).map((r) => r.claimId)).toEqual([
      initial.id,
      next.id,
    ]);
  });
  it('allows a manual company with a registered policy, but not the same membership twice', async () => {
    const policy = claim('', a, 20000);
    const existing = { policyId: a, mode: 'percent' as const, value: 20 };
    const manual = {
      policyId: '',
      provider: policy.provider,
      member: policy.member,
      mode: 'percent' as const,
      value: 30,
    };
    const duplicate = splitInsurance([existing, manual], 100000);
    await expect(store.issueInvoice({ ...draft(), ...duplicate.allocation })).rejects.toThrow(
      'different',
    );
    const mixed = splitInsurance(
      [existing, { ...manual, provider: 'Other Insurance', member: 'AC-100' }],
      100000,
    );
    const id = await store.issueInvoice({ ...draft(), ...mixed.allocation });
    await store.saveClaim({ ...policy, invoiceId: id });
    const inputs = shareInputs(invoice(id), store.data().claims);
    expect(inputs[0].policyId).toEqual(a);
    expect(inputs[1]).toMatchObject({
      policyId: '',
      provider: 'Other Insurance',
      member: 'AC-100',
    });
    expect(inputs[1].claimId).toBeUndefined();
  });
  it('keeps each claim, partial payment and receipt independent through reload and report export', async () => {
    const id = await store.issueInvoice(draft());
    expect(balances(invoice(id))).toMatchObject({
      total: 100000,
      patientShare: 50000,
      insurerBalance: 50000,
    });
    await store.saveClaim(claim(id, a, 20000));
    await store.saveClaim(claim(id, b, 30000));
    const find = (policy: string) =>
      store.data().claims.find((c) => c.invoiceId === id && c.policyId === policy)!;
    await expect(pay(id, 1000)).rejects.toThrow('claim');
    await expect(pay(id, 1000, 'CL-0320')).rejects.toThrow('claim');
    await expect(pay(id, 20001, find(a).id)).rejects.toThrow('balance');
    await pay(id, 10000, find(b).id, 'retry');
    await pay(id, 10000, find(b).id, 'retry');
    expect(paymentLimit(invoice(id), 'Insurer', find(a))).toBe(20000);
    await pay(id, 20000, find(a).id);
    expect(find(a).status).toBe('Paid');
    expect(find(b).status).toBe('Approved');
    expect(receivedFor(invoice(id), find(b))).toBe(10000);
    expect(paymentLimit(invoice(id), 'Insurer', find(b))).toBe(20000);
    await expect(
      store.saveClaim({ ...find(b), approved: 9000, status: 'Partially Approved' }),
    ).rejects.toThrow('receipts');
    await expect(
      store.recordPayment(id, {
        payer: 'Patient',
        method: 'Card',
        amount: 50001,
        date: store.today(),
      }),
    ).rejects.toThrow('balance');
    await store.recordPayment(id, {
      payer: 'Patient',
      method: 'Card',
      amount: 50000,
      date: store.today(),
    });
    await pay(id, 20000, find(b).id);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    store = TestBed.inject(ClinicStore);
    expect(invoice(id).payments.length).toBe(4);
    expect(find(b).status).toBe('Paid');
    expect(balances(invoice(id))).toMatchObject({
      status: 'Paid',
      open: 0,
      insurerPaid: 50000,
      patientPaid: 50000,
    });
    const report = clinicActivityReport(
      store.data(),
      { start: store.today(), end: store.today() },
      TestBed.inject(LanguageService),
      (id) => id,
    );
    const rows = report.sections
      .find((r) => r.title === 'Insurance by invoice date')!
      .rows.filter((row) => row[1] === id);
    expect(rows.map((r) => r.at(-1)).sort()).toEqual([20, 30]);
  });
  it('rejects duplicate, expired or unrelated policies, invalid totals and over-allocated claims', async () => {
    const d = draft();
    const [first, second] = d.coverage!;
    await expect(
      store.issueInvoice({ ...d, coverage: [first, { ...second, policyId: a }] }),
    ).rejects.toThrow('different');
    await expect(
      store.issueInvoice({ ...d, coverage: [first, { ...second, policyId: 'POL-6403' }] }),
    ).rejects.toThrow('valid policy');
    await expect(store.issueInvoice({ ...d, date: shiftDay(store.today(), 175) })).rejects.toThrow(
      'valid policy',
    );
    await expect(store.issueInvoice({ ...d, insurerShare: 30000 })).rejects.toThrow('share');
    await expect(store.issueInvoice({ ...d, ...split(81, 20).allocation })).rejects.toThrow('100%');
    const id = await store.issueInvoice(d);
    await expect(store.saveClaim(claim(id, a, 20001))).rejects.toThrow('requested');
    await store.saveClaim(claim(id, a, 20000));
    await expect(store.saveClaim(claim(id, a, 10000))).rejects.toThrow('already');
    await expect(fixes.insurance(invoice(id), split(10, 40).allocation)).rejects.toThrow('claim');
    await expect(fixes.insurance(invoice(id), 30000, b)).rejects.toThrow('policy');
    expect(shareInputs(invoice(id), store.data().claims).map((x) => x.value)).toEqual([20, 30]);
  });
  it('adds another provider to an older invoice, retaining past insurer receipts with the original claim', async () => {
    const initial = invoice('INV-0248');
    const oldClaim = store.data().claims.find((c) => c.invoiceId === initial.id)!;
    await store.mutate((data) => ({
      ...data,
      invoices: data.invoices.map((i) =>
        i.id === initial.id
          ? {
              ...i,
              payments: [
                ...i.payments,
                {
                  id: 'early',
                  date: store.today(),
                  payer: 'Insurer' as const,
                  amount: 10000,
                  method: 'Card',
                },
              ],
            }
          : i,
      ),
    }));
    await fixes.insurance(invoice(initial.id), split(40, 30).allocation);
    await store.saveClaim(claim(initial.id, b, 30000));
    const current = invoice(initial.id);
    expect(current.payments.find((p) => p.id === 'early')?.claimId).toBe(oldClaim.id);
    expect(receivedFor(current, oldClaim)).toBe(10000);
    expect(paymentLimit(current, 'Insurer', store.data().claims[0])).toBe(30000);
    expect(balances(current).patientBalance).toBe(0);
    await expect(fixes.insurance(current, split(40, 31).allocation)).rejects.toThrow(
      'patient payments',
    );
  });
});
