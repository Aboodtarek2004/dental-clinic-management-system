import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { Dialog } from '../../ui/dialog';
import { expenseAccount, purchaseAccount } from '../../core/accounts';
import { LaboratoryStore } from '../../core/laboratory-store';
import { FinanceOverview } from './finance-overview';
import { Reports } from '../operations/reports';
import { Billing } from '../billing/billing';

describe('finance pages', () => {
  let harness: RouterTestingHarness, store: ClinicStore;
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content/>', imports: [] } });
    store = TestBed.inject(ClinicStore);
    harness = await RouterTestingHarness.create();
  });
  const page = () => harness.routeNativeElement!;
  async function click(label: string) {
    const button = [...page().querySelectorAll('button')].find(
      (b) => b.textContent.trim() === label,
    );
    expect(button, label).toBeTruthy();
    button!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
  }
  function set(name: string, value: string) {
    const field = page().querySelector<HTMLInputElement | HTMLSelectElement>(
      '[formControlName="' + name + '"]',
    )!;
    expect(field, name).toBeTruthy();
    field.value = value;
    field.dispatchEvent(
      new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
    );
    harness.detectChanges();
  }
  it('edits an issued invoice, converts commission both ways and opens a claim for late insurance', async () => {
    const id = await store.issueInvoice({
      id: '',
      date: store.today(),
      patientId: 'P-1042',
      planId: null,
      items: [{ label: 'Cleaning', tooth: null, fee: 300000 }],
      discount: 0,
      insurerShare: 0,
      payments: [],
      doctorCommission: { doctorId: 'lina', percent: 10, standaloneCompleted: false },
    });
    await harness.navigateByUrl('/billing/' + id);
    await click('Edit invoice');
    function enter(selector: string, value: string) {
      const input = page().querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      harness.detectChanges();
    }
    enter('[name="discount"]', '50');
    await click('Set doctor commission');
    const share = 'invoice-commission-dialog input[step=".001"]';
    enter(share, '33.333');
    expect(page().querySelector<HTMLInputElement>('[formControlName="percent"]')?.value).toBe(
      '13.33',
    );
    set('percent', '20');
    expect(page().querySelector<HTMLInputElement>(share)?.value).toBe('50');
    enter(share, '33.333');
    await click('Review');
    await click('Save changes');
    const invoice = () => store.data().invoices.find((i) => i.id === id)!;
    expect(invoice().discount).toBe(50000);
    expect(invoice().doctorCommission?.fixed?.amount).toBe(33333);
    await click('Add insurance');
    enter('input[name="insurance"]', '125');
    await click('Save changes');
    expect(invoice().insurerShare).toBe(125000);
    const claimLink = page().querySelector<HTMLAnchorElement>('a[href^="/insurance?invoice="]')!;
    await harness.navigateByUrl(claimLink.getAttribute('href')!);
    expect(page().querySelector<HTMLInputElement>('[formControlName="requested"]')?.value).toBe(
      '125',
    );
    await harness.navigateByUrl('/billing/' + id);
    await click('Delete invoice');
    await click('Delete record');
    expect(store.data().invoices.some((i) => i.id === id)).toBe(false);
    await click('Deleted records (1)');
    await click('Restore');
    expect(invoice().insurerShare).toBe(125000);
  });
  it('opens every new route and switches the overview to Arabic', async () => {
    const pages: Record<string, string> = {
      '/finance': 'Finance overview',
      '/finance/expenses': 'Expenses',
      '/finance/compensation': 'Doctor compensation',
      '/finance/doctor-payments': 'Doctor payments',
      '/finance/supplier-balances': 'Supplier balances',
      '/finance/reports': 'Financial reports',
      '/inventory/movements': 'Stock movements',
      '/inventory/purchases': 'Purchases',
      '/inventory/suppliers': 'Suppliers',
      '/inventory/payments': 'Supplier payments',
    };
    for (const [url, heading] of Object.entries(pages)) {
      await harness.navigateByUrl(url);
      expect(page().querySelector('h1')?.textContent.trim()).toBe(heading);
    }
    await TestBed.inject(LanguageService).setLanguage('ar');
    await harness.navigateByUrl('/finance');
    expect(document.documentElement.dir).toBe('rtl');
    expect(page().querySelector('h1')?.textContent.trim()).toBe('النظرة العامة المالية');
    await TestBed.inject(LanguageService).setLanguage('en');
    store.switchProfile('dina');
    await harness.navigateByUrl('/finance/expenses');
    expect(page().querySelector('h1')?.textContent.trim()).toBe('Appointment calendar');
  });
  it('carries a lab cost and a partial payment through Finance without counting the payment as a second expense', async () => {
    const overview = await harness.navigateByUrl('/finance', FinanceOverview);
    const before = overview.summary();
    const lab = store.data().laboratories[1];
    const orderId = await TestBed.inject(LaboratoryStore).saveOrder(
      {
        patientId: 'P-1043',
        planId: 'PL-0103',
        laboratoryId: lab.id,
        workType: 'Denture',
        teeth: [],
        material: 'Acrylic',
        shade: '',
        quantity: 1,
        implant: '',
        instructions: '',
        dueDate: store.today(),
      },
      100000,
      [],
    );
    expect(overview.summary()).toMatchObject({
      result: before.result - 100000,
      outflows: before.outflows,
      lab: {
        cost: before.lab.cost + 100000,
        paid: before.lab.paid,
        balance: before.lab.balance + 100000,
      },
    });
    store.switchProfile('rana');
    const balanceLink = page().querySelector<HTMLAnchorElement>('a[href*="report=laboratory"]')!;
    expect(balanceLink.pathname).toBe('/finance/reports');
    const report = await harness.navigateByUrl(balanceLink.getAttribute('href')!, Reports);
    expect(report.labOnly()).toBe(true);
    const orderLink = page().querySelector<HTMLAnchorElement>(
      'a[href="/laboratories/orders/' + orderId + '"]',
    )!;
    await harness.navigateByUrl(orderLink.getAttribute('href')!);
    await click('Record laboratory payment');
    const amount = page().querySelector<HTMLInputElement>('input[name="amount"]')!;
    amount.value = '30';
    amount.dispatchEvent(new Event('input', { bubbles: true }));
    await click('Save changes');
    const updated = await harness.navigateByUrl('/finance', FinanceOverview);
    expect(updated.summary()).toMatchObject({
      result: before.result - 100000,
      outflows: before.outflows + 30000,
      suppliers: before.suppliers,
      operating: before.operating,
      lab: { balance: before.lab.balance + 70000 },
    });
    const all = await harness.navigateByUrl('/finance/reports', Reports);
    expect(all.sections().find((s) => s.title === 'Laboratory expenses')?.rows).toContainEqual([
      lab.name,
      100,
      30,
      70,
    ]);
  });
  it('posts a partial expense payment through review and updates its open detail view', async () => {
    await harness.navigateByUrl('/finance/expenses');
    await click('Clinic electricity bill');
    await click('Record expense payment');
    set('amount', '50');
    await click('Review');
    expect(expenseAccount(store.data(), store.data().expenses[0]).paid).toBe(0);
    await click('Confirm payment');
    expect(expenseAccount(store.data(), store.data().expenses[0])).toMatchObject({
      balance: 100000,
      paid: 50000,
    });
    expect(page().textContent).toContain('100 JOD');
    expect(page().textContent).toContain('50 JOD');
  });
  it('receives only the selected quantity through the invoice detail dialog', async () => {
    await harness.navigateByUrl('/inventory/purchases');
    await click('ADS-1842');
    await click('Receive goods');
    set('quantity', '3');
    set('batch', 'B-150');
    set('expiry', '2029-05-01');
    await click('Review');
    expect(store.data().inventory[0].onHand).toBe(4);
    await click('Confirm receipt');
    expect(store.data().inventory[0].onHand).toBe(7);
    expect(purchaseAccount(store.data(), store.data().purchases[0])).toMatchObject({
      receiptStatus: 'Partially received',
      balance: 80000,
    });
  });
  it('creates a multi-line purchase through review without changing stock', async () => {
    await harness.navigateByUrl('/inventory/purchases');
    await click('New purchase');
    set('supplier', 'SUP-0002');
    set('number', 'CED-2049');
    set('material', 'MAT-0041');
    set('quantity', '2');
    await click('Add material line');
    const material = page().querySelectorAll<HTMLSelectElement>('[formControlName="material"]')[1];
    material.value = 'MAT-0042';
    material.dispatchEvent(new Event('change', { bubbles: true }));
    harness.detectChanges();
    expect(page().textContent).toContain('40 JOD');
    await click('Review');
    await click('Create purchase invoice');
    const invoice = store.data().purchases.find((i) => i.number === 'CED-2049')!;
    expect(invoice.lines).toHaveLength(2);
    expect(purchaseAccount(store.data(), invoice)).toMatchObject({
      total: 40000,
      paid: 0,
      receiptStatus: 'Not received',
    });
    expect(store.data().inventory[0].onHand).toBe(4);
  });
  it('edits a doctor rate from Staff without repricing previous completions', async () => {
    await harness.navigateByUrl('/staff');
    await click('Dr. Lina Saleh');
    set('percent', '35');
    set('effectiveFrom', store.today());
    await click('Save staff member');
    await click('Confirm rate');
    expect(store.data().rates[0]).toMatchObject({ doctorId: 'lina', percent: 35 });
    expect(
      store
        .data()
        .earnings.filter((e) => e.doctorId === 'lina')
        .map((e) => e.rate),
    ).toEqual([40, 40]);
  });
  it('reuses invoice rows while filtering and refreshes them when a patient is renamed', async () => {
    const billing = await harness.navigateByUrl('/billing', Billing);
    const first = billing.rows()[0];
    const search = page().querySelector<HTMLInputElement>('[aria-label="Search invoices"]')!;
    const status = page().querySelector<HTMLSelectElement>('[aria-label="Invoice status"]')!;
    search.value = first.invoice.id;
    search.dispatchEvent(new Event('input'));
    status.value = first.balance.status;
    status.dispatchEvent(new Event('change'));
    harness.detectChanges();
    expect(page().querySelectorAll('tbody tr')).toHaveLength(1);
    expect(billing.rows()[0]).toBe(first);

    search.value = 'Renamed patient';
    search.dispatchEvent(new Event('input'));
    expect(billing.rows()).toHaveLength(0);
    await store.savePatient({ ...store.patient(first.invoice.patientId)!, name: search.value });
    await harness.fixture.whenStable();
    expect(page().querySelector('tbody')!.textContent).toContain('Renamed patient');
  });
  it('allows Billing to change the invoice rate without changing the staff suggestion or payment receipts', async () => {
    await harness.navigateByUrl('/billing/INV-0248');
    await click('Set doctor commission');
    set('percent', '25');
    await click('Review');
    await click('Confirm rate');
    expect(page().textContent).toContain('25%');
    await click('Edit invoice commission');
    set('percent', '0');
    set('reason', 'Agreed zero commission');
    await click('Review');
    await click('Confirm rate');
    expect(page().textContent).toContain('0%');
    expect(store.data().invoices.find((i) => i.id === 'INV-0248')?.payments[0].amount).toBe(30000);
    expect(store.data().rates.find((r) => r.doctorId === 'lina')?.percent).toBe(40);
  });
  it('previews an individual completed treatment before posting its earnings', async () => {
    await harness.navigateByUrl('/billing?new=1&plan=PL-0103');
    await harness.fixture.whenStable();
    await click('Set doctor commission');
    set('percent', '37.5');
    await click('Review');
    await click('Issue invoice');
    expect(page().textContent).toContain('37.5%');
    await harness.navigateByUrl('/plans?plan=PL-0103');
    await click('Complete procedure');
    set('value', '150');
    await click('Review');
    expect(page().textContent).toContain('56.25 JOD');
    await click('Confirm treatment');
    expect(store.data().earnings.find((e) => e.planId === 'PL-0103')).toMatchObject({
      amount: 56250,
      rate: 37.5,
    });
  });
});
