import { planStatuses } from '../contracts';
import { nextId, newId } from '../date';
import { PlanStatus, type ClinicData, type Plan, type Staff } from '../models';
import { validEstimate, validSessionLinks } from '../plan-sessions';
import { validProcedures, withProcedureIds } from '../procedures';
import { unavailable } from './guards';

function checkLinks(data: ClinicData, plan: Plan, previous?: Plan) {
  const ids = new Set(plan.procedures.map((row) => row.id));
  const missing = (id: string) => !ids.has(id);
  if (
    ids.size !== plan.procedures.length ||
    plan.procedures.some((row) => !row.id) ||
    JSON.stringify(plan.sessions) !== JSON.stringify(previous?.sessions ?? []) ||
    previous?.sessions.some((session) => session.procedureIds?.some(missing)) ||
    data.appointments.some((visit) => visit.planId === plan.id && visit.procedureIds?.some(missing))
  ) {
    throw new Error('Select a procedure in the linked plan.');
  }
}

// Editing a plan cannot bypass the treatment completion and adjustment workflow.
function checkCompletion(data: ClinicData, plan: Plan, previous?: Plan) {
  const previousRows = withProcedureIds(plan.id, previous?.procedures ?? []);
  const completed = new Set(
    previousRows
      .filter((row) => row.status === 'Completed' || previous?.status === PlanStatus.Completed)
      .map((row) => row.id),
  );
  const newCompletion = plan.procedures.some(
    (row) => row.status === 'Completed' && (!row.id || !completed.has(row.id)),
  );
  const closing = plan.status === PlanStatus.Completed && previous?.status !== PlanStatus.Completed;
  const protectedPlan =
    previous &&
    (previous.status === PlanStatus.Completed || data.earnings.some((e) => e.planId === plan.id));
  const changedProtectedPlan =
    protectedPlan &&
    (plan.status !== previous.status ||
      plan.dentistId !== previous.dentistId ||
      plan.patientId !== previous.patientId ||
      JSON.stringify(plan.procedures) !== JSON.stringify(previousRows));
  if (newCompletion || closing || changedProtectedPlan) {
    throw new Error(
      data.doctorCommissions === false
        ? 'Review the completed procedures before changing this plan.'
        : 'Review the treatment earnings before changing this plan.',
    );
  }
}

export function savePlan(data: ClinicData, plan: Plan) {
  if (
    !planStatuses.includes(plan.status) ||
    !plan.title.trim() ||
    !data.patients.some((patient) => patient.id === plan.patientId) ||
    !data.staff.some((d) => d.role === 'Dentist' && d.active && d.id === plan.dentistId) ||
    !validProcedures(plan.procedures)
  ) {
    throw new Error(
      'Select a patient and dentist, name the plan, and enter a procedure. Use a valid FDI number when a tooth is specified.',
    );
  }
  if (
    plan.procedures.some(
      (row) => row.expectedSessions !== undefined && !validEstimate(row.expectedSessions),
    )
  )
    throw new Error('Enter a whole number of sessions from 1 to 999.');

  const id = plan.id || nextId('PL-', data.plans, 100);
  const record = { ...plan, id, procedures: withProcedureIds(id, plan.procedures) };
  const previous = data.plans.find((p) => p.id === id);
  checkLinks(data, record, previous);
  checkCompletion(data, record, previous);

  return { record, data: { ...data, plans: [record, ...data.plans.filter((p) => p.id !== id)] } };
}

export function recordSession(
  data: ClinicData,
  planId: string,
  procedureIds: string[],
  day: string,
  note: string,
  profile: Staff,
  today: string,
): ClinicData {
  const plan = data.plans.find((p) => p.id === planId);
  if (
    !plan ||
    (profile.role !== 'Dentist' && profile.role !== 'Clinic administrator') ||
    (profile.role === 'Dentist' && profile.id !== plan.dentistId)
  )
    throw new Error(unavailable);
  if (!validSessionLinks(plan, procedureIds))
    throw new Error('Select a procedure in the linked plan.');
  if (!day || day > today) throw new Error('Choose today or an earlier date.');
  if (!note.trim()) throw new Error('Enter a session note.');
  const entry = {
    id: newId(),
    procedureIds: [...procedureIds],
    at: day === today ? new Date().toISOString() : day,
    note: note.trim(),
    author: profile.name,
  };
  const updated: Plan = {
    ...plan,
    status: PlanStatus.InProgress,
    sessions: [entry, ...plan.sessions],
  };
  return { ...data, plans: data.plans.map((p) => (p.id === planId ? updated : p)) };
}
