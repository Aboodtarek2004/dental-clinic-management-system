import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { provideRouter } from '@angular/router';
import { ClinicStore } from '../core/clinic-store';
import { bookingTime, clockAt, clockParts, formatClock, shiftDay } from '../core/date';
import { LanguageService } from '../core/i18n/language';
import { AppointmentStatus } from '../core/models';
import { AppointmentEditor } from '../features/appointments/appointment-editor';
import { StaffPage } from '../features/operations/staff';
import { Dialog } from './dialog';
import { VisitTime } from './visit-time';

describe('AM/PM clock', () => {
  let store: ClinicStore;
  let i18n: LanguageService;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content />', imports: [] } });
    store = TestBed.inject(ClinicStore);
    i18n = TestBed.inject(LanguageService);
  });
  afterEach(() => {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  const field = (root: Element, part: string) =>
    root.querySelector<HTMLSelectElement>('select.' + part)!;
  function select(el: HTMLSelectElement, value: number) {
    el.value = String(value);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const period = (root: Element) =>
    root.querySelector('button[aria-pressed="true"]')?.textContent?.trim();

  it('round trips every minute of a day without changing stored schedule values', () => {
    for (let i = 0; i < 1440; i++) {
      const raw = clockAt(i);
      const parts = clockParts(raw)!;
      expect(bookingTime(parts.hour, parts.minute, parts.period)).toBe(raw);
      expect(formatClock(raw)).toMatch(/^(0[1-9]|1[012]):[0-5]\d (AM|PM)$/);
    }
  });

  it.each(['ar', 'en'] as const)(
    'uses Latin digits and AM/PM at noon and midnight in %s',
    async (language) => {
      await i18n.setLanguage(language);
      expect(i18n.time('00:00')).toBe('12:00 AM');
      expect(i18n.time('11:59:59')).toBe('11:59 AM');
      expect(i18n.time('12:00:00')).toBe('12:00 PM');
      expect(i18n.time('23:59:59.999')).toBe('11:59 PM');
      expect(i18n.time('2:44:14 pm')).toBe('02:44 PM');
      expect(i18n.time('13:05')).toBe('01:05 PM');
      expect(i18n.time('23:59')).toBe('11:59 PM');
      expect(i18n.time('')).toBe('—');
      const fixture = TestBed.createComponent(VisitTime);
      const visit = {
        ...store.visits()[0],
        actualStart: '2026-12-25T23:55:00',
        actualEnd: '2026-12-26T00:20:30',
        status: AppointmentStatus.Completed,
      };
      fixture.componentRef.setInput('visit', visit);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.stamp')?.textContent).toContain('11:55 PM');
      expect(el.querySelector('.stamp')?.textContent).toContain('12:20 AM');
      expect(el.querySelector('.duration bdi')?.textContent).toBe(
        language === 'ar' ? '26 دقيقة' : '26 min',
      );
      expect(i18n.duration(0)).toBe(language === 'ar' ? '0 دقيقة' : '0 min');
      expect(i18n.duration(60)).toBe(language === 'ar' ? '1 س' : '1h');
      expect(i18n.duration(76)).toBe(language === 'ar' ? '1 س 16 د' : '1h 16m');
      expect(i18n.duration(null)).toBe('—');
    },
  );

  it('updates an ongoing session at half-minute boundaries and stops after check-out', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const start = new Date('2026-12-26T14:44:11.123');
    vi.setSystemTime(start);
    const fixture = TestBed.createComponent(VisitTime);
    const visit = { ...store.visits()[0], actualStart: start.toISOString(), actualEnd: undefined };
    const label = () => {
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('.duration bdi')?.textContent;
    };
    try {
      fixture.componentRef.setInput('visit', visit);
      expect(label()).toBe('0 min');
      vi.advanceTimersByTime(29999);
      expect(label()).toBe('0 min');
      vi.advanceTimersByTime(1);
      expect(label()).toBe('1 min');
      vi.advanceTimersByTime(60000);
      expect(label()).toBe('2 min');
      fixture.componentRef.setInput('visit', {
        ...visit,
        actualEnd: new Date().toISOString(),
        status: AppointmentStatus.Completed,
      });
      expect(label()).toBe('2 min');
      vi.advanceTimersByTime(60000);
      expect(label()).toBe('2 min');
    } finally {
      fixture.destroy();
      vi.useRealTimers();
    }
  });
  it('saves an afternoon booking in Arabic and reopens it with PM selected', async () => {
    await i18n.setLanguage('ar');
    const date = shiftDay(store.today(), 7);
    const fixture = TestBed.createComponent(AppointmentEditor);
    fixture.componentRef.setInput('date', date);
    fixture.componentRef.setInput('patientId', 'P-1042');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const control = root.querySelector('ui-time-input')!;
    expect(control.querySelector('input[type="time"]')).toBeNull();
    expect(field(control, 'hour').options).toHaveLength(12);
    expect(field(control, 'minute').options).toHaveLength(12);
    expect(period(control)).toBe('AM');
    select(field(control, 'hour'), 3);
    select(field(control, 'minute'), 45);
    control.querySelectorAll('button')[1].click();
    await fixture.whenStable();
    expect(period(control)).toBe('PM');
    expect(fixture.componentInstance.form.controls.start.dirty).toBe(true);
    await fixture.componentInstance.save();
    const saved = store.visits().find((v) => v.date === date)!;
    expect(saved.start).toBe('15:45');
    const edit = TestBed.createComponent(AppointmentEditor);
    edit.componentRef.setInput('date', date);
    edit.componentRef.setInput('visit', saved);
    await edit.whenStable();
    const reopened = (edit.nativeElement as HTMLElement).querySelector('ui-time-input')!;
    expect(field(reopened, 'hour').value).toBe('3');
    expect(field(reopened, 'minute').value).toBe('45');
    expect(period(reopened)).toBe('PM');
    expect(edit.componentInstance.form.pristine).toBe(true);
    select(field(reopened, 'hour'), 12);
    expect(edit.componentInstance.form.controls.start.value).toBe('12:45');
    reopened.querySelector('button')!.click();
    expect(edit.componentInstance.form.controls.start.value).toBe('00:45');
    await edit.componentInstance.save();
    const error = edit.componentInstance.error();
    expect(error).toContain('08:00 AM');
    expect(error).toContain('06:00 PM');
    expect(error).not.toContain('18:00');
  });

  it('updates the period on a suggested slot crossing noon and retains preexisting exact minutes', async () => {
    const date = shiftDay(store.today(), 8);
    const visit = {
      ...store.visits().find((v) => v.id === 'A-2-0')!,
      id: 'before-noon',
      date,
      start: '11:45',
      minutes: 30,
    };
    await store.saveAppointment(visit);
    const fixture = TestBed.createComponent(AppointmentEditor);
    fixture.componentRef.setInput('date', date);
    fixture.componentRef.setInput('patientId', visit.patientId);
    fixture.componentRef.setInput('dentistId', visit.dentistId);
    await fixture.whenStable();
    const control = (fixture.nativeElement as HTMLElement).querySelector('ui-time-input')!;
    const start = fixture.componentInstance.form.controls.start;
    start.setValue('11:47');
    await fixture.whenStable();
    expect(field(control, 'minute').value).toBe('47');
    expect(period(control)).toBe('AM');
    fixture.componentInstance.suggest();
    await fixture.whenStable();
    expect(start.value).toBe('12:15');
    expect(field(control, 'hour').value).toBe('12');
    expect(field(control, 'minute').value).toBe('15');
    expect(period(control)).toBe('PM');
  });

  it('edits both shift boundaries without depending on the system clock preference', async () => {
    const fixture = TestBed.createComponent(StaffPage);
    const member = store.data().staff.find((s) => s.id === 'dina')!;
    fixture.componentInstance.open(member);
    fixture.componentInstance.form.controls.middleName.setValue('Sami');
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('input[type=time]')).toBeNull();
    const [start, end] = page.querySelectorAll('ui-time-input');
    expect(period(start)).toBe('AM');
    expect(period(end)).toBe('PM');
    expect(field(end, 'hour').value).toBe('6');
    select(field(start, 'hour'), 12);
    select(field(start, 'minute'), 7);
    select(field(end, 'hour'), 1);
    await fixture.componentInstance.save();
    await fixture.whenStable();
    expect(store.data().staff.find((s) => s.id === member.id)).toMatchObject({
      start: '00:07',
      end: '13:00',
    });
    expect(page.textContent).toContain('12:07 AM – 01:00 PM');
  });
});
