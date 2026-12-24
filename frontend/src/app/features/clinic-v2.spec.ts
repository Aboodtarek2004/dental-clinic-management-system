import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../app.routes';
import { ClinicStore } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import { Dialog } from '../ui/dialog';

describe('V2 patient, booking and laboratory screens', () => {
  let app: RouterTestingHarness, store: ClinicStore;
  const page = () => app.routeNativeElement!;
  async function settle() {
    app.detectChanges();
    await app.fixture.whenStable();
    app.detectChanges();
  }
  async function go(url: string) {
    await app.navigateByUrl(url);
    await settle();
  }
  async function click(text: string, parent: Element = page()) {
    const b = [...parent.querySelectorAll<HTMLButtonElement>('button')].find(
      (el) => el.textContent.trim() === text,
    );
    expect(b, text).toBeTruthy();
    b!.click();
    await settle();
  }
  function field(el: HTMLInputElement | HTMLSelectElement, value: string) {
    el.value = value;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    app.detectChanges();
  }
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content />', imports: [] } });
    store = TestBed.inject(ClinicStore);
    app = await RouterTestingHarness.create();
  });
  afterEach(() => {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });
  it('registers a patient without a dentist and saves a material allergy using numeric selections', async () => {
    await go('/patients?new=1');
    const editor = page().querySelector('patient-editor')!;
    expect(editor.querySelector('[formControlName="dentistId"]')).toBeNull();
    field(editor.querySelector<HTMLInputElement>('[formControlName="name"]')!, 'Test V2');
    field(editor.querySelector<HTMLInputElement>('[formControlName="phone"]')!, '0700000000');
    await click('Add allergy', editor);
    const details = editor.querySelector('patient-allergies ui-dialog')!;
    field(details.querySelector('input')!, 'Latex');
    const lists = details.querySelectorAll('select');
    field(lists[0], lists[0].options[2].value);
    field(lists[1], lists[1].options[3].value);
    await click('Save allergy', details);
    await click('Register patient', editor);
    const p = store.data().patients[0];
    expect(p.name).toBe('Test V2');
    expect(p.allergies[0]).toMatchObject({ type: 3, status: 1, severity: 3, allergen: 'Latex' });
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelector('h1')?.textContent).toContain(p.name);
    });
    await click('Allergies', page().querySelector('.tabs')!);
    expect(page().querySelector('patient-allergies'), page().textContent).toBeTruthy();
    expect(page().querySelector('ui-allergy-alert')?.textContent).toContain('Latex');
    await click('Edit', page().querySelector('patient-allergies')!);
    const status = page().querySelectorAll<HTMLSelectElement>('patient-allergies select')[2];
    field(status, status.options[3].value);
    await click('Save allergy');
    expect(store.patient(p.id)?.allergies[0].status).toBe(3);
    expect(page().querySelector('.message.high')).toBeNull();
  });
  it('books an additional policy for the same patient and keeps both prior memberships', async () => {
    await go('/patients/P-1042?section=insurance');
    expect(page().querySelectorAll('tbody tr')).toHaveLength(2);
    await click('Add policy');
    field(page().querySelector<HTMLInputElement>('[formControlName="member"]')!, 'EXTRA-456');
    field(page().querySelector<HTMLInputElement>('[formControlName="end"]')!, '2099-01-01');
    await click('Save policy');
    expect(page().querySelectorAll('tbody tr')).toHaveLength(3);
    expect(store.data().policies[0]).toMatchObject({ patientId: 'P-1042', member: 'EXTRA-456' });
  });
  it('preselects no insurer when multiple policies are eligible and carries the chosen membership into a claim', async () => {
    const id = await store.issueInvoice({
      patientId: 'P-1042',
      date: store.today(),
      id: '',
      planId: null,
      discount: 0,
      items: [{ label: 'Cleaning', tooth: null, fee: 10000 }],
      insurerShare: 4000,
      payments: [],
      doctorCommission: { doctorId: 'omar', percent: 10, standaloneCompleted: false },
    });
    await go('/insurance?invoice=' + id);
    const choice = page().querySelector<HTMLSelectElement>('[formControlName="policyId"]')!;
    expect(choice.options).toHaveLength(3);
    expect(choice.value).toBe('');
    field(choice, 'POL-6407');
    expect(page().querySelector<HTMLInputElement>('[formControlName="member"]')?.value).toBe(
      'C-8450',
    );
    await click('Save claim');
    expect(store.data().claims[0]).toMatchObject({
      invoiceId: id,
      policyId: 'POL-6407',
      provider: 'Cedar Assurance',
      member: 'C-8450',
    });
  });
  it('opens room grouping, links scheduled sessions to the plan, and records one completed visit from the agenda', async () => {
    await go('/appointments?new=1&plan=PL-0103&patient=P-1043');
    const editor = page().querySelector('appointment-editor')!;
    expect(editor.querySelector<HTMLSelectElement>('[formControlName="dentistId"]')?.value).toBe(
      'omar',
    );
    expect(editor.querySelector<HTMLSelectElement>('[formControlName="planId"]')?.value).toBe(
      'PL-0103',
    );
    field(
      editor.querySelector<HTMLSelectElement>('[formControlName="procedureId"]')!,
      'PL-0103-02',
    );
    field(editor.querySelector<HTMLInputElement>('[formControlName="start"]')!, '08:00');
    await click('Book appointment', editor);
    const visit = store.visits().find((v) => v.procedureId === 'PL-0103-02')!;
    expect(visit.planId).toBe('PL-0103');
    expect(page().querySelectorAll('.lane')).toHaveLength(3);
    await click('Agenda');
    await click('Patient in', page().querySelector('visit-list article')!);
    expect(store.running()[0].id).toBe(visit.id);
    await click('Patient out', page().querySelector('.live-strip')!);
    await go('/plans?plan=PL-0103');
    expect(page().querySelector('.plan-sessions')?.textContent).toContain('Crown placement');
    expect(page().querySelector('.plan-sessions ui-visit-time')?.textContent).toContain(
      'Actual duration',
    );
    expect(store.plans().find((p) => p.id === visit.planId)?.sessions).toHaveLength(1);
  });
  it('shows past visits and durations without opening editing controls, also in Arabic', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    await go('/appointments?history=1');
    expect(page().textContent).toContain('متوسط المدة الفعلية');
    expect(page().querySelectorAll('visit-list article').length).toBeGreaterThanOrEqual(28);
    page().querySelector<HTMLButtonElement>('article .icon-button')!.click();
    await settle();
    const details = page().querySelector('appointment-editor')!;
    expect(details.querySelector('form')).toBeNull();
    expect(details.querySelector('ui-visit-control')).toBeNull();
  });
  it('moves an order from the list, preserves the timeline, and hides actions for accounting', async () => {
    await go('/laboratories');
    await click('Mark ready');
    const dialog = page().querySelector('lab-order-action')!;
    expect(dialog.textContent).toContain('Request revision');
    dialog.querySelector<HTMLButtonElement>('.form-actions .primary')!.click();
    await settle();
    expect(store.labOrders()[0].status).toBe('Ready for delivery');
    expect(store.labOrders()[0].history.at(-1)?.action).toBe('Ready for delivery');
    expect(page().querySelector('.step-btn')!.textContent).toContain('Receive at clinic');
    store.switchProfile('rana');
    await settle();
    expect(page().querySelector('.step-btn')).toBeNull();
  });
});
