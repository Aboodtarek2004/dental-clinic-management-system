import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { ClinicStore } from '../../core/clinic-store';
import { createSampleClinic } from '../../core/sample-clinic';
import { LanguageService } from '../../core/i18n/language';
import { Dialog } from '../../ui/dialog';
import { expenseAccount, purchaseAccount } from '../../core/accounts';
import { LaboratoryStore } from '../../core/laboratory-store';
import { FinanceOverview } from './finance-overview';
import { Expenses } from './expenses';
import { DoctorAccounts } from './doctors';
import { shiftDay } from '../../core/date';
import { AccountStore } from '../../core/account-store';
import { CategoryList } from '../../core/categories';
import { accountReport } from '../../core/account-reports';
import { Inventory } from '../operations/inventory';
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
  it('lets the administrator preview or cancel salary mode, then save it across reloads and register a dentist without a rate', async () => {
    await harness.navigateByUrl('/staff');
    const chooseSalary = async () => {
      await click('Pay structure');
      const salary = page().querySelector<HTMLInputElement>(
        'doctor-pay-settings input[value="false"]',
      )!;
      expect(salary.checked).toBe(false);
      salary.click();
      harness.detectChanges();
      expect(page().textContent).toContain('Previous balance');
      expect(store.commissions()).toBe(true);
    };
    await chooseSalary();
    await click('Cancel');
    expect(page().textContent).toContain('Suggested invoice rate');
    await chooseSalary();
    await click('Save changes');
    expect(store.commissions()).toBe(false);
    expect(page().querySelectorAll('thead th')).toHaveLength(4);
    expect(page().textContent).not.toContain('Suggested invoice rate');
    const rates = store.data().rates;
    await click('Add staff member');
    expect(
      page().querySelector('[formControlName="percent"], [formControlName="effectiveFrom"]'),
    ).toBeNull();
    set('firstName', 'New');
    set('middleName', 'Team');
    set('lastName', 'Member');
    set('email', 'new.dentist@example.test');
    await click('Save staff member');
    expect(store.data().staff.at(-1)?.role).toBe('Dentist');
    expect(store.data().staff.at(-1)?.name).toBe('New Team Member');
    expect(store.data().rates).toEqual(rates);
    TestBed.resetTestingModule();
    expect(TestBed.inject(ClinicStore).commissions()).toBe(false);
  });
  it('issues and corrects salary-mode invoices in one step and finishes treatment without a rate', async () => {
    await store.setDoctorCommissions(false);
    const prior = store.data().earnings;
    await harness.navigateByUrl('/billing?new=1&plan=PL-0103');
    await harness.fixture.whenStable();
    expect(page().textContent).not.toContain('Set doctor commission');
    await click('Issue invoice');
    const invoice = () => store.invoices().find((i) => i.planId === 'PL-0103')!;
    expect(invoice().doctorCommission).toBeUndefined();
    await harness.navigateByUrl('/billing/' + invoice().id);
    expect(page().textContent).not.toMatch(/commission|invoice rate/i);
    await click('Edit invoice');
    const discount = page().querySelector<HTMLInputElement>('[name=discount]')!;
    discount.value = '12';
    discount.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    await click('Save changes');
    expect(invoice().discount).toBe(12000);
    expect(invoice().doctorCommission).toBeUndefined();
    await harness.navigateByUrl('/plans?plan=PL-0103');
    await click('Complete procedure');
    expect(page().textContent).not.toMatch(/commission|invoice rate|earning/i);
    await click('Review');
    await click('Confirm treatment');
    expect(store.data().earnings).toEqual(prior);
    await harness.navigateByUrl('/billing/INV-0248');
    expect(page().textContent).not.toMatch(/commission|doctor earnings|invoice rate/i);
    expect(page().textContent).toContain('Invoice items are locked');
  });
  it('hides financial links, blocks saved URLs, and keeps clinical statistics in reports', async () => {
    await store.setDoctorCommissions(false);
    const hidden =
      /doctor (compensation|earnings|balances|payments)|commission|earnings by dentist|payments by dentist/i;
    for (const path of ['/finance/compensation', '/finance/doctor-payments']) {
      const finance = await harness.navigateByUrl(path, FinanceOverview);
      expect(page().textContent).not.toMatch(hidden);
      expect(page().querySelectorAll('account-nav a')).toHaveLength(4);
      expect(finance.flows()[1].details.reduce((n, x) => n + x.value, 0)).toBe(
        finance.summary().outflows,
      );
      expect(finance.costs().reduce((n, x) => n + x.value, 0)).toBe(
        finance.summary().revenue - finance.summary().result,
      );
    }
    await harness.navigateByUrl('/overview');
    expect(page().querySelector('a[href="/finance/compensation"]')).toBeNull();
    for (const path of [
      '/reports',
      '/finance/reports?report=earnings',
      '/reports?report=payments',
    ]) {
      const report = await harness.navigateByUrl(path, Reports);
      expect(page().textContent).not.toMatch(hidden);
      expect(page().querySelector('option[value=payments],option[value=earnings]')).toBeNull();
      expect(page().querySelector<HTMLSelectElement>('select')!.value).toBe('');
      expect(JSON.stringify(report.sections())).not.toMatch(hidden);
      if (path.startsWith('/reports'))
        expect(report.sections().map((s) => s.title)).toContain('Dentist activity');
      expect(
        report
          .plots()
          .map((p) => p.title)
          .join(' '),
      ).not.toMatch(hidden);
    }
    await store.setDoctorCommissions(true);
    await harness.navigateByUrl('/finance/doctor-payments', DoctorAccounts);
    expect(page().textContent).toContain('Doctor payments');
  });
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
  it('pages doctor earnings without changing totals and resets the page when filtering', async () => {
    const sample = createSampleClinic('2026-12-29');
    await store.mutate(() => sample);
    const screen = await harness.navigateByUrl('/finance/compensation', DoctorAccounts);
    const register = page().querySelector('ui-paged-table')!;
    const summary = () => page().querySelector('.summary')!.textContent;
    const first = summary();
    const all = screen.earnings();
    const total = all.reduce((sum, e) => sum + e.amount, 0);
    expect(screen.metrics().earned).toBe(total);
    expect(register.querySelectorAll('tbody tr')).toHaveLength(12);
    expect(register.querySelector('tbody a')?.getAttribute('href')).toBe(
      '/billing/' + all[0].invoiceId,
    );
    const last = Math.ceil(all.length / 12);
    register.querySelector<HTMLButtonElement>('[aria-label="Go to page ' + last + '"]')!.click();
    harness.detectChanges();
    expect(register.querySelectorAll('tbody tr')).toHaveLength(all.length - 12 * (last - 1));
    expect(summary()).toBe(first);
    expect(register.querySelector<HTMLButtonElement>('[aria-label="Next"]')!.disabled).toBe(true);
    screen.selected.set(all[0].doctorId);
    harness.detectChanges();
    expect(register.querySelector('[aria-current="page"]')?.textContent.trim()).toBe('1');
    expect(screen.earnings().every((e) => e.doctorId === all[0].doctorId)).toBe(true);
    expect(screen.metrics().earned).toBe(
      all.filter((e) => e.doctorId === all[0].doctorId).reduce((sum, e) => sum + e.amount, 0),
    );
  });
  it('keeps the full closing balance while limiting doctor payments and earnings to the period', async () => {
    const day = '2026-12-29';
    const sample = createSampleClinic(day);
    await store.mutate(() => sample);
    const screen = await harness.navigateByUrl('/finance/doctor-payments', DoctorAccounts);
    const payment = sample.doctorPayments.at(-1)!;
    screen.selected.set(payment.doctorId);
    screen.dateFilter.changeDate('from', payment.date);
    screen.dateFilter.changeDate('to', payment.date);
    harness.detectChanges();
    const sum = (rows: { doctorId: string; date: string; amount: number }[], cumulative = false) =>
      rows
        .filter(
          (r) =>
            r.doctorId === payment.doctorId &&
            (cumulative ? r.date <= payment.date : r.date === payment.date),
        )
        .reduce((n, row) => n + row.amount, 0);
    expect(screen.metrics()).toEqual({
      earned: sum(sample.earnings),
      paid: sum(sample.doctorPayments),
      balance: sum(sample.earnings, true) - sum(sample.doctorPayments, true),
    });
    expect(page().querySelectorAll('ui-paged-table')).toHaveLength(1);
    expect(page().querySelector('.rate')).toBeNull();
    screen.dateFilter.changeDate('from', shiftDay(payment.date, 1));
    harness.detectChanges();
    expect(page().querySelector('[role="alert"]')).toBeTruthy();
    expect(page().querySelector('table')).toBeNull();
    await click('Clear filters');
    expect(screen.dateFilter.period()).toBe('All dates');
    expect(screen.payments()).toHaveLength(sample.doctorPayments.length);
    expect(page().querySelector('.rate')).toBeTruthy();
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
  it('requires an explicit receipt for a multi-payment reversal and retains the other receipt', async () => {
    const e = store.data().expenses[0];
    const accounts = TestBed.inject(AccountStore);
    for (const amount of [50000, 100000]) {
      await accounts.pay(
        { kind: 'expense', expenseId: e.id },
        {
          id: 'rc-' + amount,
          amount,
          date: store.today(),
          reference: '',
          notes: '',
          method: 'Cash',
        },
      );
    }
    const screen = await harness.navigateByUrl('/finance/expenses', Expenses);
    expect(page().querySelectorAll('.settled li')).toHaveLength(2);
    await click('Undo payment');
    expect(page().querySelector<HTMLButtonElement>('undo-payment .primary')?.disabled).toBe(true);
    page().querySelector<HTMLInputElement>('input[value="rc-100000"]')!.click();
    harness.detectChanges();
    expect(page().querySelector('.after')?.textContent).toContain('100 JOD');
    await click('Confirm reversal');
    expect(screen.rows()[0]).toMatchObject({
      status: 'Partially paid',
      paid: 50000,
      balance: 100000,
    });
    expect(store.data().expensePayments.find((p) => p.id === 'rc-50000')?.voided).toBeUndefined();
    expect(page().querySelector('expense-payment-dates')).toBeNull();
    expect(page().querySelector('.settled time')?.getAttribute('datetime')).toBe(store.today());
    await click(e.description);
    expect(page().querySelectorAll('payment-history tbody tr')).toHaveLength(2);
    expect(page().querySelector('payment-history s')?.textContent).toContain('100');
  });
  it('can cancel or confirm undoing a mistaken settlement without erasing its history', async () => {
    const e = { ...store.data().expenses[0], id: 'settled', description: 'Office internet' };
    await TestBed.inject(AccountStore).expense(e, undefined, {
      id: 'receipt',
      amount: e.amount,
      method: 'Cash',
      date: store.today(),
      notes: '',
      reference: '',
    });
    const screen = await harness.navigateByUrl('/finance/expenses', Expenses);
    screen.basis.set('Settlement date');
    harness.detectChanges();
    await click('Undo payment');
    await click('Cancel');
    expect(screen.periodPaid()).toBe(e.amount);
    await click('Undo payment');
    await click('Confirm reversal');
    expect(screen.rows()).toHaveLength(0);
    expect(screen.periodPaid()).toBe(0);
    await click('Clear filters');
    await click('Office internet');
    expect(page().querySelector('payment-history s')?.textContent).toContain('150');
    expect(page().querySelector('ui-dialog')?.textContent).toContain('Unpaid');
    expect(page().querySelector('ui-dialog')?.textContent).toContain('Record expense payment');
  });
  it('pays directly from the register, previews the remainder, and restores the action on reversal', async () => {
    const screen = await harness.navigateByUrl('/finance/expenses', Expenses);
    const e = store.data().expenses[0];
    const preview = () =>
      [...page().querySelectorAll('.payment-balances bdi')].map((b) => b.textContent);
    const amount = () => page().querySelector<HTMLInputElement>('[formControlName="amount"]')!;
    await click('Pay');
    expect(page().querySelector<HTMLSelectElement>('[formControlName="owner"]')?.value).toBe(e.id);
    expect(amount().value).toBe('150');
    expect(preview()).toEqual(['150', '0']);
    set('amount', '150.001');
    expect(amount().validity.rangeOverflow).toBe(true);
    expect(page().querySelector('[role="alert"]')?.textContent).toContain('exceeds');
    set('amount', '49.625');
    expect(preview()).toEqual(['150', '100.375']);
    await click('Review');
    expect(store.data().expensePayments).toHaveLength(0);
    await click('Confirm payment');
    expect(page().querySelector('ui-dialog')).toBeNull();
    expect(screen.rows()[0]).toMatchObject({ balance: 100375, status: 'Partially paid' });
    await click('Pay');
    expect(amount().value).toBe('100.375');
    expect(preview()).toEqual(['100.375', '0']);
    await click('Cancel');
    expect(page().querySelector('ui-dialog')).toBeNull();
    expect(store.data().expensePayments).toHaveLength(1);
    await click('Pay');
    await click('Review');
    await click('Confirm payment');
    expect(screen.rows()[0]).toMatchObject({ balance: 0, status: 'Paid' });
    expect(page().querySelector('.pay')).toBeNull();
    await click('Undo payment');
    page().querySelectorAll<HTMLInputElement>('undo-payment input[type="radio"]')[0].click();
    harness.detectChanges();
    await click('Confirm reversal');
    await click('Pay');
    expect(amount().value).toBe('100.375');
  });
  it('filters outstanding expenses across partial and unpaid rows and keeps the other filters', async () => {
    const accounts = TestBed.inject(AccountStore);
    const e = store.data().expenses[0];
    const payment = { date: store.today(), method: 'Cash' as const, reference: '', notes: '' };
    await accounts.expense({ ...e, id: 'partial', amount: 20000 });
    await accounts.expense({ ...e, id: 'settled' }, undefined, {
      ...payment,
      id: 'closed',
      amount: e.amount,
    });
    await accounts.pay(
      { kind: 'expense', expenseId: 'partial' },
      {
        ...payment,
        id: 'deposit',
        amount: 12500,
      },
    );
    const screen = await harness.navigateByUrl('/finance/expenses', Expenses);
    screen.category.set(e.category);
    harness.detectChanges();
    expect(page().querySelectorAll('.pay')).toHaveLength(2);
    await click('Show outstanding');
    expect(screen.rows().map((r) => r.id)).toEqual(['partial', e.id]);
    expect(screen.summary()[2]).toMatchObject({ label: 'Outstanding balance', amount: 157500 });
    await click('Pay');
    const amount = () =>
      page().querySelector<HTMLInputElement>('[formControlName="amount"]')!.value;
    expect(amount()).toBe('7.5');
    set('owner', e.id);
    expect(amount()).toBe('150');
    set('owner', 'partial');
    expect(amount()).toBe('7.5');
    await click('Review');
    await click('Confirm payment');
    expect(screen.rows().map((r) => r.id)).toEqual([e.id]);
    expect(screen.summary()[2].amount).toBe(e.amount);
    await click('All statuses');
    expect(screen.rows()).toHaveLength(3);
    expect(screen.category()).toBe(e.category);
  });
  it('shows the expense action and both balances in Arabic', async () => {
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    try {
      await harness.navigateByUrl('/finance/expenses');
      expect(page().querySelector('.summary')?.textContent).toContain('الرصيد المستحق');
      await click('عرض المستحق');
      await click('سداد');
      set('amount', '20');
      expect(page().querySelector('.payment-balances')?.textContent).toContain(
        'المتبقي بعد السداد',
      );
      expect(page().querySelector('.payment-balances dd:last-of-type bdi')?.textContent).toBe(
        '150',
      );
      expect(page().querySelector('.payment-balances div + div bdi')?.textContent).toBe('130');
    } finally {
      await i18n.setLanguage('en');
    }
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
  it('accepts a settlement date on the new expense form and keeps due date distinct', async () => {
    await harness.navigateByUrl('/finance/expenses');
    await click('Add expense');
    set('amount', '66.750');
    set('date', shiftDay(store.today(), -4));
    set('description', 'Rent payment');
    page().querySelector<HTMLInputElement>('[formControlName="payInFull"]')!.click();
    harness.detectChanges();
    const paidOn = shiftDay(store.today(), -2);
    set('paymentDate', paidOn);
    set('method', 'Bank transfer');
    await click('Review');
    expect(store.data().expensePayments).toHaveLength(0);
    await click('Save expense');
    const e = store.data().expenses[0];
    expect(e).toMatchObject({ due: store.today(), amount: 66750, description: 'Rent payment' });
    expect(e).not.toHaveProperty('paymentDate');
    expect(store.data().expensePayments[0]).toMatchObject({
      expenseId: e.id,
      date: paidOn,
      method: 'Bank transfer',
      amount: 66750,
    });
    expect(page().querySelector('time')?.getAttribute('datetime')).toBe(paidOn);
    await click('Rent payment');
    expect(page().querySelector('ui-dialog .facts')?.textContent).toContain('Settlement date');
  });
  it('shows only the visible expenses in the total, paid and remaining cards', async () => {
    const accounts = TestBed.inject(AccountStore);
    const e = store.data().expenses[0];
    await accounts.expense({
      ...e,
      id: 'ex-water',
      category: 'Water',
      amount: 50000,
      description: 'Water bill',
    });
    await accounts.pay(
      { kind: 'expense', expenseId: e.id },
      {
        id: 'partial',
        date: store.today(),
        amount: 60000,
        method: 'Cash',
        notes: '',
        reference: '',
      },
    );
    const component = await harness.navigateByUrl('/finance/expenses', Expenses);
    const cards = () => {
      harness.detectChanges();
      return [...page().querySelectorAll('.stat strong bdi')].map((b) => b.textContent.trim());
    };
    expect(cards()).toEqual(['200', '60', '140']);
    expect(page().querySelector('[aria-label="From"]')).toBeNull();
    component.status.set('Partially paid');
    expect(cards()).toEqual(['150', '60', '90']);
    expect(page().querySelector('.payment-status.partial')?.textContent).toContain(
      'Partially paid',
    );
    component.query.set('Water');
    expect(cards()).toEqual(['0', '0', '0']);
    expect(page().querySelector('.empty')).toBeTruthy();
    component.status.set('');
    expect(cards()).toEqual(['50', '0', '50']);
    await click('Clear filters');
    expect(cards()).toEqual(['200', '60', '140']);
  });
  it('finds every payment in a range once and keeps the full balance when the final payment came later', async () => {
    const accounts = TestBed.inject(AccountStore);
    const e = store.data().expenses[0];
    const today = store.today(),
      yesterday = shiftDay(today, -1);
    const post = (id: string, date: string, amount: number) =>
      accounts.pay(
        { kind: 'expense', expenseId: e.id },
        { id, date, amount, method: 'Cash', notes: '', reference: '' },
      );
    await post('late', today, 100000);
    const component = await harness.navigateByUrl('/finance/expenses', Expenses);
    expect(page().querySelector('.settled')?.textContent).toContain('Last payment');
    await post('early', yesterday, 30000);
    await post('middle', yesterday, 20000);
    harness.detectChanges();
    expect(page().querySelector('.settled time')?.getAttribute('datetime')).toBe(today);
    expect(page().querySelector('.settled')?.textContent).not.toContain('Last payment');
    const breakdown = () =>
      [...page().querySelectorAll('.settled li')].map((li) => [
        li.querySelector('time')?.getAttribute('datetime'),
        li.querySelector('bdi')?.textContent,
      ]);
    expect(breakdown()).toHaveLength(2);
    await click('Show all (3)');
    expect(breakdown()).toEqual([
      [today, '100'],
      [yesterday, '20'],
      [yesterday, '30'],
    ]);
    await click('Show less');
    expect(breakdown()).toHaveLength(2);
    const change = (key: string, value: string) => {
      const field = page().querySelector<HTMLInputElement | HTMLSelectElement>(
        '[aria-label="' + key + '"]',
      )!;
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      harness.detectChanges();
    };
    change('Date range', 'Yesterday');
    expect(component.rows()).toHaveLength(0);
    change('Filter by date', 'Settlement date');
    expect(component.rows()).toHaveLength(1);
    expect(component.rows()[0]).toMatchObject({
      status: 'Paid',
      balance: 0,
      matched: { lastPayment: yesterday, paid: 50000 },
    });
    expect(component.periodPaid()).toBe(50000);
    expect(breakdown()).toEqual([
      [yesterday, '20'],
      [yesterday, '30'],
    ]);
    expect(page().querySelector('.settled button')).toBeNull();
    expect(component.summary().map((metric) => metric.amount)).toEqual([150000, 150000, 0]);
    change('From', today);
    expect(page().querySelector('[role="alert"]')).toBeTruthy();
    change('To', today);
    expect(component.periodPaid()).toBe(100000);
    expect(page().querySelector('expense-payment-dates')).toBeNull();
    expect(page().querySelector('.settled time')?.getAttribute('datetime')).toBe(today);
    expect(page().querySelector('.settled')?.textContent).toContain('100');
    change('From', yesterday);
    expect(component.periodPaid()).toBe(150000);
    change('Filter by date', 'Due date');
    expect(component.rows()).toHaveLength(0);
    change('To', e.due);
    expect(component.rows()).toHaveLength(1);
    change('Category', 'Water');
    expect(component.rows()).toHaveLength(0);
    await click('Clear filters');
    expect(component.basis()).toBe('Expense date');
    expect(component.dateFilter.range()).toEqual({ from: '', to: '' });
    expect(component.rows()).toHaveLength(1);
  });
  it('shows dated partial payments per expense in Arabic and opens the complete ledger from the filtered register', async () => {
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    try {
      const accounts = TestBed.inject(AccountStore);
      const e = store.data().expenses[0];
      const today = store.today();
      const yesterday = shiftDay(today, -1);
      const cash = { method: 'Cash' as const, notes: '', reference: '' };
      await accounts.expense({ ...e, id: 'other', description: 'Another bill' }, undefined, {
        ...cash,
        id: 'other-paid',
        date: today,
        amount: e.amount,
      });
      for (const [date, amount] of [
        [yesterday, 25450],
        [today, 50000],
      ] as const) {
        await accounts.pay(
          { kind: 'expense', expenseId: e.id },
          { ...cash, id: 'receipt-' + date, date, amount },
        );
      }
      const screen = await harness.navigateByUrl('/finance/expenses', Expenses);
      const lines = page().querySelectorAll('.settled li');
      expect(lines).toHaveLength(2);
      expect(lines[0].textContent).toContain(i18n.date(today));
      expect(lines[0].textContent).toContain('50');
      expect(lines[1].textContent).toContain(i18n.date(yesterday));
      expect(lines[1].textContent).toContain('25.45');
      screen.basis.set('Settlement date');
      screen.dateFilter.period.set('Yesterday');
      harness.detectChanges();
      expect(screen.rows()).toHaveLength(1);
      expect(screen.rows()[0]).toMatchObject({ paid: 75450, balance: 74550 });
      await click('سجل الدفعات');
      expect(
        [...page().querySelectorAll('payment-history time')].map((t) => t.getAttribute('datetime')),
      ).toEqual([today, yesterday]);
    } finally {
      await i18n.setLanguage('en');
    }
  });
  it('adds an expense category with the expense, reuses it in corrections and keeps it out of inventory', async () => {
    const screen = await harness.navigateByUrl('/finance/expenses', Expenses);
    await click('Add expense');
    set('amount', '82.25');
    set('description', 'December subscription');
    set('category', 'Water');
    await click('Add category');
    set('category', '   ');
    await click('Review');
    expect(page().textContent).toContain('Enter a category name.');
    set('category', '  مياه  ');
    expect(page().textContent).toContain('Using the existing category “Water”');
    await click('Choose from list');
    expect(page().querySelector<HTMLSelectElement>('ui-category-field select')?.value).toBe(
      'Water',
    );
    await click('Add category');
    set('category', '  Online    services  ');
    await click('Review');
    expect(store.data().customCategories).toBeUndefined();
    await click('Save expense');
    expect(store.data().expenses[0].category).toBe('Online services');
    expect(screen.categories().options).toContain('Online services');
    expect(page().querySelector('expense-table .symbol ui-icon')?.getAttribute('data-mark')).toBe(
      'receipt',
    );
    screen.category.set('Online services');
    harness.detectChanges();
    expect(screen.rows().map((e) => e.description)).toEqual(['December subscription']);
    await click('Edit');
    expect(page().querySelector<HTMLSelectElement>('ui-category-field select')?.value).toBe(
      'Online services',
    );
    await click('Add category');
    set('category', 'online SERVICES');
    await click('Review');
    await click('Save changes');
    expect(store.data().customCategories?.expenses).toEqual(['Online services']);
    const report = accountReport(
      'expenses',
      store.data(),
      store.today(),
      store.today(),
      (key) => 'label:' + key,
      (day) => day,
    );
    expect(report.rows[0][1]).toBe('Online services');
    expect(new CategoryList(store.data(), 'inventory').options).not.toContain('Online services');
    TestBed.resetTestingModule();
    const reloaded = TestBed.inject(ClinicStore);
    expect(new CategoryList(reloaded.data(), 'expenses').options).toContain('Online services');
  });

  it('adds a material category, supports filtering and does not retain a cancelled draft', async () => {
    const screen = await harness.navigateByUrl('/inventory', Inventory);
    await click('Add material');
    await click('Add category');
    set('category', 'لن يتم الحفظ');
    await click('Cancel');
    expect(screen.categories().options).not.toContain('لن يتم الحفظ');
    await click('Add material');
    set('name', 'Retainer');
    set('supplier', 'Dental supplies');
    set('batch', 'R-01');
    set('expiry', shiftDay(store.today(), 90));
    await click('Add category');
    set('category', '  أجهزة   التقويم  ');
    await click('Save material');
    expect(store.data().inventory[0].category).toBe('أجهزة التقويم');
    expect(new CategoryList(store.data(), 'expenses').options).not.toContain('أجهزة التقويم');
    screen.category.set('أجهزة التقويم');
    harness.detectChanges();
    expect(screen.rows().map((i) => i.name)).toEqual(['Retainer']);
    await click('Add material');
    const choices = page().querySelector<HTMLSelectElement>('ui-category-field select')!;
    expect([...choices.options].map((option) => option.value)).toContain('أجهزة التقويم');
    expect(screen.categories().resolve('أجـهزة التَّقويم')).toBe('أجهزة التقويم');
    expect(screen.categories().resolve('مواد استهلاكية')).toBe('Consumables');
  });

  it('reviews an expense correction from the list and from details, keeping its payments', async () => {
    await harness.navigateByUrl('/finance/expenses');
    const original = store.data().expenses[0];
    await click('Edit');
    expect(page().querySelector<HTMLInputElement>('[formControlName="amount"]')!.value).toBe('150');
    set('amount', '179.075');
    set('category', 'Water');
    set('description', 'Water bill');
    set('due', store.today());
    await click('Review');
    expect(store.data().expenses[0]).toEqual(original);
    await click('Save changes');
    expect(store.data().expenses).toEqual([
      {
        ...original,
        description: 'Water bill',
        amount: 179075,
        category: 'Water',
        due: store.today(),
      },
    ]);
    await click('Water bill');
    await click('Record expense payment');
    set('amount', '55');
    await click('Review');
    await click('Confirm payment');
    await click('Edit expense');
    set('amount', '54');
    expect(page().querySelector('[role="alert"]')?.textContent).toContain('total paid');
    set('amount', '55');
    expect(page().querySelector('.remaining')?.textContent).toContain('0 JOD');
    await click('Review');
    await click('Save changes');
    expect(page().querySelector('payment-history')).toBeTruthy();
    expect(expenseAccount(store.data(), store.data().expenses[0])).toMatchObject({
      status: 'Paid',
      paid: 55000,
      balance: 0,
    });
    await click('Edit expense');
    set('amount', '1000');
    await click('Cancel');
    expect(store.data().expenses[0].amount).toBe(55000);
  });
  it('retains the original description while correcting an amount in Arabic', async () => {
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    try {
      await harness.navigateByUrl('/finance/expenses');
      const original = store.data().expenses[0];
      await click('تعديل');
      set('amount', '82.125');
      await click(i18n.label('Review'));
      await click('حفظ التغييرات');
      expect(store.data().expenses).toEqual([{ ...original, amount: 82125 }]);
    } finally {
      await i18n.setLanguage('en');
    }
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
    expect(page().querySelector<HTMLInputElement>('[formControlName="firstName"]')?.value).toBe(
      'Lina',
    );
    set('middleName', 'Omar');
    set('percent', '35');
    set('effectiveFrom', store.today());
    await click('Save staff member');
    await click('Confirm rate');
    expect(store.staffName('lina')).toBe('Dr. Lina Omar Saleh');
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
    const status = [
      ...page().querySelectorAll<HTMLButtonElement>('[aria-label="Invoice status"] button'),
    ].find((button) => button.textContent.includes(first.balance.status))!;
    search.value = first.invoice.id;
    search.dispatchEvent(new Event('input'));
    status.click();
    harness.detectChanges();
    expect(billing.filter()).toBe(first.balance.status);
    expect(status.getAttribute('aria-pressed')).toBe('true');
    expect(page().querySelectorAll('tbody tr')).toHaveLength(1);
    expect(billing.rows()[0]).toBe(first);

    search.value = 'Renamed patient';
    search.dispatchEvent(new Event('input'));
    expect(billing.rows()).toHaveLength(0);
    await store.savePatient({
      ...store.patient(first.invoice.patientId)!,
      firstName: 'Renamed',
      middleName: 'patient',
      lastName: 'Test',
    });
    await harness.fixture.whenStable();
    expect(page().querySelector('tbody')!.textContent).toContain('Renamed patient');
  });
  it('summarizes every matching invoice across pages and splits the unpaid amount by payer', async () => {
    const sample = createSampleClinic(store.today());
    await store.mutate((data) => ({ ...data, invoices: sample.invoices.slice(0, 13) }));
    const billing = await harness.navigateByUrl('/billing', Billing);
    const overall = billing.summary();
    expect(page().querySelectorAll('tbody tr')).toHaveLength(12);
    expect(overall.total).toBe(overall.paid + overall.patientBalance + overall.insurerBalance);
    await click('Next');
    expect(page().querySelectorAll('tbody tr')).toHaveLength(1);
    expect(billing.page()).toBe(2);
    expect(billing.summary()).toEqual(overall);

    const search = page().querySelector<HTMLInputElement>('[aria-label="Search invoices"]')!;
    search.value = 'inv-٠٢٤٨';
    search.dispatchEvent(new Event('input'));
    harness.detectChanges();
    expect(billing.page()).toBe(1);
    expect(billing.tabs().map((tab) => tab.count)).toEqual([1, 0, 1, 0]);
    expect(billing.summary()).toMatchObject({
      total: 100000,
      paid: 30000,
      patientBalance: 20000,
      insurerBalance: 50000,
    });
    expect([...page().querySelectorAll('.split bdi')].map((n) => n.textContent)).toEqual([
      '20',
      '50',
    ]);
    expect(page().querySelector('.rate')?.textContent).toContain('30%');
    expect(page().querySelector('progress')?.getAttribute('aria-valuetext')).toBe('30%');

    page().querySelectorAll<HTMLButtonElement>('.states button')[1].click();
    harness.detectChanges();
    expect(billing.summary().total).toBe(0);
    expect(page().querySelector('tbody')).toBeNull();
    await click('Clear filters');
    expect(search.value).toBe('');
    expect(billing.summary()).toEqual(overall);
  });
  it('separates daily receipts from lifetime collections and scopes patient balances to their share', async () => {
    const date = store.today();
    const invoice = createSampleClinic(date).invoices[0];
    invoice.payments = [
      { ...invoice.payments[0], date: shiftDay(date, -1) },
      { id: 'p', payer: 'Patient', date, amount: 5000, method: 'Cash' },
      { id: 'i', payer: 'Insurer', date, amount: 10000, method: 'Bank transfer' },
    ];
    await store.mutate((data) => ({ ...data, invoices: [invoice] }));
    const numbers = (selector: string) =>
      [...page().querySelectorAll(selector)].map((n) => n.textContent);
    const summary = () => numbers('.summary dd:not(.rate, .split) > bdi');
    const row = () => numbers('td.amount bdi');
    await harness.navigateByUrl('/billing?received=' + date, Billing);
    expect(summary()).toEqual(['15', '5', '10']);
    expect(row()).toEqual(['100', '45', '15']);
    expect(page().querySelector('.rate')).toBeNull();
    await harness.navigateByUrl('/billing?balance=patient', Billing);
    expect(summary()).toEqual(['50', '35', '15']);
    expect(row()).toEqual(summary());
    expect(page().querySelector('.rate')?.textContent).toContain('70%');
    await harness.navigateByUrl('/billing', Billing);
    expect(summary()).toEqual(['100', '45', '55']);
    expect(row()).toEqual(summary());
  });
  it('handles a fully discounted invoice without invalid percentages or a restricted patient link', async () => {
    await store.mutate((data) => ({
      ...data,
      invoices: [
        {
          id: 'INV-0300',
          patientId: 'P-1042',
          date: store.today(),
          planId: null,
          items: [{ label: 'Checkup', fee: 20000, tooth: null }],
          discount: 20000,
          insurerShare: 0,
          payments: [],
        },
      ],
    }));
    store.switchProfile('rana');
    await harness.navigateByUrl('/billing', Billing);
    expect(page().querySelector('tbody .badge')?.textContent).toContain('Paid');
    expect(page().querySelector('.rate, progress')).toBeNull();
    expect(page().querySelector('a.person[href]')).toBeNull();
    expect(page().querySelector('a[href="/billing/INV-0300"]')).toBeTruthy();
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
