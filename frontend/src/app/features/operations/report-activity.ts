import { Appointment, AppointmentStatus, ClinicData } from '../../core/models';
import { localDay, monthStart, timestampDate } from '../../core/date';
import { timeOf } from '../../core/visit-timing';
import { ReportRange } from '../../core/clinic-reports';
import { ReportSection } from '../../core/account-reports';
import { appointmentNames, appointmentStatuses } from '../../core/contracts';
import { LanguageService } from '../../core/i18n/language';
import { colors, Datum, Plot, ring, series } from '../../ui/charts/plot';
import { Period, timeKeys } from './report-period';

export function visitHours(visits: readonly Appointment[], actual = false) {
  const counts = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  let peak = 0,
    first = 24,
    last = -1;
  for (const v of visits) {
    const stamp = actual ? v.actualStart : undefined;
    if (actual && (!stamp || !Number.isFinite(Date.parse(stamp)))) continue;
    const hour = Number((stamp ? timeOf(stamp) : v.start).split(':')[0]);
    const day = localDay(stamp ? timestampDate(stamp) : v.date).getDay();
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(day)) continue;
    peak = Math.max(peak, ++counts[day][hour]);
    first = Math.min(first, hour);
    last = Math.max(last, hour);
  }
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return { counts, hours, peak };
}

export function clinicTrend(
  visits: Appointment[],
  range: ReportRange,
  period: Period,
  i: LanguageService,
): Plot {
  const map = new Map<string, Datum>();
  if (period === 'Day') {
    for (const h of visitHours(visits).hours) {
      const key = String(h).padStart(2, '0'),
        text = i.time(key + ':00');
      map.set(key, { text, short: text.replace(':00', ''), values: [0, 0] });
    }
  } else {
    for (const date of timeKeys(range, period)) map.set(date, bucket(date, period, i));
  }
  for (const v of visits) {
    const key =
      period === 'Day'
        ? v.start.split(':')[0].padStart(2, '0')
        : period === 'Year'
          ? monthStart(v.date)
          : v.date;
    const p = map.get(key);
    if (!p) continue;
    p.values[0]++;
    if (v.status === AppointmentStatus.Completed) p.values[1]++;
  }
  return {
    title: i.label(period === 'Day' ? 'Appointments by hour' : 'Appointment activity'),
    kind: 'trend',
    unit: 'count',
    series: series(i.label('Appointments'), i.label('Completed')),
    points: [...map.values()],
  };
}

function bucket(day: string, period: Period, i: LanguageService): Datum {
  const text = i.date(day, period === 'Year' ? 'month' : 'short');
  const short =
    period === 'Year'
      ? day.slice(5, 7)
      : period === 'Month'
        ? day.slice(-2)
        : i.date(day, 'weekday');
  return { text, short, values: [0, 0] };
}

export function appointmentMix(visits: Appointment[], i: LanguageService) {
  const shades = [colors[3], colors[0], colors[1], colors[5], colors[4]];
  return ring(
    i.label('Appointment status'),
    'count',
    appointmentStatuses.map((s, j) => ({
      text: i.label(appointmentNames[s]),
      color: shades[j],
      values: [visits.filter((v) => v.status === s).length],
    })),
  );
}

// Aggregate in the source unit (milliseconds, fils or people) and round only once per bucket.
function periodValues(
  range: ReportRange,
  period: Period,
  i: LanguageService,
  collect: (add: (date: string, value: number) => void) => void,
  convert: (value: number) => number,
) {
  const totals = new Map<string, number>();
  collect((date, value) => {
    if (date < range.start || date > range.end) return;
    const key = period === 'Year' ? monthStart(date) : date;
    totals.set(key, (totals.get(key) ?? 0) + value);
  });
  return timeKeys(range, period).map((date) => ({
    ...bucket(date, period, i),
    values: [convert(totals.get(date) ?? 0)],
  }));
}
export function sessionTime(
  visits: Appointment[],
  range: ReportRange,
  period: Period,
  i: LanguageService,
): Plot {
  const title = i.t('Total session time');
  return {
    title,
    unit: 'min',
    kind: 'trend',
    note: i.t('Timed sessions only'),
    series: [{ label: title, color: colors[3] }],
    points: periodValues(
      range,
      period,
      i,
      (add) => {
        for (const v of visits) {
          if (v.status !== AppointmentStatus.Completed || !v.actualStart || !v.actualEnd) continue;
          const duration = Date.parse(v.actualEnd) - Date.parse(v.actualStart);
          if (duration > 0) add(v.date, duration);
        }
      },
      (ms) => Math.round(ms / 60000),
    ),
  };
}

