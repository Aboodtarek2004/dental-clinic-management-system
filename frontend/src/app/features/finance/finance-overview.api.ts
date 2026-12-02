import { featureQuery } from '../../core/api/feature-query';
import type { financialSummary } from '../../core/accounts';
import type { DailyReceipts } from '../overview/revenue-series';
export interface FinanceOverviewData {
  summary: ReturnType<typeof financialSummary>;
  receipts: Record<string, DailyReceipts>;
}
export function financeOverviewQuery(date: () => string) {
  return featureQuery<FinanceOverviewData>('/finance/overview', () => ({ date: date() }));
}
