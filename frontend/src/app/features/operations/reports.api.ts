import { featureQuery } from '../../core/api/feature-query';
import type { ReportSection } from '../../core/account-reports';
import type { ReportMetric } from './report-workbook';
export interface ReportData {
  metrics: ReportMetric[];
  sections: ReportSection[];
}
export const reportQuery = (filters: () => Record<string, string>) =>
  featureQuery<ReportData>('/reports', filters);