export function registrations(
  data: ClinicData,
  range: ReportRange,
  period: Period,
  i: LanguageService,
): Plot {
  const title = i.t('New patients');
  return {
    title,
    unit: 'count',
    kind: period === 'Day' ? 'rank' : 'trend',
    spotlight: period !== 'Day',
    series: series(title),
    points: periodValues(
      range,
      period,
      i,
      (add) => {
        for (const p of data.patients) add(p.registered, 1);
      },
      (n) => n,
    ),
  };
}
export function recordedExpenses(
  data: ClinicData,
  range: ReportRange,
  period: Period,
  i: LanguageService,
): Plot {
  // Group bills by the date incurred. Cash flow uses the independent payment date.
  const title = i.t('Expenses recorded');
  return {
    title,
    unit: 'JOD',
    kind: 'trend',
    spotlight: true,
    series: series(title),
    points: periodValues(
      range,
      period,
      i,
      (add) => {
        for (const e of data.expenses) add(e.date, e.amount);
      },
      (amount) => amount / 1000,
    ),
  };
}
export function cashActivity(
  data: ClinicData,
  range: ReportRange,
  period: Period,
  i: LanguageService,
) {
  const days = new Map(timeKeys(range, period).map((day) => [day, bucket(day, period, i)]));
  const commissions = data.doctorCommissions !== false;
  const labels = [
    'Patient collections',
    'Insurer collections',
    commissions ? 'Expense payments' : 'Operating payments',
    'Supplier payments',
    ...(commissions ? ['Doctor payments'] : []),
    'Laboratory payments',
  ];
  const breakdown = labels.map(() => 0);
  const ledger = new Map<string, number[]>();
  const post = (p: { date: string; amount: number }, index: number) => {
    if (p.date < range.start || p.date > range.end) return;
    const key = period === 'Year' ? monthStart(p.date) : p.date;
    const point = days.get(key);
    if (point) point.values[index < 2 ? 0 : 1] += p.amount;
    breakdown[index] += p.amount;
    const row = ledger.get(p.date) ?? labels.map(() => 0);
    row[index] += p.amount;
    ledger.set(p.date, row);
  };
  for (const row of data.invoices)
    for (const p of row.payments) post(p, p.payer === 'Patient' ? 0 : 1);
  for (const p of data.expensePayments) if (!p.voided) post(p, 2);
  for (const p of data.supplierPayments) post(p, 3);
  // Historic payments still count once without a separate column in salary mode.
  for (const p of data.doctorPayments) post(p, commissions ? 4 : 2);
  for (const row of data.labOrders) for (const p of row.payments) post(p, labels.length - 1);
  const income = breakdown[0] + breakdown[1];
  const out = breakdown.slice(2).reduce((a, b) => a + b, 0);
  const trend: Plot = {
    title: i.label('Cash activity'),
    note: i.t('Cash is grouped by payment date. Expenses are grouped by expense date.'),
    unit: 'JOD',
    kind: period === 'Day' ? 'rank' : 'trend',
    series: [
      { label: i.label('Cash inflows'), color: colors[0] },
      { label: i.label('Cash outflows'), color: colors[3] },
    ],
    points: [...days.values()].map((p) => ({ ...p, values: p.values.map((v) => v / 1000) })),
  };
  const parts = labels.map((name, k) => ({ text: i.label(name), values: [breakdown[k] / 1000] }));
  const section: ReportSection = {
    title: 'Daily cash activity (JOD)',
    columns: ['Payment date', ...labels, 'Net cash flow'],
    rows: [...ledger]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, values]) => {
        const net = values.reduce((n, value, index) => n + (index < 2 ? value : -value), 0);
        return [i.date(date), ...values.map((n) => n / 1000), net / 1000];
      }),
  };
  return {
    section,
    totals: [...breakdown, income - out],
    income,
    out,
    net: income - out,
    trend,
    sources: ring(i.label('Sources of collections'), 'JOD', parts.slice(0, 2)),
    uses: ring(i.label('Payments by destination'), 'JOD', parts.slice(2)),
  };
}
