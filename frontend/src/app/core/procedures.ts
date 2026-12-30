import { PlanStatus, type Plan, type Procedure } from './models';
import { isFdiTooth } from './dentition';

// Older plans may not have a stored ID for every procedure.
export const procedureRef = (planId: string, index: number) =>
  planId + '-' + String(index + 1).padStart(2, '0');

export function withProcedureIds(planId: string, rows: readonly Procedure[]) {
  return rows.map((row, index) => ({ ...row, id: row.id ?? procedureRef(planId, index) }));
}

export const procedureStatus = (plan: Plan, row: Procedure) =>
  row.status ??
  (plan.status === PlanStatus.Completed
    ? 'Completed'
    : plan.status === PlanStatus.Cancelled
      ? 'Cancelled'
      : 'Planned');

export function validProcedures(rows: readonly Procedure[]): boolean {
  return (
    rows.length > 0 &&
    rows.every(
      ({ label, fee, tooth }) =>
        label.trim().length > 0 &&
        Number.isSafeInteger(fee) &&
        fee >= 0 &&
        (tooth === null || isFdiTooth(tooth)),
    )
  );
}
