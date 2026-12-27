import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { routes } from '../../app.routes';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { LaboratoryStore } from '../../core/laboratory-store';
import { Dialog } from '../../ui/dialog';
import { Reports } from '../operations/reports';

describe('laboratory screens', () => {
  let harness: RouterTestingHarness;
  let clinic: ClinicStore;
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content />', imports: [] } });
    clinic = TestBed.inject(ClinicStore);
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });
  const root = () => harness.routeNativeElement!;
  it('exports the selected supplier and period to a dedicated Excel workbook', async () => {
    const report = await harness.navigateByUrl(
      '/reports?report=laboratory&laboratory=LAB-0001',
      Reports,
    );
    await TestBed.inject(LanguageService).setLanguage('ar');
    expect(report.labReport().totals.balance).toBe(45000);
    const createUrl = vi.fn((_blob: Blob) => 'blob:lab-report');
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = createUrl;
        static override revokeObjectURL = release;
      },
    );
    let filename = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      filename = this.download;
    });
    try {
      await report.export();
      expect(report.error()).toBe('');
      const [blob] = createUrl.mock.calls[0];
      expect(filename).toMatch(/^laboratory-expenses-.*\.xlsx$/);
      expect(blob.size).toBeGreaterThan(300);
      expect([...new Uint8Array(await blob.slice(0, 2).arrayBuffer())]).toEqual([80, 75]);
      await released;
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
    await harness.navigateByUrl('/reports?report=laboratory&laboratory=LAB-0002');
    expect(report.labReport().totals.balance).toBe(0);
  });
  const link = (part: string) =>
    root().querySelector<HTMLAnchorElement>('a[href*="' + part + '"]')!;
  async function settle() {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }
  async function select(name: string, value: string) {
    const el = root().querySelector<HTMLSelectElement>('select[name="' + name + '"]')!;
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  }
  async function clickButton(text: string) {
    const button = [...root().querySelectorAll('button')].find(
      (b) => b.textContent.trim() === text,
    )!;
    button.click();
    await settle();
  }
  function fill(name: string, value: string) {
    const field = root().querySelector<HTMLInputElement>('input[name="' + name + '"]')!;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  it('corrects a closed order in Arabic from the register and the order details', async () => {
    const labs = TestBed.inject(LaboratoryStore);
    const id = 'LO-0100';
    const order = () => clinic.labOrders().find((o) => o.id === id)!;
    await labs.changeStatus(id, 'In Progress', 'Ready for delivery', '', '');
    await labs.changeStatus(id, 'Ready for delivery', 'Delivered to clinic', '', clinic.today());
    await labs.changeStatus(
      id,
      'Delivered to clinic',
      'Fitted / completed',
      'Incorrect fitting',
      '',
    );
    await TestBed.inject(LanguageService).setLanguage('ar');
    await harness.navigateByUrl('/laboratories');
    await clickButton('تصحيح الحالة');
    const choices = () => root().querySelector<HTMLSelectElement>('select[name="restoreTo"]')!;
    expect(choices().selectedOptions[0].textContent).toContain('سُلّم للعيادة');
    expect(root().querySelector('lab-order-action')?.textContent).toContain('سيُزال تسجيل التركيب');
    await clickButton('إلغاء');
    expect(order().status).toBe('Fitted / completed');
    await clickButton('تصحيح الحالة');
    const reason = root().querySelector<HTMLTextAreaElement>('textarea[name="note"]')!;
    reason.value = 'اخترت طلبًا آخر';
    reason.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    await clickButton('تأكيد التصحيح');
    expect(order().status).toBe('Delivered to clinic');
    expect(root().querySelector('lab-order-action')).toBeNull();
    await harness.navigateByUrl('/laboratories/orders/' + id);
    expect(root().querySelector('.lab-event')?.textContent).toContain('اخترت طلبًا آخر');
    expect(root().querySelector('.lab-event .badge')?.textContent).toContain('صُحّحت لاحقًا');
    expect(root().querySelector('.lab-event')?.textContent).toContain(
      'من «تم التركيب / اكتمل» إلى «سُلّم للعيادة»',
    );
    await clickButton('تصحيح الحالة');
    const work = [...choices().options].find((o) => o.textContent.trim() === 'قيد التنفيذ')!;
    await select('restoreTo', work.value);
    expect(root().querySelector('lab-order-action')?.textContent).toContain('سيُمسح تاريخ التسليم');
    await clickButton('تأكيد التصحيح');
    expect(order()).toMatchObject({ status: 'In Progress', deliveredDate: '' });
    expect(root().querySelectorAll('.lab-event .badge')).toHaveLength(3);
    expect(root().querySelector('[aria-current="step"]')?.textContent).toContain('قيد التنفيذ');
    await harness.navigateByUrl('/patients/P-1043');
    expect(root().textContent).not.toContain('Incorrect fitting');
    await labs.changeStatus(id, 'In Progress', 'Ready for delivery', '', '');
    await labs.changeStatus(id, 'Ready for delivery', 'Delivered to clinic', '', clinic.today());
    await labs.changeStatus(id, 'Delivered to clinic', 'Fitted / completed', 'Correct fitting', '');
    await settle();
    expect(root().textContent).toContain('Correct fitting');
    expect(root().textContent).not.toContain('Incorrect fitting');
  });

  it('keeps a stale correction from overwriting newer work and hides it for accounting', async () => {
    const labs = TestBed.inject(LaboratoryStore);
    await harness.navigateByUrl('/laboratories/orders/LO-0100');
    await clickButton('Correct status');
    await labs.changeStatus('LO-0100', 'In Progress', 'Ready for delivery', '', '');
    await settle();
    await clickButton('Confirm correction');
    expect(root().querySelector('[role="alert"]')?.textContent).toContain('This record changed');
    expect(clinic.labOrders()[0].status).toBe('Ready for delivery');
    await clickButton('Cancel');
    clinic.switchProfile('rana');
    await settle();
    expect(root().textContent).not.toContain('Correct status');
    await harness.navigateByUrl('/laboratories');
    expect(root().querySelector('.correct-status')).toBeNull();
  });
  it('registers a laboratory and opens a new order with its services selected from the profile', async () => {
    await harness.navigateByUrl('/laboratories?view=directory');
    await clickButton('Add laboratory');
    fill('name', 'Test ceramics');
    fill('email', 'orders@example.test');
    root().querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    await settle();
    await clickButton('Save laboratory');
    expect(root().querySelector('h1')?.textContent).toContain('Test ceramics');
    const laboratory = clinic.data().laboratories.find((lab) => lab.name === 'Test ceramics')!;
    expect(laboratory.services).toEqual(['Dental crown']);
    await harness.navigateByUrl(link('/laboratories/orders/new').getAttribute('href')!);
    await settle();
    expect(root().querySelector<HTMLSelectElement>('select[name="lab"]')?.value).toBe(
      laboratory.id,
    );
    expect(root().querySelector<HTMLSelectElement>('select[name="workType"]')?.value).toBe(
      'Dental crown',
    );
  });
  it('posts a payment from the order dialog to the laboratory account', async () => {
    await harness.navigateByUrl('/laboratories/orders/LO-0100');
    await clickButton('Record laboratory payment');
    fill('amount', '4.125');
    await settle();
    await clickButton('Save changes');
    expect(root().textContent).toContain('40.875');
    await harness.navigateByUrl(link('/laboratories/directory/LAB-0001').getAttribute('href')!);
    expect(root().textContent).toContain('24.125');
    expect(root().textContent).toContain('40.875');
    expect(root().textContent).toContain('4.125');
  });
  it('creates a linked Arabic order from a plan with the original tooth and an additional primary tooth', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    await harness.navigateByUrl('/plans?plan=PL-0103');
    await harness.navigateByUrl(link('/laboratories/orders/new').getAttribute('href')!);
    await settle();
    expect(root().textContent).toContain('طلب مختبر جديد');
    expect(root().querySelector<HTMLSelectElement>('select[name="plan"]')?.value).toBe('PL-0103');
    expect(root().querySelector('[aria-label="السن 26، سليم"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    await select('lab', 'LAB-0001');
    await select('workType', 'Implant crown');
    const primary = [...root().querySelectorAll('button')].find(
      (b) => b.textContent.trim() === 'الأسنان اللبنية',
    )!;
    primary.click();
    await settle();
    root().querySelector<HTMLButtonElement>('[aria-label="السن 55، سليم"]')!.click();
    await settle();
    expect(root().querySelector('.odontogram')?.getAttribute('dir')).toBe('ltr');
    root()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    const saved = clinic.labOrders().find((o) => o.workType === 'Implant crown')!;
    expect(saved).toMatchObject({
      patientId: 'P-1043',
      planId: 'PL-0103',
      teeth: [26, 55],
      status: 'Draft',
    });
    expect(TestBed.inject(Router).url).toBe('/laboratories/orders/' + saved.id);
    expect(root().textContent).toContain('تاج فوق زراعة');
    await harness.navigateByUrl('/patients/P-1043?section=laboratories');
    expect(link('/laboratories/orders/' + saved.id)).toBeTruthy();
  });

  it('exposes upcoming orders on the dashboard, records fitting in the patient timeline and updates financial reports', async () => {
    const labs = TestBed.inject(LaboratoryStore);
    const id = 'LO-0100';
    await harness.navigateByUrl('/overview');
    expect(link('/laboratories/orders/' + id)).toBeTruthy();
    await labs.changeStatus(id, 'In Progress', 'Ready for delivery', '', '');
    await labs.changeStatus(id, 'Ready for delivery', 'Delivered to clinic', '', clinic.today());
    await labs.changeStatus(id, 'Delivered to clinic', 'Fitted / completed', 'Checked fit', '');
    await settle();
    expect(link('/laboratories/orders/' + id)).toBeFalsy();
    await harness.navigateByUrl('/patients/P-1043');
    expect(root().textContent).toContain('Checked fit');
    await harness.navigateByUrl('/reports?report=laboratory');
    expect(root().querySelector('h1')?.textContent).toContain('Laboratory expense report');
    expect(root().textContent).toContain('Expenses by laboratory order');
    expect(root().textContent).toContain('PL-0103');
  });

  it('honours the directory and alert deep links and prevents restricted workspaces from opening the clinical editor', async () => {
    await harness.navigateByUrl('/laboratories?view=directory');
    expect(root().textContent).toContain('Petra Dental Studio');
    await harness.navigateByUrl('/laboratories?filter=late');
    expect(root().textContent).toContain('No matching laboratory orders.');
    await harness.navigateByUrl('/laboratories?filter=follow-up');
    expect(link('/laboratories/orders/LO-0100')).toBeTruthy();
    clinic.switchProfile('rana');
    await harness.navigateByUrl('/laboratories/orders/new');
    expect(TestBed.inject(Router).url).toBe('/laboratories');
    await harness.navigateByUrl('/laboratories/orders/LO-0100');
    expect(root().textContent).toContain('Record laboratory payment');
    expect(root().textContent).not.toContain('Work specifications');
    clinic.switchProfile('lina');
    await settle();
    expect(root().textContent).toContain('Laboratory order unavailable.');
  });
});
