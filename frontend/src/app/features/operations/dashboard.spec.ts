import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { ClinicStore } from '../../core/clinic-store';
import { AccountStore } from '../../core/account-store';
import { LanguageService } from '../../core/i18n/language';
import { accountReportOptions } from '../../core/account-reports';
import { createDemo } from '../../core/seed';
import { AppointmentStatus } from '../../core/models';
import { AppearanceService } from '../../core/appearance';
import { RevenueChart } from '../overview/revenue-chart';
import { trendLine } from '../../ui/charts/trend-plot';
import { activityRange, axis, ring, shares } from '../../ui/charts/plot';
import { comparableRange, movePeriod, reportRange, timeKeys } from './report-period';
import {
  cashActivity,
  appointmentMix,
  clinicTrend,
  visitHours,
  recordedExpenses,
  sessionTime,
} from './report-activity';
import { Reports } from './reports';
import { FinanceOverview } from '../finance/finance-overview';

describe('dashboard figures', () => {
  let i: LanguageService;
  const today = '2028-03-30';
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    i = TestBed.inject(LanguageService);
  });

  it('keeps the cash ledger balanced in both modes and retains actual salaries once', () => {
    const data = createDemo(today);
    data.expensePayments.push({
      id: 'paid',
      expenseId: 'salary',
      date: today,
      amount: 101005,
      method: 'Cash',
      reference: '',
      notes: '',
    });
    const flow = (doctorCommissions: boolean) =>
      cashActivity({ ...data, doctorCommissions }, { start: today, end: today }, 'Day', i);
    const original = flow(true),
      salary = flow(false);
    expect(salary.net).toBe(original.net);
    expect(salary.out).toBe(original.out);
    expect(salary.section.columns).not.toContain('Doctor payments');
    const index = salary.section.columns.indexOf('Operating payments');
    expect(salary.section.rows[0][index]).toBe(116.005);
    expect(salary.totals[index - 1]).toBe(116005);
    expect(salary.totals.length + 1).toBe(salary.section.columns.length);
    expect(salary.section.rows[0].at(-1)).toBe(original.section.rows[0].at(-1));
  });
  it('zooms to a continuous range and preserves inactive dates between first and last activity', () => {
    const points = Array.from({ length: 31 }, (_, n) => ({
      text: String(n + 1),
      values: [n === 22 ? 1 : 0, n === 30 ? 3 : 0],
    }));
    expect(activityRange(points)).toEqual(points.slice(22));
    points[22].values = [0, 0];
    expect(activityRange(points)).toEqual(points.slice(-7));
    points[30].values = [0, 0];
    expect(activityRange(points)).toBe(points);
    points[0].values = [0, 2];
    expect(activityRange(points)).toEqual(points.slice(0, 7));
    points[25].values = [5, 3];
    expect(activityRange(points)).toBe(points);
  });

  it('keeps axis zoom reversible and the same data and chart mode when a palette is applied', async () => {
    const harness = await RouterTestingHarness.create();
    const appearance = TestBed.inject(AppearanceService);
    const screen = await harness.navigateByUrl('/reports', Reports);
    const chart = harness.routeNativeElement!.querySelector('plot-card')!;
    const values = screen.cards().map((c) => c.value);
    chart.querySelector<HTMLButtonElement>('[aria-label="Line chart"]')!.click();
    harness.detectChanges();
    const before = chart.querySelector('path')!;
    expect(before.getAttribute('stroke')).toBe('var(--chart-1)');
    appearance.choose('iris');
    harness.detectChanges();
    expect(chart.querySelector('path')).toBe(before);
    const zoom = chart.querySelector<HTMLButtonElement>('.zoom');
    if (zoom) {
      const count = chart.querySelectorAll('.zone').length;
      zoom.click();
      harness.detectChanges();
      expect(chart.querySelectorAll('.zone')).toHaveLength(screen.plots()[0].points.length);
      expect(chart.querySelectorAll('.zone').length).toBeGreaterThan(count);
      zoom.click();
      harness.detectChanges();
      expect(chart.querySelectorAll('.zone')).toHaveLength(count);
    }
    expect(screen.cards().map((c) => c.value)).toEqual(values);
  });

  it('draws continuous curves without inventing overshoots or dips on zero days', () => {
    expect(trendLine([3], 100)).toBe('M50 3');
    const values = [0, 0, 40, 85, 0, 100, 100, 40];
    const segments = trendLine(values, 10).split('C').slice(1);
    expect(segments).toHaveLength(values.length - 1);
    segments.forEach((chunk, n) => {
      const [, a, , b, x, y] = chunk.trim().split(' ').map(Number);
      expect(x).toBe((n + 1.5) * 10);
      expect(y).toBe(values[n + 1]);
      for (const control of [a, b]) {
        expect(control).toBeGreaterThanOrEqual(Math.min(values[n], y));
        expect(control).toBeLessThanOrEqual(Math.max(values[n], y));
      }
    });
  });

  it('sums only timed completed visits, and separates billed expenses from settlement dates', () => {
    const data = createDemo(today);
    const timed = {
      ...data.appointments[0],
      date: today,
      status: AppointmentStatus.Completed,
      actualStart: today + 'T09:00:00Z',
      actualEnd: today + 'T09:23:15Z',
    };
    const visits = [
      timed,
      { ...timed, actualEnd: undefined },
      { ...timed, status: AppointmentStatus.Cancelled },
      { ...timed, actualEnd: today + 'T09:06:50Z' },
      { ...timed, date: '2027-02-22' },
    ];
    const range = reportRange(today, 'Month');
    const minutes = sessionTime(visits, range, 'Month', i);
    expect(minutes.points[29].values[0]).toBe(30);
    expect(minutes.points.reduce((a, p) => a + p.values[0], 0)).toBe(30);
    data.expenses = [
      { ...data.expenses[0], date: today, amount: 750001 },
      { ...data.expenses[0], date: today, amount: 17125 },
      { ...data.expenses[0], date: '2028-04-01', amount: 1000000 },
    ];
    expect(recordedExpenses(data, range, 'Month', i).points[29].values).toEqual([767.126]);
    expect(recordedExpenses(data, reportRange(today, 'Year'), 'Year', i).points[3].values).toEqual([
      1000,
    ]);
  });

  it('shows month-to-date on a quiet day and respects the explicit daily view', () => {
    const fixture = TestBed.createComponent(RevenueChart);
    fixture.componentRef.setInput('date', today);
    fixture.componentRef.setInput(
      'receipts',
      new Map([['2028-03-23', { amount: 123000, payments: [] }]]),
    );
    fixture.detectChanges();
    const chart = fixture.componentInstance;
    expect(chart.period()).toBe('month');
    expect(chart.series().total).toBe(123000);
    chart.setPeriod('day');
    fixture.detectChanges();
    expect(chart.period()).toBe('day');
    expect(chart.series().total).toBe(0);
    expect(fixture.nativeElement.querySelector('.empty-period')).toBeTruthy();
  });

  it('uses real dates for short months, leap years, week boundaries and year-to-date comparisons', () => {
    const february = reportRange(movePeriod(today, 'Month', -1), 'Month');
    expect(february).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(timeKeys(february, 'Month')).toHaveLength(29);
    expect(comparableRange(february, 'Month', today)).toEqual(february);
    expect(comparableRange(february, 'Month', '2028-03-13').end).toBe('2028-02-13');
    const lastYear = reportRange('2027-01-05', 'Year');
    expect(comparableRange(lastYear, 'Year', '2028-02-29').end).toBe('2027-02-28');
    expect(timeKeys(lastYear, 'Year')).toHaveLength(12);
    const week = reportRange('2026-12-28', 'Week');
    expect(week.end).toBe('2027-01-02');
    expect(comparableRange(week, 'Week', '2027-01-05').end).toBe('2026-12-29');
  });

  it('reconciles appointment status, time series and hour cells even with empty days', () => {
    const data = createDemo(today);
    const daily = reportRange(today, 'Day');
    const visits = data.appointments.filter((a) => a.date === today);
    const visitsForDay = clinicTrend(visits, daily, 'Day', i);
    expect(visitsForDay.points.every((p) => p.text.match(/ (AM|PM)$/))).toBe(true);
    expect(visitsForDay.points.reduce((n, p) => n + p.values[0], 0)).toBe(visits.length);
    const heat = visitHours(data.appointments);
    expect(heat.counts.flat().reduce((a, b) => a + b, 0)).toBe(data.appointments.length);
    expect(visitHours([]).hours).toEqual([]);
    const example = {
      ...visits[0],
      start: '09:45',
      actualStart: new Date(today + 'T10:05:00').toISOString(),
    };
    const scheduled = visitHours([example]);
    const recorded = visitHours([example, { ...example, actualStart: undefined }], true);
    expect(scheduled.hours).toEqual([9]);
    expect(recorded.hours).toEqual([10]);
    expect(recorded.peak).toBe(1);
    const trend = clinicTrend(data.appointments, reportRange(today, 'Year'), 'Year', i);
    expect(trend.points.length).toBe(12);
    expect(trend.points[0].values).toEqual([0, 0]);
    expect(trend.points.reduce((a, p) => a + p.values[1], 0)).toBe(
      data.appointments.filter((v) => v.status === AppointmentStatus.Completed).length,
    );
    const mix = shares(appointmentMix(data.appointments, i).points);
    expect(mix.total).toBe(data.appointments.length);
    expect(mix.parts.reduce((n, item) => n + item.fraction, 0)).toBeCloseTo(100);
  });

  it('uses signed bars for negative adjustments and scales down to a single fil', () => {
    expect(ring('Adjustments', 'JOD', [{ text: 'A', values: [-30] }]).kind).toBe('rank');
    expect(shares([])).toEqual({ total: 0, parts: [] });
    expect(shares([{ text: 'A', values: [6] }]).parts[0].length).toBe(100);
    expect(axis([{ text: 'day', values: [0.001] }], 'JOD').ticks).toEqual([
      0.004, 0.003, 0.002, 0.001, 0,
    ]);
    expect(axis([{ text: 'day', values: [5] }], 'count').ticks.every(Number.isInteger)).toBe(true);
  });

  it('keeps the same cash by payment date in ledger, financial cards and plots after a reversal', async () => {
    const store = TestBed.inject(ClinicStore);
    const accounts = TestBed.inject(AccountStore);
    const e = store.data().expenses[0],
      date = store.today();
    const harness = await RouterTestingHarness.create();
    const screen = await harness.navigateByUrl('/finance/reports', Reports);
    screen.period.set('Day');
    const activity = () => cashActivity(store.data(), screen.range(), 'Day', i);
    const before = activity();
    await accounts.pay(
      { kind: 'expense', expenseId: e.id },
      { id: 'paid', amount: 90250, date, method: 'Cash', reference: '', notes: '' },
    );
    const current = activity();
    expect(current.out - before.out).toEqual(90250);
    expect(current.trend.points[0].values[1]).toEqual(current.out / 1000);
    expect(screen.cards()[1].value).toBe(current.out / 1000);
    expect(screen.cards()[2].value).toBe(current.net / 1000);
    expect(screen.cards()[3].value).toBe(0);
    const ledger = () => screen.sections().find((s) => s.title === 'Daily cash activity (JOD)')!;
    expect(ledger().rows[0][ledger().columns.indexOf('Expense payments')]).toBe(90.25);
    expect(ledger().rows[0].at(-1)).toBe(current.net / 1000);
    await accounts.voidExpensePayment(
      store.data().expensePayments[0],
      e.amount - 90250,
      'duplicate',
    );
    expect(activity()).toEqual(before);
    expect(ledger()).toEqual(before.section);
    expect(screen.cards()[1].value).toBe(before.out / 1000);
  });

  it('supports keyboard inspection, line and column view, tables, Arabic, and an empty period', async () => {
    const harness = await RouterTestingHarness.create();
    const screen = await harness.navigateByUrl('/reports', Reports);
    const page = harness.routeNativeElement!;
    const action = (selector: string) => {
      const button = page.querySelector<HTMLButtonElement>(selector)!;
      expect(button).toBeTruthy();
      button.click();
      harness.detectChanges();
    };
    expect(page.querySelector('activity-map table')).toBeTruthy();
    const first = page.querySelector<HTMLButtonElement>('trend-plot .zone')!;
    first.dispatchEvent(new Event('focus'));
    harness.detectChanges();
    expect(page.querySelector('trend-plot .tip')).toBeTruthy();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    harness.detectChanges();
    expect(page.querySelector('trend-plot .tip')).toBeNull();
    action('button[aria-label="Line chart"]');
    expect(page.querySelector('trend-plot svg path')).toBeTruthy();
    action('button[aria-label="Column chart"]');
    expect(page.querySelector('trend-plot .bar')).toBeTruthy();
    screen.period.set('Year');
    harness.detectChanges();
    if (page.querySelector('activity-map button:last-child:not(:disabled)')) {
      action('activity-map button:last-child');
      expect(page.querySelector('activity-map p')?.textContent).toContain('Recorded entry hours');
    }
    action('.switch button:last-child');
    expect(screen.showTables()).toBe(true);
    action('.switch button:first-child');
    await i.setLanguage('ar');
    harness.detectChanges();
    try {
      expect(page.textContent).toContain('ساعات الذروة');
      expect(page.querySelector('activity-map')?.textContent).toContain('PM');
      expect(page.textContent).not.toMatch(/[٠-٩]|NaN|Infinity/);
      screen.period.set('Year');
      // On December 30 and 31 the demo already has visits scheduled in the next year.
      screen.move(2);
      harness.detectChanges();
      expect(page.querySelector('.no-results')).toBeTruthy();
      expect(screen.prior()).toEqual([]);
    } finally {
      await i.setLanguage('en');
    }
  });

  it('scopes each account and lab visual to the selected report without mixing unfiltered activity', async () => {
    const harness = await RouterTestingHarness.create();
    for (const { key, title } of accountReportOptions) {
      const view = await harness.navigateByUrl('/finance/reports?report=' + key, Reports);
      expect(view.sections().map((s) => s.title)).toEqual([title]);
      expect(view.plots()).toHaveLength(2);
      expect(view.cards()[0].value).toBe(view.sections()[0].rows.length);
      expect(
        view
          .plots()
          .flatMap((c) => c.points)
          .flatMap((p) => p.values)
          .every(Number.isFinite),
      ).toBe(true);
    }
    const lab = await harness.navigateByUrl(
      '/reports?report=laboratory&laboratory=LAB-0001',
      Reports,
    );
    expect(lab.plots()[1].points[0].values[0]).toBe(lab.cards()[2].value);
    const other = await harness.navigateByUrl(
      '/reports?report=laboratory&laboratory=LAB-0002',
      Reports,
    );
    expect(other.activePlots()).toEqual([]);
  });

  it('keeps receipt amounts separate from running totals on the existing overview', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/finance', FinanceOverview);
    const chart = harness.routeNativeElement!.querySelector('app-revenue-chart')!;
    expect(chart.querySelector('trend-plot path')).toBeTruthy();
    chart.querySelector<HTMLButtonElement>('.view button:last-child')!.click();
    harness.detectChanges();
    expect(chart.querySelectorAll('.bar')).toHaveLength(5);
    expect(chart.querySelector('.zone:last-child')?.getAttribute('aria-label')).toContain('150');
  });
});
