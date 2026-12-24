import type { Appointment, ClinicData } from './models';
import { dateKey, pad } from './date';

export const isRunning = (visit: Appointment) => Boolean(visit.actualStart && !visit.actualEnd);
export const canBegin = (v: Appointment, today: string) =>
  v.date === today && !v.actualStart && (v.status === 'Confirmed' || v.status === 'Pending');
export const scheduledAt = (v: Appointment) => new Date(v.date + 'T' + v.start).getTime();
export const isPast = (v: Appointment, now: number) =>
  !isRunning(v) && (v.status === 'Completed' || scheduledAt(v) < now);
export const timeOf = (stamp: string) => {
  const value = new Date(stamp);
  return [value.getHours(), value.getMinutes(), value.getSeconds()].map(pad).join(':');
};
export function elapsed(v: Appointment, now: number): string {
  if (!v.actualStart) return '—';
  const s = Math.max(
    0,
    Math.floor(((v.actualEnd ? Date.parse(v.actualEnd) : now) - Date.parse(v.actualStart)) / 1000),
  );
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(pad).join(':');
}
export function timings(rows: readonly Appointment[]) {
  const recorded = rows.filter((v) => v.status === 'Completed' && v.actualStart && v.actualEnd);
  const count = recorded.length;
  const avg = (milliseconds: (v: Appointment) => number) => {
    if (!count) return 0;
    const totalMinutes = recorded.reduce((sum, v) => sum + milliseconds(v), 0) / 60_000;
    return Math.round((totalMinutes / count) * 10) / 10;
  };
  return {
    count,
    planned: avg((v) => v.minutes * 60000),
    duration: avg((v) => Date.parse(v.actualEnd!) - Date.parse(v.actualStart!)),
    startOffset: avg((v) => Date.parse(v.actualStart!) - scheduledAt(v)),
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
): ClinicData {
  const actor = data.staff.find((person) => person.id === staffId && person.active);
  const v = data.appointments.find((a) => a.id === id);
  if (
    !actor ||
    !v ||
    actor.role === 'Accountant' ||
    (actor.role === 'Dentist' && actor.id !== v.dentistId)
  )
    throw new Error('This action is unavailable in your workspace.');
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
        ['Completed', 'Cancelled'].includes(plan.status))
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
    updated = { ...v, status: 'With dentist', actualStart: stamp, startedBy: actor.id };
    if (plan?.status === 'Planned')
      plans = plans.map((p) => (p.id === plan.id ? { ...p, status: 'In Progress' } : p));
  } else {
    if (!isRunning(v) || v.status !== 'With dentist')
      throw new Error('This session is not running.');
    if (now.getTime() < Date.parse(v.actualStart!))
      throw new Error('Check the device clock. End time precedes entry.');
    updated = { ...v, status: 'Completed', actualEnd: stamp, endedBy: actor.id };
    if (plan) {
      const entry = {
        id: 'visit-' + id,
        appointmentId: id,
        at: v.actualStart!,
        author: actor.name,
        note: sessionNote.trim(),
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
