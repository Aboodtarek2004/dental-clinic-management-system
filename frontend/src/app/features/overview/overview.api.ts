import { featureQuery } from '../../core/api/feature-query';
import type { Appointment, Claim, StockItem } from '../../core/models';
import type { LabOrder } from '../../core/laboratory';
import type { DailyReceipts } from './revenue-series';

export interface OverviewData {
  appointments: Appointment[];
  receipts: Record<string, DailyReceipts>;
  claims: (Claim & { patient: string })[];
  stock: StockItem[];
  deliveries: LabOrder[];
  obligations: { suppliers: number; doctors: number; unpaidExpenses: number };
  totals: {
    patients: number;
    monthRegistrations: number;
    openInvoices: number;
    patientBalance: number;
    pendingClaims: number;
    requested: number;
    lowStock: number;
  };
}
export function overviewQuery(date: () => string) {
  return featureQuery<OverviewData>('/overview', () => ({ date: date() }));
}
