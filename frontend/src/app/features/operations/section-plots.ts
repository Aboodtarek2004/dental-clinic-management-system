import { AccountReportKind, ReportSection } from '../../core/account-reports';
import { LanguageService } from '../../core/i18n/language';
import { Datum, Plot, PlotUnit, ring, series } from '../../ui/charts/plot';

// Reuse the displayed report rows (also the workbook source), never parse formatted dates or currency.
export function grouped(s: ReportSection, key: string, columns: string[]): Datum[] {
  const field = s.columns.indexOf(key);
  const indices = columns.map((c) => s.columns.indexOf(c));
  if (field < 0 || indices.includes(-1)) return [];
  const rows = new Map<string, number[]>();
  for (const row of s.rows) {
    const name = String(row[field]);
    const values = rows.get(name) ?? indices.map(() => 0);
    indices.forEach((col, k) => {
      const n = row[col];
      if (typeof n === 'number' && Number.isFinite(n)) values[k] += Math.round(n * 1000);
    });
    rows.set(name, values);
  }
  return [...rows]
    .map(([text, values]) => ({ text, values: values.map((n) => n / 1000) }))
    .sort((a, b) => b.values[0] - a.values[0]);
}
export function sectionPlots(s: ReportSection, i: LanguageService): Plot[] {
  const t = (name: string) => i.label(name);
  const rank = (
    title: string,
    labels: string[],
    data: Datum[],
    unit: PlotUnit = 'JOD',
    note?: string,
  ): Plot => ({
    title: t(title),
    kind: 'rank',
    series: series(...labels.map(t)),
    points: data.slice(0, 6),
    unit,
    note: [...(note ? [t(note)] : []), ...(data.length > 6 ? [t('Top 6 by value')] : [])].join(
      ' · ',
    ),
  });
  const by = (key: string, ...cols: string[]) => grouped(s, key, cols);
  const split = (title: string, items: Datum[], unit: PlotUnit = 'JOD') =>
    items.length > 5 ? rank(title, [title], items, unit) : ring(t(title), unit, items);
  const paid = 'Paid in period (JOD)',
    balance = 'Closing balance (JOD)',
    settled = 'Paid by period end (JOD)',
    cost = 'Cost (JOD)';
  switch (s.title) {
    case 'Laboratory expenses':
      return [
        rank(
          'Costs and payments by laboratory',
          ['Costs in period (JOD)', 'Cash paid'],
          by('Laboratory', 'Costs in period (JOD)', paid),
        ),
        split('Balance by laboratory', by('Laboratory', balance)),
      ];
    case 'Dentist activity':
      return [
        rank(
          'Visits by dentist',
          ['Appointments', 'Completed'],
          by('Dentist', 'Visits', 'Completed'),
          'count',
        ),
      ];
    case 'Session timing':
      return [
        rank(
          'Average session length',
          ['Booked duration', 'Actual duration'],
          by('Visit type', 'Booked (min)', 'Actual (min)'),
          'min',
          'Timed sessions only',
        ),
      ];
    case 'Procedures completed':
      return [split('Completed visits by type', by('Visit type', 'Completed'), 'count')];
    case 'Payments received':
      return [split('Sources of collections', by('Payer', 'Received (JOD)'))];
    case 'Purchases':
      return [
        rank(
          'Purchase totals by supplier',
          ['Invoiced', 'Paid by period end'],
          by('Supplier', 'Invoice total (JOD)', settled),
        ),
        split('Closing balances', by('Supplier', balance)),
      ];
    case 'Supplier accounts':
      return [
        rank(
          'Supplier activity',
          ['Invoiced', 'Cash paid'],
          by('Supplier', 'Invoiced in period (JOD)', paid),
        ),
        split('Closing balances', by('Supplier', balance)),
      ];
    case 'Expenses':
      return [
        rank(
          'Expense amounts',
          ['Total expenses', 'Paid by period end'],
          by('Category', cost, settled),
        ),
        split('Expense categories', by('Category', cost)),
      ];
    case 'Doctor earnings':
      return [
        rank('Earnings by dentist', ['Doctor earnings'], by('Dentist', 'Earning (JOD)')),
        split('Entry type', by('Entry type', 'Earning (JOD)')),
      ];
    case 'Doctor payments':
      return [
        rank('Payments by dentist', ['Cash paid'], by('Dentist', paid)),
        split('By payment method', by('Payment method', paid)),
      ];
    case 'Inventory consumption':
      return [
        rank('Consumption cost by material', [cost], by('Material', cost)),
        rank('Consumption by material', ['Units used'], by('Material', 'Units used'), 'count'),
      ];
    default:
      return [];
  }
}
const measures: Record<AccountReportKind, string[]> = {
  purchases: ['Invoice total (JOD)', 'Paid by period end (JOD)', 'Closing balance (JOD)'],
  expenses: ['Cost (JOD)', 'Paid by period end (JOD)', 'Closing balance (JOD)'],
  suppliers: ['Invoiced in period (JOD)', 'Paid in period (JOD)', 'Closing balance (JOD)'],
  earnings: ['Earning (JOD)'],
  payments: ['Paid in period (JOD)'],
  consumption: ['Units used', 'Cost (JOD)'],
};
export function accountCards(kind: AccountReportKind, s: ReportSection) {
  return [
    { label: 'Records', value: s.rows.length },
    ...measures[kind]
      .filter((k) => s.columns.includes(k))
      .map((label) => {
        const index = s.columns.indexOf(label);
        return {
          label,
          value: s.rows.reduce((sum, row) => sum + Math.round(Number(row[index]) * 1000), 0) / 1000,
        };
      }),
  ];
}
