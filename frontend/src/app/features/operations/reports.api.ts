import { featureQuery } from '../../core/api/feature-query';
import type { ReportSection } from '../../core/account-reports';
import type { ReportMetric } from './report-workbook';
import type { LanguageService } from '../../core/i18n/language';
export interface ReportData {
  metrics: ReportMetric[];
  sections: ReportSection[];
}
export const reportQuery = (filters: () => Record<string, string>) =>
  featureQuery<ReportData>('/reports', filters);

// Older report endpoints can still return commission sections in "All reports".
// Filter once before charts, tables, printing and workbook export consume the response.
export function salaryReport(report: ReportData, i18n: LanguageService): ReportData {
  const matches = (value: string, key: string) => value === key || value === i18n.label(key);
  const hidden = [
    'Doctor earnings',
    'Doctor payments',
    'Doctor balances',
    'Commission percentage',
    'Earning (JOD)',
    'Total earnings',
    'Earnings by dentist',
    'Payments by dentist',
    'Share of earnings paid',
    'Earnings in period',
  ];
  const visible = (title: string) => !hidden.some((key) => matches(title, key));
  return {
    metrics: report.metrics.filter(
      (m) => visible(m.label) && (!m.exportLabel || visible(m.exportLabel)),
    ),
    sections: report.sections
      .filter((s) => visible(s.title))
      .map((s) => {
        const payments = s.columns.findIndex((c) => matches(c, 'Doctor payments'));
        const expenses = s.columns.findIndex((c) => matches(c, 'Expense payments'));
        const indices = s.columns
          .map((_, index) => index)
          .filter((index) => visible(s.columns[index]));
        if (indices.length === s.columns.length) return s;
        const merge = payments >= 0 && expenses >= 0;
        return {
          title: s.title,
          columns: indices.map((index) =>
            merge && index === expenses ? 'Operating payments' : s.columns[index],
          ),
          rows: s.rows.map((row) =>
            indices.map((index) => {
              if (!merge || index !== expenses) return row[index];
              const payment = Number(row[payments]);
              const expense = Number(row[index]);
              return Number.isFinite(payment) && Number.isFinite(expense)
                ? (Math.round(payment * 1000) + Math.round(expense * 1000)) / 1000
                : '—';
            }),
          ),
        };
      })
      .filter((s) => s.columns.length > 0),
  };
}
