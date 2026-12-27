import { AppointmentStatus, VisitType } from '../models';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { ClinicStore } from '../clinic-store';
import { shiftDay } from '../date';
import { AppointmentEditor } from '../../features/appointments/appointment-editor';
import { DentalChart } from '../../features/patients/dental-chart';
import { Dialog } from '../../ui/dialog';
import { LanguageService } from './language';
import { searchText } from './search';

describe('Arabic and English workspaces', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  it('uses the browser language on first visit and restores an explicit choice on reopening', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ar-JO', 'en']);
    const i18n = TestBed.inject(LanguageService);
    await i18n.initialize();
    expect(document.documentElement.dir).toBe('rtl');
    expect(i18n.money(35125)).toBe('35.125');
    expect(i18n.visits(2)).toBe('زيارتان');
    expect(i18n.visits(4)).toBe('4 زيارات');
    expect(i18n.visits(14)).toBe('14 زيارة');
    expect(i18n.date('2026-11-21', 'long')).toContain('السبت');
    await i18n.setLanguage('en');
    TestBed.resetTestingModule();
    const reopened = TestBed.inject(LanguageService);
    await reopened.initialize();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(reopened.money(35125)).toBe('35.125');
  });

  it('uses 0–9 in Arabic amounts, percentages, dates, clocks, room names and translations', async () => {
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    expect(document.documentElement.lang).toContain('nu-latn');
    expect(i18n.number(1234567.5)).toBe('1,234,567.5');
    expect(i18n.money(7335000)).toBe('7,335');
    expect(i18n.percent(30.25).replace(/[\u200e\u200f]/g, '')).toBe('30.25%');
    expect(i18n.time('09:03:59')).toBe('09:03 AM');
    expect(i18n.date('2026-12-26', 'long')).toMatch(/26 .+ 2026/);
    expect(i18n.date('2026-12-26', 'dayMonth')).toContain('26');
    expect(i18n.date('2026-12-26', 'month')).toContain('2026');
    expect(TestBed.inject(ClinicStore).roomName('R2')).toBe('غرفة 2');
    const { arabic } = await import('./arabic');
    expect(Object.values(arabic).join(' ')).not.toMatch(/[٠-٩۰-۹]/);
  });

  it('keeps the selected FDI tooth and anatomical orientation when the interface changes', async () => {
    const fixture = TestBed.createComponent(DentalChart);
    fixture.componentRef.setInput('patientId', 'P-1042');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[aria-label="Tooth 26, Sound"]')!.click();
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    await fixture.whenStable();
    expect(root.querySelector('.odontogram')?.getAttribute('dir')).toBe('ltr');
    expect(root.querySelector('.arch button')?.textContent?.trim()).toBe('18');
    expect(root.querySelector('[aria-pressed="true"][aria-label="السن 26، سليم"]')).toBeTruthy();
    expect(root.textContent).toContain('الضرس الأول، الفك العلوي الأيسر');
    await i18n.setLanguage('en');
    await fixture.whenStable();
    expect(root.querySelector('[aria-pressed="true"][aria-label="Tooth 26, Sound"]')).toBeTruthy();
  });

  it('books from an Arabic form using the original visit type, status and entered notes', async () => {
    // jsdom does not implement the native modal API. Render the real form inside a plain host.
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content />', imports: [] } });
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    const clinic = TestBed.inject(ClinicStore);
    const fixture = TestBed.createComponent(AppointmentEditor);
    fixture.componentRef.setInput('date', shiftDay(clinic.today(), 7));
    fixture.componentRef.setInput('patientId', 'P-1042');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const select = root.querySelector<HTMLSelectElement>('select[formControlName="type"]')!;
    const option = [...select.options].find((item) => item.textContent.trim() === 'علاج')!;
    select.value = option.value;
    select.dispatchEvent(new Event('change'));
    fixture.componentInstance.form.controls.notes.setValue('مراجعة تجريبية');
    await fixture.componentInstance.save();
    expect(clinic.visits().find((visit) => visit.notes === 'مراجعة تجريبية')).toMatchObject({
      patientId: 'P-1042',
      type: VisitType.Treatment,
      status: AppointmentStatus.Confirmed,
      start: '09:00',
    });
  });

  it('matches Arabic and Latin digits and names entered with diacritics', () => {
    expect(searchText('P-١٠٤٢')).toBe(searchText('p-1042'));
    expect(searchText('مَـرْيَم')).toBe(searchText('مريم'));
  });
});
