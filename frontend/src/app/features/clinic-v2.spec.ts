import { AppointmentStatus, PlanStatus } from '../core/models';
import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../app.routes';
import { ClinicStore } from '../core/clinic-store';
import { ClinicFiles } from '../core/attachments';
import { LanguageService } from '../core/i18n/language';
import { createSampleClinic } from '../core/sample-clinic';
import { shiftDay } from '../core/date';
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
  function field(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
    el.value = value;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    app.detectChanges();
  }
  function setName(editor: Element, firstName: string, middleName: string, lastName: string) {
    for (const [key, value] of Object.entries({ firstName, middleName, lastName })) {
      field(editor.querySelector<HTMLInputElement>('[formControlName="' + key + '"]')!, value);
    }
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
    vi.restoreAllMocks();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });
  it('requires all three names in Arabic and keeps compound names in the original fields', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    await go('/patients/P-1042');
    await click('تعديل بيانات المريض');
    const editor = page().querySelector('patient-editor')!;
    const nameFields = () => [
      ...page().querySelectorAll<HTMLInputElement>('ui-person-name-fields input'),
    ];
    expect(nameFields().map((input) => input.value)).toEqual(['Maya', '', 'Haddad']);
    expect(nameFields().every((input) => input.required)).toBe(true);
    for (const label of ['الاسم الأول', 'الاسم الأوسط', 'الاسم الأخير']) {
      expect(editor.textContent).toContain(label);
    }
    setName(editor, 'عبد الرحمن', '   ', 'آل سعد');
    await click('حفظ التغييرات', editor);
    expect(editor.querySelector('[role="alert"]')?.textContent).toContain(
      'أدخل الاسم الأول والأوسط والأخير',
    );
    expect(store.patientName('P-1042')).toBe('Maya Haddad');
    setName(editor, '  عبد   الرحمن  ', 'أحمد', 'آل سعد');
    await click('حفظ التغييرات', editor);
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelector('patient-editor')).toBeNull();
    });
    expect(store.patientName('P-1042')).toBe('عبد الرحمن أحمد آل سعد');
    await click('تعديل بيانات المريض');
    expect(nameFields().map((input) => input.value)).toEqual(['عبد الرحمن', 'أحمد', 'آل سعد']);
    await go('/patients');
    const search = page().querySelector<HTMLInputElement>('ui-record-tools input')!;
    field(search, 'عبد الرحمن آل سعد');
    await settle();
    expect(page().querySelector('tbody')?.textContent).toContain('عبد الرحمن أحمد آل سعد');
  });
  it('rejects a blank staff name part and finds a saved employee by first and last name', async () => {
    await go('/staff');
    await click('Add staff member');
    const form = page().querySelector('ui-dialog form')!;
    field(form.querySelector<HTMLInputElement>('[formControlName="email"]')!, 'staff@example.test');
    field(form.querySelector<HTMLSelectElement>('[formControlName="role"]')!, 'Receptionist');
    const count = store.data().staff.length;
    for (const parts of [
      ['', 'Nour', 'Hassan'],
      ['Reem', ' ', 'Hassan'],
      ['Reem', 'Nour', ''],
    ]) {
      setName(form, parts[0], parts[1], parts[2]);
      await click('Save staff member', form);
      expect(form.querySelector('[role="alert"]')?.textContent).toContain('first, middle and last');
      expect(store.data().staff).toHaveLength(count);
    }
    setName(form, 'Reem', 'Nour', 'Hassan');
    await click('Save staff member', form);
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelector('ui-dialog')).toBeNull();
    });
    expect(store.data().staff.at(-1)).toMatchObject({
      firstName: 'Reem',
      middleName: 'Nour',
      lastName: 'Hassan',
      name: 'Reem Nour Hassan',
    });
    field(page().querySelector<HTMLInputElement>('[aria-label="Search staff"]')!, 'Reem Hassan');
    await settle();
    expect(page().querySelector('tbody')?.textContent).toContain('Reem Nour Hassan');
  });
  it('books from a filtered directory row with the correct patient already selected', async () => {
    await go('/patients');
    field(page().querySelector<HTMLInputElement>('[aria-label="Search patients"]')!, 'P-١٠٤٢');
    expect(page().querySelectorAll('tbody tr')).toHaveLength(1);
    const link = page().querySelector<HTMLAnchorElement>('a.shortcut')!;
    await go(link.getAttribute('href')!);
    expect(page().querySelector('appointment-editor')?.textContent).toContain(
      store.patientName('P-1042'),
    );
  });
  it('counts insured patients once, filters within the group and resets the directory pager', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    await go('/patients');
    const cards = page().querySelectorAll<HTMLButtonElement>('.groups button');
    const count = (index: number) => cards[index].querySelector('bdi')!.textContent;
    const search = page().querySelector<HTMLInputElement>('ui-record-tools input')!;
    const today = store.today();
    const active = store.data().policies.filter((p) => p.start <= today && today <= p.end);
    const insured = new Set(active.map((p) => p.patientId));
    expect(count(3)).toBe(String(insured.size));
    page().querySelector<HTMLButtonElement>('.pager [aria-label$=" 2"]')!.click();
    await settle();
    expect(page().querySelector('.pager [aria-current]')?.textContent.trim()).toBe('2');
    cards[1].click();
    await settle();
    const registered = store
      .patients()
      .filter((p) => p.registered.slice(0, 7) === today.slice(0, 7));
    expect(count(1)).toBe(String(registered.length));
    expect(page().querySelector('tbody time')?.getAttribute('datetime')).toBe(today);
    cards[3].click();
    await settle();
    expect(page().querySelectorAll('tbody .coverage')).toHaveLength(insured.size);
    field(search, 'P-١٠٤٢');
    expect(page().querySelectorAll('tbody tr')).toHaveLength(1);
    expect(page().querySelector('.coverage')?.textContent).toContain('وثيقتان');
    expect(page().querySelector('.coverage')?.getAttribute('href')).toBe(
      '/patients/P-1042?section=insurance',
    );
    field(search, 'P-1055');
    expect(page().querySelector('.empty')).toBeTruthy();
    expect(count(3)).toBe(String(insured.size));
    await click('إعادة ضبط');
    expect(search.value).toBe('');
    expect(cards[0].getAttribute('aria-pressed')).toBe('true');
    expect(page().querySelector('.pager [aria-current]')?.textContent.trim()).toBe('1');
  });
  it('links each time in today’s directory, skips missed visits and respects dentist access', async () => {
    const today = store.today();
    const visit = store.visits().find((v) => v.date === today && v.patientId === 'P-1042')!;
    await store.mutate((data) => ({
      ...data,
      appointments: [
        { ...visit, id: 'later', start: '14:15' },
        { ...visit, id: 'missed', patientId: 'P-1043', status: AppointmentStatus.NoShow },
        { ...visit, id: 'other', patientId: 'P-1044', dentistId: 'omar', start: '08:30' },
        { ...visit, id: 'cancelled', patientId: 'P-1045', status: AppointmentStatus.Cancelled },
        visit,
      ],
    }));
    store.switchProfile('dina');
    await go('/patients');
    page().querySelectorAll<HTMLButtonElement>('.groups button')[2].click();
    await settle();
    const times = () => [...page().querySelectorAll('.times a')].map((a) => a.textContent.trim());
    expect(page().querySelectorAll('tbody tr')).toHaveLength(2);
    expect(times()).toEqual(['08:30 AM', '09:00 AM', '02:15 PM']);
    expect(page().querySelector('.times a')?.getAttribute('href')).toBe(
      '/appointments?date=' + today + '&visit=other',
    );
    store.switchProfile('lina');
    await settle();
    expect(page().querySelectorAll('.groups button')).toHaveLength(3);
    expect(page().querySelector('.coverage')).toBeNull();
    expect(page().querySelectorAll('tbody tr')).toHaveLength(1);
    expect(times()).toEqual(['09:00 AM', '02:15 PM']);
  });
  it('keeps the claims summary on the entire filtered set and preserves the pending dashboard link', async () => {
    const sample = createSampleClinic(store.today());
    await store.mutate(() => sample);
    await go('/insurance?filter=pending');
    const tabs = () => [...page().querySelectorAll<HTMLButtonElement>('ui-list-filters button')];
    const summary = () =>
      [...page().querySelectorAll('.summary dd:not(.rate) > bdi')].map((el) => el.textContent);
    const i18n = TestBed.inject(LanguageService);
    expect(tabs()[1].getAttribute('aria-pressed')).toBe('true');
    expect(summary()).toEqual([
      i18n.money(store.pendingClaims().reduce((n, c) => n + c.requested, 0)),
      '0',
      '0',
      '0',
    ]);
    expect(page().querySelector('.rate')).toBeNull();
    tabs()[0].click();
    await settle();
    const requested = sample.claims.reduce((n, c) => n + c.requested, 0);
    const approved = sample.claims.reduce((n, c) => n + c.approved, 0);
    const received = sample.invoices
      .flatMap((i) => i.payments)
      .filter((p) => p.payer === 'Insurer')
      .reduce((n, p) => n + p.amount, 0);
    const expected = [requested, approved, received, approved - received].map((n) => i18n.money(n));
    expect(summary()).toEqual(expected);
    expect(page().querySelectorAll('tbody tr')).toHaveLength(12);
    const last = Math.ceil(sample.claims.length / 12);
    page()
      .querySelector<HTMLButtonElement>('[aria-label="Go to page ' + last + '"]')!
      .click();
    await settle();
    expect(page().querySelectorAll('tbody tr')).toHaveLength(
      sample.claims.length - 12 * (last - 1),
    );
    expect(summary()).toEqual(expected);
    tabs()[2].click();
    await settle();
    expect(page().querySelector('[aria-current="page"]')?.textContent.trim()).toBe('1');
    expect(summary()[3]).toBe(expected[3]);
    expect(page().querySelectorAll('tbody td.due')).toHaveLength(12);
    field(page().querySelector<HTMLSelectElement>('.more-states')!, 'Rejected');
    await settle();
    const rejected = sample.claims.filter((c) => c.status === 'Rejected').length;
    expect(page().querySelector('.more-states option:checked')?.textContent).toContain(
      '(' + rejected + ')',
    );
    expect(summary().slice(1)).toEqual(['0', '0', '0']);
    expect(page().querySelector('tbody .badge')?.textContent).toContain('Rejected');
    tabs()[3].click();
    await settle();
    expect(page().querySelector<HTMLSelectElement>('.more-states')!.value).toBe('');
    expect(page().querySelector('.rate')?.textContent).toContain('100%');
    expect(summary()[3]).toBe('0');
  });
  it('separates partial receipts and approved balances for two insurers on the same invoice', async () => {
    const sample = createSampleClinic(store.today());
    await store.mutate(() => sample);
    const id = 'INV-0248';
    const [a, b] = sample.claims.filter((c) => c.invoiceId === id);
    await store.saveClaim({ ...b, status: 'Partially Approved', approved: 10000 });
    await store.recordPayment(id, {
      method: 'Cash',
      payer: 'Insurer',
      amount: 7500,
      date: store.today(),
      claimId: a.id,
    });
    await go('/insurance');
    const summary = () =>
      [...page().querySelectorAll('.summary dd:not(.rate) > bdi')].map((el) => el.textContent);
    field(page().querySelector<HTMLInputElement>('[aria-label="Search claims"]')!, 'inv-٠٢٤٨');
    await settle();
    expect(page().querySelectorAll('tbody tr')).toHaveLength(2);
    expect(summary()).toEqual(['50', '30', '7.5', '22.5']);
    expect(page().querySelector('.rate')?.textContent).toContain('25%');
    const company = page().querySelector<HTMLSelectElement>('.pickers select')!;
    field(company, a.provider);
    await settle();
    expect(summary()).toEqual(['20', '20', '7.5', '12.5']);
    expect(page().querySelector('tbody td.due')?.textContent).toBe('12.5');
    expect(page().querySelector('tbody a[href="/billing/INV-0248"]')).toBeTruthy();
    field(company, b.provider);
    await settle();
    expect(summary()).toEqual(['30', '10', '0', '10']);
    expect(page().querySelector('tbody')?.textContent).toContain(b.id);
    expect(page().querySelector('.rate')?.textContent).toContain('0%');
  });
  it('uses invoice dates for claims and handles invalid, empty and cleared ranges', async () => {
    const day = '2026-12-29';
    await store.mutate(() => createSampleClinic(day));
    await go('/insurance');
    field(page().querySelector<HTMLSelectElement>('[aria-label="Invoice date"]')!, 'Custom range');
    await settle();
    const [start, end] = page().querySelectorAll<HTMLInputElement>('.range input');
    function date(input: HTMLInputElement, value: string) {
      input.value = value;
      input.dispatchEvent(new Event('change'));
      app.detectChanges();
    }
    date(start, day);
    date(end, day);
    expect(page().querySelector('tbody')?.textContent).toContain('INV-0248');
    expect(page().querySelector('tbody')?.textContent).not.toContain('INV-0610');
    date(start, '2026-12-30');
    expect(page().querySelector('[role="alert"]')).toBeTruthy();
    expect(page().querySelector('table')).toBeNull();
    date(end, '2026-12-30');
    expect(page().querySelector('.empty')).toBeTruthy();
    expect(page().querySelector('.rate')).toBeNull();
    await click('Clear filters');
    expect(page().querySelector('.range')).toBeNull();
    expect(page().querySelectorAll('tbody tr')).toHaveLength(12);
  });
  it('keeps policy and provider searches independent', async () => {
    await store.mutate(() => createSampleClinic(store.today()));
    await go('/insurance');
    await click('Policies');
    const search = () => page().querySelector<HTMLInputElement>('ui-record-tools input')!;
    field(search(), 'POL-٦٤٠٢');
    expect(page().querySelectorAll('tbody tr')).toHaveLength(1);
    expect(page().querySelector('tbody')?.textContent).toContain('POL-6402');
    await click('Providers');
    expect(search().value).toBe('');
    field(search(), 'Cedar');
    expect(page().querySelectorAll('tbody tr')).toHaveLength(1);
    expect(page().querySelector('tbody')?.textContent).toContain('Cedar Assurance');
    await click('Policies');
    expect(search().value).toBe('POL-٦٤٠٢');
  });
  it('keeps the inventory summary over all matching pages and updates it across stock filters', async () => {
    const base = store.data().inventory[0];
    const inventory = Array.from({ length: 13 }, (_, index) => ({
      ...base,
      id: 'MAT-' + index,
      batch: 'Batch-' + index,
      category: index === 0 ? 'Other' : 'PPE',
      supplier: index < 11 ? 'North' : 'South',
      minimum: 1,
      onHand: index === 0 ? 0 : index === 12 ? 1 : 2,
      unitCost: 1000,
      valueFils: index === 12 ? 1001 : undefined,
      expiry: shiftDay(store.today(), index < 2 ? -1 : index === 12 ? 30 : 31),
    }));
    await store.mutate((data) => ({ ...data, inventory }));
    await go('/inventory');
    const summary = () =>
      [...page().querySelectorAll('.summary dd:not(.rate) > bdi')].map((el) => el.textContent);
    const rows = () => page().querySelectorAll<HTMLTableRowElement>('.materials tbody tr');
    const tabs = () => page().querySelectorAll<HTMLButtonElement>('ui-list-filters button');
    expect(summary()).toEqual(['23.001', '2', '1', '1']);
    expect(rows()).toHaveLength(12);
    page().querySelector<HTMLButtonElement>('[aria-label="Next"]')!.click();
    await settle();
    expect(rows()).toHaveLength(1);
    expect(summary()).toEqual(['23.001', '2', '1', '1']);
    tabs()[3].click();
    await settle();
    expect(rows()).toHaveLength(2);
    expect(summary()).toEqual(['3.001', '1', '1', '1']);
    expect(page().querySelector<HTMLTimeElement>('time.expired')?.title).toBe('Expired');
    expect(page().querySelector<HTMLTimeElement>('time.warn')?.title).toBe('Expiring soon');
    field(page().querySelector<HTMLSelectElement>('[aria-label="Supplier"]')!, 'South');
    await settle();
    expect(summary()).toEqual(['1.001', '1', '1', '0']);
    field(page().querySelector<HTMLSelectElement>('[aria-label="Category"]')!, 'Other');
    await settle();
    expect(summary()).toEqual(['0', '0', '0', '0']);
    expect(page().querySelector('.summary .rate')).toBeNull();
    expect(page().querySelector('.empty')?.getAttribute('colspan')).toBe('10');
    await click('Clear filters');
    expect(summary()).toEqual(['23.001', '2', '1', '1']);
  });
  it('aligns material fields and keeps Arabic stock links and batch searches usable', async () => {
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    await go('/inventory?filter=low');
    const tabs = () => page().querySelectorAll<HTMLButtonElement>('ui-list-filters button');
    expect(tabs()[2].getAttribute('aria-pressed')).toBe('true');
    expect(page().querySelector('.summary .rate')?.textContent).toBe(i18n.percent(100));
    tabs()[0].click();
    await settle();
    field(page().querySelector<HTMLInputElement>('ui-list-filters input')!, 'B-٦١٤');
    await settle();
    expect(page().querySelectorAll('.materials tbody tr')).toHaveLength(1);
    const row = page().querySelector<HTMLTableRowElement>('.materials tbody tr')!;
    expect(row.cells.length).toBe(10);
    expect(row.cells[2].textContent).toContain('B-614');
    expect(row.cells[4].textContent).toContain('10');
    expect(row.cells[5].textContent?.trim()).toBe('4');
    expect(row.cells[8].querySelector('time')?.title).toBe('قريب من انتهاء الصلاحية');
    expect(page().querySelector('.summary dd > bdi')?.textContent).toBe('80');
    await click('Etching gel', row);
    expect(page().querySelector('ui-dialog')).toBeTruthy();
  });
  it('translates received goods separately from the received amount in Arabic', async () => {
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    await store.mutate(() => createSampleClinic(store.today()));
    await go('/inventory/purchases');
    field(page().querySelectorAll<HTMLSelectElement>('ui-record-tools select')[1], 'Received');
    await settle();
    const receipts = [...page().querySelectorAll('tbody tr td:last-child')];
    expect(receipts.length).toBeGreaterThan(0);
    for (const cell of receipts) expect(cell.textContent).toContain('تم الاستلام');
    expect(i18n.t('Received')).toBe('المبلغ المقبوض');
  });
  it('prepares an editable Arabic WhatsApp reminder and opens only the reviewed message', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    store.switchProfile('dina');
    const v = store.visits().find((row) => row.id === 'A-3-7')!;
    const patient = store.patient(v.patientId)!;
    await go('/appointments?visit=' + v.id);
    const editor = page().querySelector('appointment-editor')!;
    await click('إرسال تذكير عبر واتساب', editor);
    const preview = editor.querySelector('appointment-reminder')!;
    const phone = preview.querySelector<HTMLInputElement>('input[type="tel"]')!;
    const message = preview.querySelector('textarea')!;
    expect(phone.value).toBe(patient.phone.replace(/\s/g, ''));
    expect(message.value).toContain(i18n.date(v.date, 'long'));
    expect(message.value).toContain('01:00 PM');
    expect(message.value).not.toMatch(/[٠-٩۰-۹]|13:00|:\d\d:/);
    expect(message.value).not.toContain(patient.name);
    expect(message.value).not.toContain(v.patientId);
    field(phone, '07');
    expect(preview.querySelector<HTMLButtonElement>('.send')!.disabled).toBe(true);
    // Reserved North American fictional number, entered with Arabic digits.
    field(phone, '+١ ٢٠٢ ٥٥٥-٠١٠٠');
    field(message, '  ');
    expect(preview.querySelector<HTMLButtonElement>('.send')!.disabled).toBe(true);
    const edited = 'تأكيد الموعد؟\nA & B + 50% #1';
    field(message, edited);
    expect(open).not.toHaveBeenCalled();
    await click('فتح واتساب', preview);
    expect(open).toHaveBeenCalledExactlyOnceWith(
      'https://wa.me/12025550100?text=' + encodeURIComponent(edited),
      '_blank',
      'noopener,noreferrer',
    );
    expect(store.patient(v.patientId)).toEqual(patient);
    expect(store.visits().find((a) => a.id === v.id)).toEqual(v);
    expect(editor.querySelector('appointment-reminder')).toBeNull();
    field(editor.querySelector<HTMLTextAreaElement>('[formControlName="notes"]')!, 'notes');
    expect(editor.querySelector<HTMLButtonElement>('.remind')!.disabled).toBe(true);
  });
  it('prevents sending a stale reminder and separates it from the new booking workflow', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const v = store.visits().find((row) => row.id === 'A-3-2')!;
    await go('/appointments?date=' + v.date);
    await click('Agenda');
    const row = [...page().querySelectorAll('visit-list article')].find((a) =>
      a.textContent.includes(store.patientName(v.patientId)),
    )!;
    await click('WhatsApp', row);
    expect(
      row.querySelector<HTMLTextAreaElement>('appointment-reminder textarea')?.value,
    ).toContain('11:00 AM');
    await store.mutate((s) => ({
      ...s,
      appointments: s.appointments.map((a) =>
        a.id === v.id ? { ...a, status: AppointmentStatus.Cancelled } : a,
      ),
    }));
    await settle();
    expect(row.querySelector('appointment-reminder [role="alert"]')?.textContent).toContain(
      'Reopen the appointment',
    );
    expect(row.querySelector('.send')).toBeNull();
    expect(row.querySelector('.remind')).toBeNull();
    expect(open).not.toHaveBeenCalled();
    await go('/appointments?new=1');
    expect(page().querySelector('appointment-editor .remind')).toBeNull();
  });
  it('can enter a one-time number from the patient file and stops if the contact changes', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const v = store.visits().find((row) => row.id === 'A-3-0')!;
    const setPhone = (phone: string) =>
      store.mutate((s) => ({
        ...s,
        patients: s.patients.map((p) => (p.id === v.patientId ? { ...p, phone } : p)),
      }));
    await setPhone('');
    await go('/patients/' + v.patientId + '?section=appointments');
    await click('WhatsApp');
    const preview = page().querySelector('appointment-reminder')!;
    expect(preview.querySelector<HTMLButtonElement>('.send')!.disabled).toBe(true);
    field(preview.querySelector<HTMLInputElement>('input[type="tel"]')!, '+962700000000');
    expect(preview.querySelector<HTMLButtonElement>('.send')!.disabled).toBe(false);
    expect(store.patient(v.patientId)!.phone).toBe('');
    await setPhone('0790000001');
    await settle();
    expect(preview.querySelector('.send')).toBeNull();
    expect(preview.querySelector('[role="alert"]')).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
  });
  it('registers a patient without a dentist and saves a material allergy using numeric selections', async () => {
    await go('/patients?new=1');
    const editor = page().querySelector('patient-editor')!;
    expect(editor.querySelector('[formControlName="dentistId"]')).toBeNull();
    setName(editor, 'Test', 'Patient', 'V2');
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
    expect(p).toMatchObject({
      firstName: 'Test',
      middleName: 'Patient',
      lastName: 'V2',
      name: 'Test Patient V2',
    });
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
  it('registers several history types and records quick notes in the same history', async () => {
    await go('/patients?new=1');
    const editor = page().querySelector('patient-editor')!;
    setName(editor, 'History', 'test', 'patient');
    field(editor.querySelector<HTMLInputElement>('[formControlName="phone"]')!, '0770000000');
    for (const [type, description] of [
      [1, 'Example disease'],
      [2, 'Example medication'],
    ] as const) {
      await click('Add history entry', editor);
      const dialog = editor.querySelector('patient-medical-history ui-dialog')!;
      dialog.querySelectorAll<HTMLInputElement>('input[type=radio]')[type - 1].click();
      field(dialog.querySelector('textarea')!, description);
      await click('Save entry', dialog);
    }
    expect(editor.querySelectorAll('patient-medical-history article')).toHaveLength(2);
    await click('Register patient', editor);
    const id = store.data().patients[0].id;
    expect(
      store
        .medicalHistoryFor(id)
        .map((e) => e.type)
        .sort(),
    ).toEqual([1, 2]);
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelector('h1')?.textContent).toContain('History test');
    });
    await click('Add note');
    field(page().querySelector<HTMLTextAreaElement>('textarea[name=note]')!, 'Quick entry');
    await click('Save note');
    expect(store.medicalHistoryFor(id)[0]).toMatchObject({ type: 4, description: 'Quick entry' });
    expect(store.medicalHistoryFor(id)[0]).not.toHaveProperty('author');
    const timelineNote = [...page().querySelectorAll('.note-list li')].find((item) =>
      item.textContent.includes('Quick entry'),
    )!;
    expect(timelineNote.querySelector('small')).toBeNull();
    expect(timelineNote.textContent).not.toContain(store.profile().name);
    expect(store.data().notes).toEqual([]);
    await click('Medical history', page().querySelector('.tabs')!);
    const history = page().querySelector('patient-medical-history')!;
    expect(history.querySelectorAll('article')).toHaveLength(3);
    const filter = history.querySelector('select')!;
    field(filter, filter.options[4].value);
    await settle();
    expect(history.querySelectorAll('article')).toHaveLength(1);
    expect(history.textContent).toContain('Quick entry');
  });
  it('shows the description with its Arabic type and status without author or creation date', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    await go('/patients/P-1042?section=history');
    const history = page().querySelector('patient-medical-history')!;
    expect(history.textContent).toContain('التاريخ الطبي');
    await click('إضافة سجل طبي', history);
    const dialog = history.querySelector('ui-dialog')!;
    await click('حفظ السجل', dialog);
    expect(dialog.querySelector('[role=alert]')).toBeTruthy();
    expect([...dialog.querySelectorAll('.choices label')].map((o) => o.textContent.trim())).toEqual(
      ['مرض', 'دواء', 'عملية جراحية', 'ملاحظة سريرية', 'أخرى'],
    );
    dialog.querySelectorAll<HTMLInputElement>('input[type=radio]')[2].click();
    field(dialog.querySelector('textarea')!, 'Example text وصف تجريبي');
    await click('حفظ السجل', dialog);
    const row = history.querySelector('article')!;
    expect(row.textContent).toContain('وصف تجريبي');
    expect(row.querySelector('p bdi')?.textContent).toContain('Example text');
    expect(history.textContent).not.toContain('تاريخ التسجيل');
    expect(history.textContent).not.toContain('Dr. Lina Saleh');
    expect(history.textContent).not.toContain(store.profile().name);
    expect(history.textContent).not.toMatch(/\d{1,2}:\d{2}/);
    expect(row.textContent).not.toMatch(/[٠-٩]/);
    await click('تعديل', row);
    history.querySelector<HTMLInputElement>('ui-dialog input[type=checkbox]')!.click();
    await click('حفظ السجل', history);
    expect(history.textContent).toContain('منتهٍ');
    expect(history.textContent).not.toContain('تاريخ الانتهاء');
    expect(store.medicalHistoryFor('P-1042').find((e) => e.type === 3)?.resolvedAt).toBeTruthy();
    await click('تعديل', history.querySelector('article:has(.state.closed)')!);
    expect(history.querySelector('ui-dialog')!.textContent).toContain('تاريخ الانتهاء');
    expect(history.querySelector('ui-dialog')!.textContent).toMatch(
      /(^|[^\d:])\d{2}:\d{2} (AM|PM)/,
    );
    await click('إلغاء', history);
    store.switchProfile('dina');
    await settle();
    expect(page().querySelector('patient-medical-history')).toBeNull();
    expect(page().textContent).not.toContain('وصف تجريبي');
  });
  it('links and unlinks files from both tabs, scopes uploads and resets the picker between patients', async () => {
    const storage = TestBed.inject(ClinicFiles);
    const sample = {
      id: 'f1',
      name: 'x-ray.png',
      patientId: 'P-1042',
      size: 1024,
      date: '2026-12-02',
    };
    const entry = store.medicalHistoryFor(sample.patientId)[0];
    const linked = { ...sample, id: 'f2', name: 'document.txt', historyId: entry.historyId };
    vi.spyOn(storage, 'listPatientFiles').mockImplementation(async (id) =>
      id === sample.patientId ? [sample, linked] : [],
    );
    const relink = vi.spyOn(storage, 'setPatientFileHistory').mockResolvedValue();
    const upload = vi.spyOn(storage, 'uploadPatientFile').mockResolvedValue();
    const files = () => page().querySelector('patient-files')!;
    const attach = async () => {
      const input = files().querySelector<HTMLInputElement>('input[type=file]')!;
      const file = new File(['test'], 'new.txt');
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() => {
        app.detectChanges();
        expect(input.disabled).toBe(false);
      });
      await settle();
      return file;
    };
    await go('/patients/P-1042?section=files');
    expect(files().querySelectorAll('li')).toHaveLength(2);
    const generalFile = await attach();
    expect(upload).toHaveBeenLastCalledWith('P-1042', generalFile, null);
    await click('Link file', files().querySelector('li')!);
    const edit = files().querySelector<HTMLSelectElement>('li select')!;
    field(edit, edit.options[1].value);
    await click('Save changes', files());
    expect(relink).toHaveBeenCalledWith(sample, entry.historyId);
    await click('Medical history', page().querySelector('.tabs')!);
    const attachmentButton = page().querySelector<HTMLButtonElement>('article button.linked')!;
    expect(attachmentButton.textContent).toContain('Attachments');
    expect(attachmentButton.querySelector('.attachment-count')?.textContent.trim()).toBe('1');
    attachmentButton.click();
    await settle();
    expect(page().querySelector('article patient-files')).toBeNull();
    expect(page().querySelector('ui-dialog patient-files')).toBeTruthy();
    expect(page().querySelector('ui-dialog patient-files .panel')).toBeNull();
    expect(files().querySelectorAll('li')).toHaveLength(1);
    expect(files().querySelector('li')!.textContent).toContain('document.txt');
    const linkedFile = await attach();
    expect(upload).toHaveBeenLastCalledWith('P-1042', linkedFile, entry.historyId);
    const existing = files().querySelector('select')!;
    field(existing, existing.options[1].value);
    await click('Link file', files());
    expect(files().querySelectorAll('li')).toHaveLength(2);
    expect(attachmentButton.querySelector('.attachment-count')?.textContent.trim()).toBe('2');
    await click('Change link', files().querySelectorAll('li')[1]);
    const change = files().querySelector<HTMLSelectElement>('li select')!;
    field(change, change.options[0].value);
    await click('Save changes', files());
    expect(relink).toHaveBeenLastCalledWith(linked, null);
    expect(attachmentButton.querySelector('.attachment-count')?.textContent.trim()).toBe('1');
    expect(files().querySelectorAll('li')).toHaveLength(1);
    await go('/patients/P-1042?section=files');
    const picker = files().querySelector('select')!;
    field(picker, picker.options[1].value);
    await go('/patients/P-1043?section=files');
    expect(files().querySelector('select')!.options).toHaveLength(1);
    expect(files().textContent).not.toContain('document.txt');
    const otherFile = await attach();
    expect(upload).toHaveBeenLastCalledWith('P-1043', otherFile, null);
  });
  it('issues one 100 JOD invoice, opens two policy claims and receives each insurer payment separately', async () => {
    const input = (selector: string) => page().querySelector<HTMLInputElement>(selector)!;
    const select = (selector: string) => page().querySelector<HTMLSelectElement>(selector)!;
    await go('/billing?new=1');
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelector('invoice-editor')).toBeTruthy();
    });
    const editor = page().querySelector('invoice-editor')!;
    const maya = [...editor.querySelectorAll<HTMLButtonElement>('ui-patient-picker button')].find(
      (b) => b.textContent.includes('P-1042'),
    )!;
    maya.click();
    await settle();
    const procedure = input('procedure-editor input[type="text"]');
    expect(procedure.list).toBeNull();
    field(procedure, 'Custom cleaning and polish');
    field(input('procedure-editor input[step=".001"]'), '120');
    field(input('input[name=discount]'), '20');
    field(select('insurance-split select[name=policy-0]'), 'POL-6402');
    await settle();
    field(input('insurance-split input[name=insurance]'), '20');
    await click('+ Add another policy');
    field(input('insurance-split input[name=insurance-1]'), '30');
    await settle();
    expect(
      [...editor.querySelectorAll('.split-summary bdi')].map((b) => b.textContent.trim()),
    ).toEqual(['100 JOD', '50 JOD', '50 JOD']);
    await click('Set doctor commission');
    field(select('[formControlName=doctorId]'), 'lina');
    field(input('[formControlName=percent]'), '10');
    await click('Review');
    await click('Issue invoice');
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelectorAll('.insurer-breakdown tbody tr')).toHaveLength(2);
    });
    const invoice = store.invoices().find((i) => i.coverage?.length === 2)!;
    expect(invoice.items[0].label).toBe('Custom cleaning and polish');
    const id = invoice.id;
    const findClaim = (policyId: string) =>
      store.data().claims.find((c) => c.invoiceId === id && c.policyId === policyId)!;
    for (const [policy, amount] of [
      ['POL-6402', '20'],
      ['POL-6407', '30'],
    ]) {
      const href = page()
        .querySelector<HTMLAnchorElement>('.insurer-breakdown a[href*="' + policy + '"]')!
        .getAttribute('href')!;
      await go(href);
      expect(select('[formControlName=policyId]').value).toBe(policy);
      expect(input('[formControlName=requested]').value).toBe(amount);
      field(input('[formControlName=approved]'), amount);
      field(select('[formControlName=status]'), 'Approved');
      await click('Save claim');
      expect(findClaim(policy)?.approved).toBe(Number(amount) * 1000);
      await go('/billing/' + id);
    }
    await click('Record payment');
    field(select('select[name=payer]'), 'Insurer');
    await settle();
    field(select('select[name=claim]'), findClaim('POL-6407').id);
    await settle();
    expect(input('input[name=amount]').value).toBe('30');
    await click('Save payment');
    await vi.waitFor(() => {
      app.detectChanges();
      expect(input('input[name=amount]')).toBeNull();
    });
    expect(findClaim('POL-6407').status).toBe('Paid');
    expect(findClaim('POL-6402').status).toBe('Approved');
    expect(page().textContent).toContain('Cedar Assurance');
    await click('Record insurer payment');
    expect(input('input[name=amount]').value).toBe('20');
    await click('Save payment');
    await vi.waitFor(() => {
      app.detectChanges();
      expect(input('input[name=amount]')).toBeNull();
    });
    expect(findClaim('POL-6402').status).toBe('Paid');
    await click('Record payment');
    expect(input('input[name=amount]').value).toBe('50');
  });
  it('lets an Arabic user add a second policy to a partially paid invoice and routes a new claim to that policy', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    const invoice = () => store.invoices().find((i) => i.id === 'INV-0248')!;
    await go('/billing/INV-0248');
    page().querySelector<HTMLButtonElement>('.two-col .toolbar button')!.click();
    await settle();
    const split = page().querySelector('insurance-split')!;
    expect(split.textContent).toContain('توزيع التأمين');
    await click('+ إضافة تأمين آخر', split);
    field(split.querySelector<HTMLInputElement>('input[name=insurance-1]')!, '30');
    await settle();
    page().querySelector<HTMLButtonElement>('ui-dialog .form-actions .primary')!.click();
    await vi.waitFor(() => {
      app.detectChanges();
      expect(invoice().coverage).toHaveLength(2);
    });
    expect(invoice().insurerShare).toBe(70000);
    expect(invoice().payments[0].amount).toBe(30000);
    await go('/insurance');
    page().querySelector<HTMLButtonElement>('.page-heading .primary')!.click();
    await settle();
    field(page().querySelector<HTMLSelectElement>('[formControlName=invoiceId]')!, 'INV-0248');
    await settle();
    const choice = page().querySelector<HTMLSelectElement>('[formControlName=policyId]')!;
    expect(choice.value).toBe('POL-6407');
    expect([...choice.options].map((option) => option.value)).not.toContain('POL-6402');
    expect(page().querySelector<HTMLInputElement>('[formControlName=requested]')!.value).toBe('30');
  });
  it('adds an insurer in the Arabic split dialog even without policies and retains the first paid claim', async () => {
    const input = (selector: string) => page().querySelector<HTMLInputElement>(selector)!;
    const patientId = 'P-1100';
    expect(store.data().policies.some((p) => p.patientId === patientId)).toBe(false);
    const id = await store.issueInvoice({
      id: '',
      patientId,
      date: store.today(),
      planId: null,
      items: [{ label: 'Care', fee: 7335000, tooth: null }],
      discount: 0,
      insurerShare: 150000,
      payments: [],
      doctorCommission: { doctorId: 'lina', percent: 10, standaloneCompleted: false },
    });
    await store.saveClaim({
      id: '',
      invoiceId: id,
      provider: 'Company A',
      member: 'A-1',
      requested: 150000,
      approved: 50000,
      status: 'Partially Approved',
    });
    await store.recordPayment(id, {
      payer: 'Insurer',
      method: 'Card',
      date: store.today(),
      amount: 50000,
    });
    const originalClaim = store.data().claims.find((c) => c.invoiceId === id)!;
    const invoice = () => store.invoices().find((i) => i.id === id)!;
    const receipts = invoice().payments;
    expect(originalClaim.status).toBe('Paid');
    await TestBed.inject(LanguageService).setLanguage('ar');
    await go('/billing/' + id);
    await click('تعديل حصة التأمين');
    const split = page().querySelector('insurance-split')!;
    expect(split.textContent).toContain('Company A');
    expect(split.textContent).toContain('A-1');
    expect(input('input[name=insurance]').value).toBe('150');
    await click('+ إضافة تأمين آخر', split);
    expect(split.textContent).toContain('أدخل اسم شركة التأمين');
    field(input('input[name=provider-1]'), 'Company B');
    field(input('input[name=member-1]'), 'B-2');
    field(input('input[name=insurance-1]'), '30');
    await settle();
    expect(split.querySelector('.split-summary')).toBeTruthy();
    page().querySelector<HTMLButtonElement>('ui-dialog .form-actions .primary')!.click();
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelectorAll('.insurer-breakdown tbody tr')).toHaveLength(2);
    });
    expect(invoice().coverage).toEqual([
      { policyId: '', provider: 'Company A', member: 'A-1', amount: 150000 },
      { policyId: '', provider: 'Company B', member: 'B-2', amount: 2200500, percent: 30 },
    ]);
    expect(invoice().insurerShare).toBe(2350500);
    expect(invoice().payments).toEqual(receipts);
    const links = () => [
      ...page().querySelectorAll<HTMLAnchorElement>('.insurer-breakdown tbody a'),
    ];
    const target = links()[1].getAttribute('href')!;
    expect(target).not.toContain('B-2');
    await go(target);
    expect(input('[formControlName=provider]').value).toBe('Company B');
    expect(input('[formControlName=member]').value).toBe('B-2');
    expect(input('[formControlName=requested]').value).toBe('2200.5');
    page().querySelector<HTMLButtonElement>('ui-dialog .form-actions .primary')!.click();
    await settle();
    const claims = store.data().claims.filter((c) => c.invoiceId === id);
    expect(claims).toHaveLength(2);
    expect(claims[0].policyId).toBeFalsy();
    expect(claims[0].provider).toBe('Company B');
    expect(claims[1]).toEqual(originalClaim);
    await go('/billing/' + id);
    expect(links()[0].getAttribute('href')).toContain(originalClaim.id);
    expect(links()[1].getAttribute('href')).toContain(claims[0].id);
    await click('+ إضافة تأمين آخر', page().querySelector('.insurer-breakdown')!);
    expect(page().querySelectorAll('insurance-split .split-row')).toHaveLength(3);
    expect(page().querySelectorAll('insurance-split .existing-company')).toHaveLength(2);
    expect(input('input[name=provider-2]').value).toBe('');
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
    expect(editor.querySelector('session-procedures')).toBeNull();
    expect(editor.textContent).not.toContain('Crown placement');
    field(editor.querySelector<HTMLSelectElement>('[formControlName="start"] .hour')!, '8');
    await click('Book appointment', editor);
    const visit = store.visits().find((v) => v.planId === 'PL-0103' && v.start === '08:00')!;
    expect(visit.procedureIds).toBeUndefined();
    expect(visit.planId).toBe('PL-0103');
    expect(page().querySelectorAll('.lane')).toHaveLength(3);
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelector('appointment-editor')).toBeNull();
    });
    await settle();
    await click('Agenda');
    await click('Patient in', page().querySelector('visit-list article')!);
    expect(store.running()[0].id).toBe(visit.id);
    await click('Patient out', page().querySelector('.live-strip')!);
    const panel = () => page().querySelector('session-finish')!;
    expect(panel().textContent).toContain('Procedures completed in this session');
    expect(panel().querySelector('.exit-time bdi')?.textContent).toMatch(/^\d{2}:\d{2} (AM|PM)$/);
    expect(
      [...panel().querySelectorAll<HTMLInputElement>('input[type=checkbox]')].map((x) => x.checked),
    ).toEqual([false, false]);
    await click('Cancel', panel());
    expect(store.running()[0].id).toBe(visit.id);
    const exitedBy = Date.now();
    await click('Patient out', page().querySelector('.live-strip')!);
    const opened = Date.now();
    panel().querySelectorAll<HTMLInputElement>('input[type=checkbox]')[1].click();
    field(panel().querySelector('textarea')!, 'Preparation still in progress');
    await click('Save and finish session', panel());
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelector('session-finish')).toBeNull();
    });
    const updated = store.visits().find((v) => v.id === visit.id)!;
    expect(Date.parse(updated.actualEnd!)).toBeGreaterThanOrEqual(exitedBy);
    expect(Date.parse(updated.actualEnd!)).toBeLessThanOrEqual(opened);
    const plan = store.plans().find((p) => p.id === visit.planId)!;
    expect(plan.status).toBe(PlanStatus.InProgress);
    expect(plan.procedures[0].status).toBe('Planned');
    expect(plan.procedures[0].completedSessionId).toBeUndefined();
    expect(plan.procedures[1].status).toBe('Completed');
    expect(plan.procedures[1].completedSessionId).toBe(plan.sessions[0].id);
    await go('/plans?plan=PL-0103');
    expect(page().querySelector('.plan-sessions')?.textContent).toContain(
      'Preparation still in progress',
    );
    expect(page().querySelector('.plan-sessions')?.textContent).toContain('Crown placement');
    expect(page().querySelector('.session-heading .elapsed')?.textContent).toContain(
      'Actual duration',
    );
    await click('Details', page().querySelector('.session-history')!);
    expect(page().querySelector('.session-info:not(.folded) ui-visit-time')?.textContent).toContain(
      'Entry',
    );
    expect(store.plans().find((p) => p.id === visit.planId)?.sessions).toHaveLength(1);
  });
  it('combines plan status, dentist and search filters without losing counts or hiding the reset', async () => {
    await go('/plans');
    const list = page().querySelector('plan-list')!;
    const marks = [...list.querySelectorAll('.states button ui-icon')];
    expect(marks.map((icon) => icon.querySelector('use')?.getAttribute('href'))).toEqual([
      'clinic-marks.svg#layers',
      'clinic-marks.svg#clock',
      'clinic-marks.svg#check-ring',
      'clinic-marks.svg#x-ring',
    ]);
    expect(marks.every((icon) => icon.getAttribute('aria-hidden') === 'true')).toBe(true);
    const counts = () => [...list.querySelectorAll('.states bdi')].map((el) => el.textContent);
    const rows = () => list.querySelectorAll('tbody tr');
    expect(counts()).toEqual(['3', '2', '1', '0']);
    list.querySelectorAll('button')[1].click();
    await settle();
    expect(rows()).toHaveLength(2);
    expect(counts()).toEqual(['3', '2', '1', '0']);
    field(list.querySelector('select')!, 'omar');
    await settle();
    expect(rows()).toHaveLength(1);
    expect(counts()).toEqual(['1', '1', '0', '0']);
    expect(rows()[0].querySelector('.person')?.getAttribute('href')).toBe('/patients/P-1043');
    field(list.querySelector('input')!, 'PL-٠١٠٢');
    await settle();
    expect(rows()).toHaveLength(0);
    await click('Clear filters', list);
    expect(rows()).toHaveLength(3);
    field(list.querySelector('input')!, 'PL-٠١٠٢');
    await settle();
    expect(counts()).toEqual(['1', '0', '1', '0']);
    expect(rows()[0].textContent).toContain('Restorative care');
    expect(rows()[0].querySelector('progress')?.value).toBe(2);
    await click('Restorative care', list);
    expect(page().querySelector('.plan-meta')?.textContent).toContain('PL-0102');
  });
  it('shows completed procedures separately from sessions and navigates directly to the Arabic session log', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    const sample = createSampleClinic(store.today());
    const crown = sample.plans.find((p) => p.id === 'PL-0103')!;
    const fitted = sample.plans.find((p) => p.id === 'PL-0109')!;
    const cancelled = sample.plans.find((p) => p.status === PlanStatus.Cancelled)!;
    crown.procedures.push({
      label: 'Cancelled procedure',
      status: 'Cancelled',
      fee: 0,
      tooth: null,
    });
    await store.mutate((data) => ({ ...data, plans: [crown, fitted, cancelled] }));
    await go('/plans');
    const [first, second, last] = page().querySelectorAll('plan-list tbody tr');
    expect(first.querySelector('progress')?.value).toBe(1);
    expect(first.querySelector('progress')?.max).toBe(2);
    expect(last.querySelector('progress')).toBeNull();
    expect(second.querySelector('.sessions')?.textContent.trim()).toBe('1');
    expect(second.querySelector('.sessions')?.getAttribute('aria-label')).toContain('عرض الجلسات');
    expect(second.textContent).not.toContain('عرض الجلسات');
    expect(second.textContent).not.toMatch(/[٠-٩۰-۹]/);
    second.querySelector<HTMLButtonElement>('.sessions')!.click();
    await settle();
    expect(page().querySelector('.plan-meta')?.textContent).toContain('PL-0109');
    expect(document.activeElement).toBe(page().querySelector('.session-title'));
    expect(page().querySelectorAll('.session-history li')).toHaveLength(2);
  });
  it('keeps Arabic treatment outcomes visible and expands timing for just the selected session', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    const sample = createSampleClinic(store.today());
    const id = 'PL-0102';
    const plan = sample.plans.find((p) => p.id === id)!;
    plan.sessions[1].author = 'Salma Ali';
    await store.mutate((data) => ({
      ...data,
      plans: [plan],
      appointments: sample.appointments.filter((v) => v.planId === id),
    }));
    await go('/plans?plan=' + id);
    const rows = page().querySelectorAll('.session-history li');
    expect(rows).toHaveLength(2);
    const [latest, earlier] = rows;
    const details = latest.querySelector('.session-info')!;
    const toggle = latest.querySelector('.session-toggle')!;
    expect(toggle.getAttribute('aria-controls')).toBe(details.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(details.classList.contains('folded')).toBe(true);
    expect(latest.querySelector('.session-heading')?.textContent).toContain('36 دقيقة');
    expect(latest.querySelector('.session-heading')?.textContent).not.toContain('AM');
    expect(latest.querySelector('.session-procedure')?.textContent).toContain('Composite filling');
    expect(latest.querySelector('.tooth')?.textContent).toContain('السن 16');
    expect(latest.querySelector('p')?.textContent).toBe('اكتملت الحشوة.');
    expect(earlier.querySelector('.tooth')).toBeNull();
    expect(latest.querySelector('a')?.getAttribute('href')).toContain('visit=A-PL-0102-s2');
    await click('التفاصيل', latest);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(details.classList.contains('folded')).toBe(false);
    expect(details.textContent).toContain('غرفة 1');
    expect(details.textContent).toContain('Dr. Lina Saleh');
    expect(details.textContent).not.toContain('وثّق الجلسة');
    expect([...details.querySelectorAll('.schedule bdi')].map((t) => t.textContent)).toEqual([
      '08:00 AM',
      '08:03 AM',
      '08:39 AM',
    ]);
    await click('التفاصيل', earlier);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(earlier.querySelector('.session-info:not(.folded)')?.textContent).toContain('08:36 AM');
    expect(earlier.querySelector('.session-meta')?.textContent).toContain('Dr. Lina Saleh');
    expect(earlier.querySelector('.session-info > small')?.textContent).toContain('Salma Ali');
    await click('التفاصيل', earlier);
    expect(page().querySelector('.session-info:not(.folded)')).toBeNull();
  });
  it('keeps estimates on procedures and omits the checklist even for a single procedure', async () => {
    await go('/plans?new=1&patient=P-1042');
    const editor = page().querySelector('plan-editor')!;
    field(editor.querySelector<HTMLInputElement>('[formControlName=title]')!, 'Clean Mouth');
    field(editor.querySelector<HTMLSelectElement>('[formControlName=dentistId]')!, 'lina');
    const row = editor.querySelector('.procedure-row')!;
    const procedure = row.querySelector<HTMLInputElement>('input[type="text"]')!;
    expect(procedure.hasAttribute('list')).toBe(false);
    expect(procedure.autocomplete).toBe('off');
    field(procedure, 'تنظيف وتلميع الأسنان');
    field(row.querySelector<HTMLInputElement>('input[max="999"]')!, '4');
    await settle();
    await click('Create plan', editor);
    const plan = store.plans().find((p) => p.title === 'Clean Mouth')!;
    expect(plan.procedures[0]).toMatchObject({
      label: 'تنظيف وتلميع الأسنان',
      expectedSessions: 4,
      tooth: null,
    });
    expect(plan.expectedSessions).toBeUndefined();
    await go('/appointments?new=1&patient=P-1042&plan=' + plan.id);
    expect(page().querySelector('session-procedures')).toBeNull();
  });
  it('shows a single plan history and records a fifth manual session with notes only', async () => {
    const planId = await store.savePlan({
      id: '',
      patientId: 'P-1042',
      dentistId: 'lina',
      date: store.today(),
      status: PlanStatus.InProgress,
      title: 'Two procedures',
      sessions: [],
      procedures: [
        { label: 'Cleaning', tooth: null, fee: 20000, expectedSessions: 4 },
        { label: 'Filling', tooth: 26, fee: 50000, expectedSessions: 2 },
      ],
    });
    const plan = () => store.plans().find((p) => p.id === planId)!;
    const [a, b] = plan().procedures.map((r) => r.id!);
    for (let i = 0; i < 4; i++) await store.recordSession(planId, [a], store.today(), 'note' + i);
    await go('/plans?plan=' + planId);
    const href = page().querySelector('.plan-sessions a')!.getAttribute('href')!;
    expect(href).not.toContain('procedure=');
    await go(href);
    const editor = page().querySelector('appointment-editor')!;
    expect(editor.querySelector('session-procedures')).toBeNull();
    expect(editor.querySelector('button[type=submit]')?.textContent).toContain('Book appointment');
    await go('/plans?plan=' + planId);
    await click('Record an unscheduled session');
    const notes = page().querySelector<HTMLTextAreaElement>('session-finish textarea')!;
    field(notes, 'Extra visit');
    await click('Save session');
    await vi.waitFor(() => {
      app.detectChanges();
      expect(page().querySelector('session-finish')).toBeNull();
    });
    expect(plan().sessions).toHaveLength(5);
    expect(plan().sessions[0].procedureIds).toBeUndefined();
    expect(plan().procedures.every((r) => !r.completedSessionId)).toBe(true);
    const section = page().querySelector('.plan-sessions')!;
    expect(section.textContent).toContain('Extra visit');
    expect(section.textContent).toContain('note3');
    await click('Record an unscheduled session');
    page().querySelectorAll<HTMLInputElement>('session-procedures input')[1].click();
    await click('Save session');
    expect(plan().procedures.find((r) => r.id === b)?.completedSessionId).toBe(
      plan().sessions[0].id,
    );
  });
  it('confirms or cancels a mistaken start from the live strip in Arabic with Latin digits', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    await store.visitClock('A-2-2', 'start');
    await go('/appointments');
    const strip = () => page().querySelector('.live-strip')!;
    expect(strip().textContent).toContain('غرفة 3');
    expect(page().textContent).not.toMatch(/[٠-٩۰-۹]/);
    await click('تراجع عن بدء الجلسة', strip());
    const dialog = () => strip().querySelector('ui-dialog')!;
    expect(dialog().textContent).toContain('قيد الانتظار');
    expect(dialog().textContent).toContain(store.patientName(store.running()[0].patientId));
    expect(dialog().textContent).toMatch(/الدخول\s+\d{2}:\d{2} (AM|PM)/);
    expect(dialog().textContent).not.toMatch(/\d{2}:\d{2}:\d{2}/);
    await click('متابعة الجلسة', dialog());
    expect(store.running()).toHaveLength(1);
    expect(dialog()).toBeNull();
    await click('تراجع عن بدء الجلسة', strip());
    await click('تأكيد التراجع', dialog());
    expect(strip()).toBeNull();
    expect(store.visits().find((v) => v.id === 'A-2-2')?.status).toBe(AppointmentStatus.Pending);
    expect(store.plans().find((p) => p.id === 'PL-0104')?.sessions).toHaveLength(0);
  });
  it('asks for the former status only for entries started before the undo option existed', async () => {
    await store.visitClock('A-2-0', 'start');
    await store.mutate((s) => ({
      ...s,
      appointments: s.appointments.map((v) =>
        v.id === 'A-2-0' ? { ...v, activeEntry: undefined } : v,
      ),
    }));
    await go('/appointments');
    const strip = page().querySelector('.live-strip')!;
    await click('Undo session start', strip);
    const dialog = strip.querySelector('ui-dialog')!;
    field(dialog.querySelector('select')!, 'Pending');
    await click('Confirm undo', dialog);
    expect(store.visits().find((v) => v.id === 'A-2-0')?.status).toBe(AppointmentStatus.Pending);
    expect(store.running()).toHaveLength(0);
  });
  it('lets reception close the clock and the dentist document the same session in Arabic', async () => {
    const plan = () => store.plans().find((p) => p.id === 'PL-0103')!;
    store.switchProfile('dina');
    await TestBed.inject(LanguageService).setLanguage('ar');
    await store.visitClock('A-2-1', 'start');
    await go('/appointments');
    await click('خروج المريض', page().querySelector('.live-strip')!);
    expect(page().querySelector('session-finish')).toBeNull();
    expect(store.running()).toHaveLength(0);
    expect(plan().sessions[0].pendingReview).toBe(true);
    const id = plan().sessions[0].id;
    store.switchProfile('omar');
    await go('/plans?plan=PL-0103');
    await click('توثيق الجلسة');
    const dialog = page().querySelector('session-finish')!;
    expect(dialog.textContent).toContain('الإجراءات التي اكتملت في هذه الجلسة');
    dialog.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    field(dialog.querySelector('textarea')!, 'باقي التلبيسة');
    await click('حفظ الجلسة', dialog);
    expect(plan().sessions).toHaveLength(1);
    expect(plan().sessions[0]).toMatchObject({ id, pendingReview: false, note: 'باقي التلبيسة' });
    expect(plan().procedures[0].completedSessionId).toBe(id);
    expect(plan().procedures[1].completedSessionId).toBeUndefined();
    expect(page().querySelector('.plan-sessions')?.textContent).toContain('باقي التلبيسة');
  });
  it('keeps the dashboard columns aligned across statuses, reminders and clinical permissions', async () => {
    await store.mutate(() => createSampleClinic(store.today()));
    store.now.set(new Date(store.today() + 'T09:30').getTime());
    await go('/overview');
    const rows = () => [...page().querySelectorAll<HTMLTableRowElement>('.schedule tbody tr')];
    expect(rows()).toHaveLength(5);
    for (const row of rows()) {
      expect(row.cells.length).toBe(8);
      expect(row.cells[1].querySelector('.person-link')).toBeTruthy();
      expect(row.cells[2].querySelector('ui-allergy-alert')).toBeTruthy();
      expect(row.cells[4].textContent).toContain('Room');
      expect(row.cells[6].querySelector('ui-badge')).toBeTruthy();
      expect(row.cells[7].querySelector('ui-visit-control .clock')).toBeTruthy();
    }
    expect(rows()[0].cells[7].querySelector('.remind')).toBeNull();
    expect(rows()[1].cells[7].querySelector('.remind')).toBeTruthy();
    const alert = page().querySelector<HTMLAnchorElement>('.schedule .counter')!;
    expect(alert.href).toContain('section=allergies');
    expect(alert.title).toBeTruthy();
    store.switchProfile('dina');
    await settle();
    expect(page().querySelector('.schedule ui-allergy-alert')).toBeNull();
    expect(page().querySelectorAll('.schedule th')).toHaveLength(7);
    expect(rows()[0].cells.length).toBe(7);
    expect(rows()[0].cells[6].querySelector('.clock')).toBeTruthy();
  });
  it('shows whole minutes in the Arabic dashboard for short and half-minute visits', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    const stamp = (time: string) => new Date(store.today() + 'T' + time).toISOString();
    await store.mutate((data) => ({
      ...data,
      appointments: data.appointments.map((v) => {
        if (v.id !== 'A-2-0' && v.id !== 'A-2-1') return v;
        return {
          ...v,
          status: AppointmentStatus.Completed,
          actualStart: stamp('14:44:11'),
          actualEnd: stamp(v.id === 'A-2-0' ? '14:44:14' : '14:44:41'),
        };
      }),
    }));
    await go('/overview');
    const visits = page().querySelectorAll('ui-visit-time');
    expect(visits.length).toBeGreaterThanOrEqual(2);
    expect(visits[0].closest('td')?.classList.contains('session')).toBe(true);
    expect(visits[0].querySelector('.range')?.getAttribute('dir')).toBe('ltr');
    expect([...visits[0].querySelectorAll('.stamp bdi')].map((el) => el.textContent)).toEqual([
      '02:44 PM',
      '02:44 PM',
    ]);
    expect(visits[0].querySelector('.duration bdi')?.textContent).toBe('0 دقيقة');
    expect(visits[1].querySelector('.duration bdi')?.textContent).toBe('1 دقيقة');
  });
  it('shows AM and PM on the dashboard, calendar, shift headers and laboratory history', async () => {
    await go('/overview');
    expect(page().querySelector('.visit-time')?.textContent).toContain('09:00 AM');
    await go('/appointments');
    expect(page().querySelector('.time-column')?.textContent).toContain('12:00 PM');
    expect(page().querySelector('.time-column')?.textContent).toContain('05:00 PM');
    expect(page().querySelector('.day-grid')?.textContent).toContain('04:30 PM');
    await click('By dentist');
    expect(page().querySelector('.cal-head small')?.textContent).toContain('08:00 AM – 06:00 PM');
    await go('/laboratories/orders/LO-0100');
    expect(page().querySelector('.lab-event')?.textContent).toContain('08:00 AM');
  });
  it('shows past visits and durations without opening editing controls, also in Arabic', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    await go('/appointments?history=1');
    expect(page().textContent).toContain('متوسط المدة الفعلية');
    expect(page().querySelector('visit-list')?.textContent).toContain('03:30 PM');
    const times = page().querySelectorAll('visit-list .stamp bdi');
    expect(times.length).toBeGreaterThan(0);
    for (const time of times) expect(time.textContent).toMatch(/^\d{2}:\d{2} (AM|PM)$/);
    expect(page().querySelector('visit-list')?.textContent).not.toMatch(
      /\d+:\d+:\d+|\d+ ث(?:\s|$)/,
    );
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
