import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { Dialog } from '../../ui/dialog';

describe('appointment navigation and booking', () => {
  let harness: RouterTestingHarness;
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content />', imports: [] } });
    harness = await RouterTestingHarness.create();
  });

  function changeDate(input: HTMLInputElement, date: string): void {
    input.value = date;
    input.dispatchEvent(new Event('change'));
    harness.detectChanges();
  }

  it('opens booking for the dashboard date and lets staff select a phone match from the keyboard', async () => {
    await harness.navigateByUrl('/overview');
    const dashboard = harness.routeNativeElement!;
    changeDate(
      dashboard.querySelector<HTMLInputElement>('[aria-label="Dashboard date"]')!,
      '2027-03-18',
    );
    const book = dashboard.querySelector<HTMLAnchorElement>(
      '.quick-actions a[href^="/appointments"]',
    )!;
    book.click();
    await harness.fixture.whenStable();
    const editor = harness.routeNativeElement!.querySelector('appointment-editor')!;
    expect(editor.querySelector<HTMLInputElement>('[formControlName="date"]')!.value).toBe(
      '2027-03-18',
    );

    const patient = TestBed.inject(ClinicStore).patients()[12];
    const input = editor.querySelector<HTMLInputElement>('ui-patient-picker input')!;
    input.value = patient.phone.replace(/\s+/g, '-').replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    input.dispatchEvent(new Event('input'));
    harness.detectChanges();
    const matches = editor.querySelectorAll<HTMLButtonElement>('.picker-results button');
    expect(matches).toHaveLength(1);
    expect(matches[0].textContent).toContain(patient.phone);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(matches[0]);
    matches[0].click();
    harness.detectChanges();
    expect(editor.querySelector('.chosen')!.textContent).toContain(patient.id);
  });

  it('keeps the view and dentist when changing the calendar date and recovers from an empty input', async () => {
    await harness.navigateByUrl('/appointments');
    const page = harness.routeNativeElement!;
    const view = [...page.querySelectorAll<HTMLButtonElement>('.seg button')].find(
      (b) => b.textContent.trim() === 'Month',
    )!;
    view.click();
    const dentist = page.querySelector<HTMLSelectElement>('[aria-label="Filter by dentist"]')!;
    const doctorId = dentist.options[1].value;
    dentist.value = doctorId;
    dentist.dispatchEvent(new Event('change'));
    const jump = page.querySelector<HTMLInputElement>('.date-jump input')!;
    changeDate(jump, '2028-02-29');
    expect(page.querySelector('.eyebrow')!.textContent).toContain('February 2028');
    expect(view.getAttribute('aria-pressed')).toBe('true');
    expect(dentist.value).toBe(doctorId);
    changeDate(jump, '');
    expect(jump.value).toBe('2028-02-29');

    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    harness.detectChanges();
    expect(jump.labels![0].textContent).toContain('انتقل إلى تاريخ');
    expect(jump.value).toBe('2028-02-29');
    await i18n.setLanguage('en');
  });

  it('keeps month navigation inside the range of the date input', async () => {
    await harness.navigateByUrl('/appointments');
    const page = harness.routeNativeElement!;
    const month = [...page.querySelectorAll<HTMLButtonElement>('.seg button')].find(
      (b) => b.textContent.trim() === 'Month',
    )!;
    month.click();
    const jump = page.querySelector<HTMLInputElement>('.date-jump input')!;
    for (const [date, direction] of [
      ['0001-01-01', 'Previous'],
      ['9999-12-31', 'Next'],
    ]) {
      changeDate(jump, date);
      const step = page.querySelector<HTMLButtonElement>(`[aria-label="${direction} period"]`)!;
      expect(step.disabled).toBe(true);
      expect(page.querySelectorAll('.day-tile:not(:disabled)').length).toBeGreaterThanOrEqual(31);
    }
  });
});
