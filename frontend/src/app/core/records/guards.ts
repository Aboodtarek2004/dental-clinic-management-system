import { PlanStatus, type ClinicData } from '../models';
import { isRunning } from '../visit-timing';

export const staleRecord = 'This record changed. Reopen it before editing.';
export const unavailable = 'This action is unavailable in your workspace.';

const patientLinks = [
  'appointments',
  'plans',
  'invoices',
  'labOrders',
  'notes',
  'findings',
  'waiting',
  'policies',
] as const;

// Run against the latest snapshot inside the same write as the requested change.
export function validateChanges(current: ClinicData, next: ClinicData): void {
  if (next.plans !== current.plans) checkRunningSessions(next);
  if (next.removed?.patients?.length) checkArchivedPatients(current, next);
}

function checkRunningSessions(data: ClinicData) {
  for (const visit of data.appointments) {
    if (!visit.planId || !isRunning(visit)) continue;
    const plan = data.plans.find((p) => p.id === visit.planId);
    if (
      !plan ||
      plan.patientId !== visit.patientId ||
      plan.dentistId !== visit.dentistId ||
      plan.status === PlanStatus.Completed ||
      plan.status === PlanStatus.Cancelled
    ) {
      throw new Error('End the active session before closing or reassigning this plan.');
    }
  }
}

function checkArchivedPatients(current: ClinicData, next: ClinicData) {
  const archived = new Set(next.removed?.patients?.map((p) => p.id));
  // A restored V5 workspace may already have history for archived patients.
  const newHistory =
    next.medicalHistory !== current.medicalHistory &&
    next.medicalHistory.some(
      (row) => archived.has(row.patientId) && !current.medicalHistory.includes(row),
    );
  const linked = patientLinks.some(
    (key) => next[key] !== current[key] && next[key].some((row) => archived.has(row.patientId)),
  );
  if (newHistory || linked) throw new Error('Restore the patient first.');
}
