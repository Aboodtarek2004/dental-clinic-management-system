import { procedureRef } from './procedures';
import {
  AppointmentStatus,
  PlanStatus,
  type Appointment,
  type ClinicData,
  type Plan,
  type Procedure,
} from './models';
import { isRunning } from './visit-timing';

export const validEstimate = (n: number | null | undefined): n is number =>
  n != null && Number.isInteger(n) && n >= 1 && n <= 999;

export function sessionCount(plan: Plan) {
  return plan.sessions.filter((entry) => !entry.labOrderId).length;
}

export function procedureRows(plan: Plan) {
  return plan.procedures.map((row, index) => ({
    ...row,
    id: row.id ?? procedureRef(plan.id, index),
    index,
  }));
}

export function acceptsSessions(plan: Plan, row: Procedure) {
  return (
    plan.status !== PlanStatus.Completed &&
    plan.status !== PlanStatus.Cancelled &&
    row.status !== 'Completed' &&
    row.status !== 'Cancelled'
  );
}

export function validSessionLinks(plan: Plan, ids: readonly string[] | undefined) {
  if (!ids?.length || new Set(ids).size !== ids.length) return false;
  const available = new Set(
    procedureRows(plan)
      .filter((row) => acceptsSessions(plan, row))
      .map((row) => row.id),
  );
  return ids.every((id) => available.has(id));
}

export function sessionsFor(plan: Plan, procedureId: string) {
  const row = procedureRows(plan).find((r) => r.id === procedureId);
  if (!row) return [];
  // Only a one-procedure plan has an unambiguous session count without a booking checklist.
  return plan.sessions.filter(
    (s) =>
      !s.labOrderId &&
      (plan.procedures.length === 1 ||
        s.id === row.completedSessionId ||
        s.procedureIds?.includes(procedureId)),
  );
}

// New notes belong to the whole plan. Older sessions can be limited to specific procedures.
export function completionSessions(plan: Plan, procedureId: string) {
  return plan.sessions.filter(
    (s) =>
      !s.labOrderId &&
      !s.pendingReview &&
      (!s.procedureIds?.length || s.procedureIds.includes(procedureId)),
  );
}

// A completed appointment already has its own session. Count it only from the ledger.
export function sessionProgress(
  plan: Plan,
  procedureId: string,
  visits: readonly Appointment[],
  today: string,
  excludeId?: string,
) {
  const expected = procedureRows(plan).find((row) => row.id === procedureId)?.expectedSessions;
  const completed = sessionsFor(plan, procedureId).length;
  const booked = visits.filter(
    (v) =>
      v.id !== excludeId &&
      v.planId === plan.id &&
      (plan.procedures.length === 1 || v.procedureIds?.includes(procedureId)) &&
      (isRunning(v) ||
        (v.date >= today &&
          (v.status === AppointmentStatus.Confirmed || v.status === AppointmentStatus.Pending))),
  ).length;
  return {
    expected,
    completed,
    booked,
    additional: expected ? Math.max(0, completed - expected) : 0,
    nextIsExtra: !!expected && completed + booked >= expected,
  };
}

// Earlier V2 records only identified a procedure on the appointment. Never guess
// which procedure a general visit or a shared estimate belongs to on a mixed plan.
export function linkPreviousSessions(data: ClinicData): ClinicData {
  const single = new Map<string, string>();
  for (const p of data.plans) {
    if (p.procedures.length === 1) single.set(p.id, procedureRows(p)[0].id);
  }
  const appointments = data.appointments.map((v) => {
    if (!v.planId || v.procedureIds?.length) return v;
    const { procedureId, ...visit } = v as Appointment & { procedureId?: string };
    const id = procedureId || single.get(v.planId);
    return id ? { ...visit, procedureIds: [id] } : v;
  });
  const byVisit = new Map(appointments.map((v) => [v.id, v]));
  const plans = data.plans.map((plan) => {
    const rows = procedureRows(plan);
    const only = single.get(plan.id);
    const sessions = plan.sessions.map((s) => {
      if (s.procedureIds?.length || s.labOrderId) return s;
      const visit = s.appointmentId ? byVisit.get(s.appointmentId) : undefined;
      const ids = visit?.planId === plan.id ? visit.procedureIds : only ? [only] : [];
      return ids?.length && ids.every((id) => rows.some((row) => row.id === id))
        ? { ...s, procedureIds: ids }
        : s;
    });
    if (only && validEstimate(plan.expectedSessions)) {
      const { expectedSessions, ...rest } = plan;
      const row = plan.procedures[0];
      return {
        ...rest,
        sessions,
        procedures: [{ ...row, expectedSessions: row.expectedSessions ?? expectedSessions }],
      };
    }
    return { ...plan, sessions };
  });
  return { ...data, plans, appointments };
}
