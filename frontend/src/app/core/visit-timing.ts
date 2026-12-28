import {
  AppointmentStatus,
  PlanStatus,
  type Appointment,
  type BookingStatus,
  type ClinicData,
} from './models';
import { appointmentNames } from './contracts';
import { dateKey, newId, pad } from './date';

export const isRunning = (visit: Appointment) => Boolean(visit.actualStart && !visit.actualEnd);
export const entryKey = (v: Appointment) => v.activeEntry?.id ?? v.actualStart ?? '';
export const canBegin = (
  v: Appointment,
  today: string,
): v is Appointment & { status: BookingStatus } =>
  v.date === today &&
  !v.actualStart &&
  (v.status === AppointmentStatus.Confirmed || v.status === AppointmentStatus.Pending);
export const appointmentLabel = (v: Appointment) =>
  isRunning(v) ? 'With dentist' : appointmentNames[v.status];
export const scheduledAt = (v: Appointment) => new Date(v.date + 'T' + v.start).getTime();
export const canRemind = (v: Appointment, now: number) =>
  (v.status === AppointmentStatus.Pending || v.status === AppointmentStatus.Confirmed) &&
  !v.actualStart &&
  !v.actualEnd &&
  scheduledAt(v) > now;
export const isPast = (v: Appointment, now: number) =>
  !isRunning(v) && (v.status === AppointmentStatus.Completed || scheduledAt(v) < now);
export const timeOf = (stamp: string | number) => {
  const value = new Date(stamp);
  return pad(value.getHours()) + ':' + pad(value.getMinutes());
};

// Subtract the original timestamps before rounding. Offsets can be early or late.
function roundedMinutes(milliseconds: number): number {
  const minutes = Math.round(Math.abs(milliseconds) / 60_000);
  return milliseconds < 0 && minutes !== 0 ? -minutes : minutes;
}
export function elapsedMinutes(v: Appointment, now: number): number | null {
  if (!v.actualStart) return null;
  const end = v.actualEnd ? Date.parse(v.actualEnd) : now;
  const duration = end - Date.parse(v.actualStart);
  return Number.isFinite(duration) ? roundedMinutes(Math.max(0, duration)) : null;
}
export function timings(rows: readonly Appointment[]) {
  const recorded = rows.filter(
    (v) => v.status === AppointmentStatus.Completed && v.actualStart && v.actualEnd,
  );
  const count = recorded.length;
  const avg = (milliseconds: (v: Appointment) => number) => {
    if (!count) return 0;
    const total = recorded.reduce((sum, v) => sum + milliseconds(v), 0);
    return roundedMinutes(total / count);
  };
  return {
    count,
    planned: avg((v) => v.minutes * 60000),
    duration: avg((v) => Date.parse(v.actualEnd!) - Date.parse(v.actualStart!)),
    startOffset: avg((v) => Date.parse(v.actualStart!) - scheduledAt(v)),
  };
}

function visitForStaff(data: ClinicData, id: string, staffId: string) {
  const actor = data.staff.find((person) => person.id === staffId && person.active);
  const v = data.appointments.find((a) => a.id === id);
  if (
    !actor ||
    !v ||
    actor.role === 'Accountant' ||
    (actor.role === 'Dentist' && actor.id !== v.dentistId)
  )
    throw new Error('This action is unavailable in your workspace.');
  return { actor, v };
}

export function undoVisitStart(
  data: ClinicData,
  original: Appointment,
  staffId: string,
  legacyStatus: BookingStatus = AppointmentStatus.Confirmed,
): ClinicData {
  const { v } = visitForStaff(data, original.id, staffId);
  if (
    !isRunning(v) ||
    entryKey(v) !== entryKey(original) ||
    data.plans.some((p) => p.sessions.some((s) => s.appointmentId === v.id))
  )
    throw new Error('This session has changed. Reopen the appointment.');
  const { activeEntry, actualStart, startedBy, ...booking } = v;
  const status = activeEntry?.previousStatus ?? legacyStatus;
  if (status !== AppointmentStatus.Pending && status !== AppointmentStatus.Confirmed)
    throw new Error('Use the session controls to record entry and exit.');
  return {
    ...data,
    appointments: data.appointments.map((a) => (a.id === v.id ? { ...booking, status } : a)),
  };
}

// A single update owns both the visit clock and the associated plan entry.
// Re-read inside the workspace lock to reject stale or concurrent clicks.
export function changeVisitClock(
  data: ClinicData,
  id: string,
  action: 'start' | 'end',
  staffId: string,
  now: Date,
  sessionNote = '',
  expectedEntry?: string,
): ClinicData {
  const { actor, v } = visitForStaff(data, id, staffId);
  const stamp = now.toISOString();
  const plan = data.plans.find((p) => p.id === v.planId);
  let updated: Appointment;
  let plans = data.plans;
  if (action === 'start') {
    if (!canBegin(v, dateKey(now)))
      throw new Error('Only a pending or confirmed visit today can start.');
    if (
      !data.rooms.some((r) => r.active && r.id === v.roomId) ||
      !data.staff.some((d) => d.id === v.dentistId && d.active && d.role === 'Dentist')
    )
      throw new Error('Choose an active dentist and room.');
    if (
      v.planId &&
      (!plan ||
        plan.patientId !== v.patientId ||
        plan.dentistId !== v.dentistId ||
        plan.status !== PlanStatus.InProgress)
    )
      throw new Error('Choose an open plan for this patient and dentist.');
    if (
      data.appointments.some(
        (a) =>
          isRunning(a) &&
          (a.roomId === v.roomId || a.dentistId === v.dentistId || a.patientId === v.patientId),
      )
    )
      throw new Error('The room, dentist or patient is still in another session. End it first.');
    updated = {
      ...v,
      actualStart: stamp,
      startedBy: actor.id,
      activeEntry: {
        id: newId(),
        previousStatus: v.status,
      },
    };
  } else {
    if (!isRunning(v)) throw new Error('This session is not running.');
    if (expectedEntry !== undefined && entryKey(v) !== expectedEntry)
      throw new Error('This session has changed. Reopen the appointment.');
    if (now.getTime() < Date.parse(v.actualStart!))
      throw new Error('Check the device clock. End time precedes entry.');
    const { activeEntry, ...started } = v;
    updated = {
      ...started,
      status: AppointmentStatus.Completed,
      actualEnd: stamp,
      endedBy: actor.id,
    };
    if (plan) {
      if (plan.sessions.some((s) => s.appointmentId === id))
        throw new Error('This session is not running.');
      const entry = {
        id: 'visit-' + id,
        ...(actor.role === 'Receptionist' ? { pendingReview: true } : {}),
        appointmentId: id,
        at: v.actualStart!,
        author: actor.name,
        note: actor.role === 'Receptionist' ? '' : sessionNote.trim(),
      };
      plans = plans.map((p) => (p.id === plan.id ? { ...p, sessions: [entry, ...p.sessions] } : p));
    }
  }
  return {
    ...data,
    plans,
    appointments: data.appointments.map((a) => (a.id === id ? updated : a)),
  };
}
