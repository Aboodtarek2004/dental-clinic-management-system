import { PlanStatus, type ClinicData, type Plan, type PlanSession } from './models';
import { dateKey, newId, timestampDate } from './date';
import { postProcedures, quoteProcedure, type ProcedureChange } from './doctor-accounting';
import { procedureRows, validSessionLinks } from './plan-sessions';
import { changeVisitClock } from './visit-timing';

export type SessionSource =
  | { kind: 'exit'; visitId: string; entryId: string; at: number }
  | { kind: 'review'; sessionId: string }
  | { kind: 'manual'; day: string };

export interface SessionOutcome {
  planId: string;
  source: SessionSource;
  completed: string[];
  note: string;
  expected: string;
}

function completions(plan: Plan, ids: string[]): ProcedureChange[] {
  if (ids.length && !validSessionLinks(plan, ids))
    throw new Error('Select a procedure in the linked plan.');
  return procedureRows(plan)
    .filter((row) => ids.includes(row.id))
    .map((row) => ({ index: row.index, value: row.fee, status: 'Completed' }));
}

export function sessionPreview(data: ClinicData, plan: Plan, completed: string[]) {
  const quotes = completions(plan, completed).map((c) => quoteProcedure(data, plan, c));
  return {
    expected: JSON.stringify([plan.status, plan.procedures, quotes]),
    quotes,
  };
}

// Recording time, the note, completion references and any earnings is one workspace write.
export function saveSessionOutcome(
  data: ClinicData,
  staffId: string,
  outcome: SessionOutcome,
  now: Date,
): ClinicData {
  const actor = data.staff.find((s) => s.id === staffId && s.active);
  const plan = data.plans.find((p) => p.id === outcome.planId);
  if (
    !plan ||
    !actor ||
    !(
      actor.role === 'Clinic administrator' ||
      (actor.role === 'Dentist' && actor.id === plan.dentistId)
    )
  )
    throw new Error('This action is unavailable in your workspace.');
  const { source, completed } = outcome;
  const note = outcome.note.trim();
  if (note.length > 4000) throw new Error('The session note cannot exceed 4,000 characters.');
  if (
    source.kind !== 'review' &&
    (plan.status === PlanStatus.Completed || plan.status === PlanStatus.Cancelled)
  )
    throw new Error('Choose an open plan for this patient and dentist.');
  const changes = completions(plan, completed);
  let next: ClinicData;
  let entry: PlanSession;
  if (source.kind === 'exit') {
    const visit = data.appointments.find((v) => v.id === source.visitId);
    if (
      !visit ||
      visit.planId !== plan.id ||
      visit.patientId !== plan.patientId ||
      visit.dentistId !== plan.dentistId
    )
      throw new Error('Choose an open plan for this patient and dentist.');
    if (!Number.isFinite(source.at) || source.at > now.getTime())
      throw new Error('Check the device clock. End time precedes entry.');
    next = changeVisitClock(
      data,
      visit.id,
      'end',
      staffId,
      new Date(source.at),
      note,
      source.entryId,
    );
    entry = next.plans.find((p) => p.id === plan.id)!.sessions[0];
  } else {
    let updated: Plan;
    if (source.kind === 'review') {
      const pending = plan.sessions.find(
        (s) => s.id === source.sessionId && s.pendingReview && s.appointmentId && !s.labOrderId,
      );
      if (!pending) throw new Error('This record changed. Reopen it before editing.');
      entry = { ...pending, note, author: actor.name, pendingReview: false };
      updated = { ...plan, sessions: plan.sessions.map((s) => (s.id === entry.id ? entry : s)) };
    } else {
      const day = source.day;
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        day > dateKey(now) ||
        dateKey(new Date(day + 'T12:00:00')) !== day
      )
        throw new Error('Choose today or an earlier date.');
      if (!changes.length && !note) throw new Error('Enter a session note.');
      entry = {
        id: newId(),
        at: day === dateKey(now) ? now.toISOString() : day,
        note,
        author: actor.name,
      };
      updated = {
        ...plan,
        status: changes.length ? plan.status : PlanStatus.InProgress,
        sessions: [entry, ...plan.sessions],
      };
    }
    next = { ...data, plans: data.plans.map((p) => (p.id === plan.id ? updated : p)) };
  }
  if (!changes.length) return next;
  return postProcedures(
    next,
    plan.id,
    changes.map((c) => ({ ...c, completedSessionId: entry.id })),
    timestampDate(entry.at),
    '',
    outcome.expected,
  );
}
