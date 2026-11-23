import type { ReportSection } from '../../core/account-reports';
import type { ReportRange } from '../../core/clinic-reports';
import { downloadBlob } from '../../core/download';
import type { MessageKey } from '../../core/i18n/arabic';
import type { LanguageService } from '../../core/i18n/language';

export type ReportScope = 'clinic' | 'finance' | 'laboratory';

export interface ReportMetric {
  label: MessageKey;
  value: number;
  suffix?: 'JOD';
  exportLabel?: MessageKey;
}

interface ReportWorkbook {
  scope: ReportScope;
  range: ReportRange;
  metrics: ReportMetric[];
  sections: ReportSection[];
  laboratoryName?: string;
}

const filenamePrefixes: Record<ReportScope, string> = {
  clinic: 'clinic-report',
  finance: 'financial-report',
  laboratory: 'laboratory-expenses',
};

export async function downloadReportWorkbook(
  report: ReportWorkbook,
  i18n: LanguageService,
): Promise<void> {
  const { scope, sections, metrics, range, laboratoryName } = report;
  const rightToLeft = i18n.language() === 'ar';
  const sheets = sections.map(({ title, columns, rows }) => ({
    sheet: i18n.label(title).slice(0, 31),
    rightToLeft,
    data: [columns.map((column) => i18n.label(column)), ...rows],
    columns: columns.map((_, index) => ({ width: index === 0 ? 30 : 22 })),
  }));

  if (metrics.length) {
    const title = scope === 'laboratory' ? 'Laboratory expense report' : 'Dental Clinic OS';
    const data: (string | number)[][] = [
      [i18n.t(title), i18n.date(range.start), i18n.date(range.end)],
    ];
    if (laboratoryName !== undefined) data.push([i18n.t('Laboratory'), laboratoryName]);
    for (const metric of metrics)
      data.push([i18n.t(metric.exportLabel ?? metric.label), metric.value]);
    sheets.unshift({
      sheet: i18n.t('Summary'),
      rightToLeft,
      data,
      columns: [{ width: 33 }, { width: 18 }, { width: 18 }],
    });
  }

  const { default: writeExcel } = await import('write-excel-file/universal');
  const blob = await writeExcel(sheets).toBlob();
  downloadBlob(blob, `${filenamePrefixes[scope]}-${range.start}-to-${range.end}.xlsx`);
}
