import { featureQuery } from '../../core/api/feature-query';
export interface AlertCounts {
  labFollowUp: number;
  pendingClaims: number;
  lowStock: number;
  pendingVisits: number;
}
export const alertsQuery = (date: () => string) =>
  featureQuery<AlertCounts>('/alerts', () => ({ date: date() }));
