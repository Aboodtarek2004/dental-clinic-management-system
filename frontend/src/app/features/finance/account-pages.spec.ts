import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { Dialog } from '../../ui/dialog';
import { expenseAccount, purchaseAccount } from '../../core/accounts';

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
  it('previews an individual completed treatment before posting its earnings', async () => {
    await harness.navigateByUrl('/plans?plan=PL-0103');
    await click('Complete procedure');
    set('value', '150');
    await click('Review');
    expect(page().textContent).toContain('45 JOD');
    await click('Confirm treatment');
    expect(store.data().earnings.find((e) => e.planId === 'PL-0103')).toMatchObject({
      amount: 45000,
      rate: 30,
    });
  });
});
