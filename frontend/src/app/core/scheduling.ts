import { AppointmentStatus, Appointment, Staff } from './models';
import { clockAt, dateKey, formatClock, minutesAt } from './date';
export function occupiesSlot(status: Appointment['status']): boolean {
  return status !== AppointmentStatus.Cancelled && status !== AppointmentStatus.NoShow;
}
export function scheduleError(
  visit: Appointment,
  existing: readonly Appointment[],
  dentist?: Staff,
  outsideHours = (start: string, end: string) =>
    `Choose a time within the dentist’s working hours (${formatClock(start)}–${formatClock(end)}).`,
): string {
  if (!dentist || dentist.role !== 'Dentist') return 'Choose a dentist.';
  if (!occupiesSlot(visit.status)) return '';
  if (!dentist.active) return 'Choose an active dentist.';
  const start = minutesAt(visit.start);
  const end = start + visit.minutes;
  if (
    !Number.isFinite(start) ||
    !Number.isInteger(visit.minutes) ||
    visit.minutes <= 0 ||
    start < minutesAt(dentist.start) ||
    end > minutesAt(dentist.end)
  ) {
    return outsideHours(dentist.start, dentist.end);
  }
  const conflict = existing.find((other) => {
    if (other.id === visit.id || other.date !== visit.date || !occupiesSlot(other.status))
      return false;
    if (
      other.dentistId !== visit.dentistId &&
      other.patientId !== visit.patientId &&
      other.roomId !== visit.roomId
    )
      return false;
    const otherStart = minutesAt(other.start);
    return start < otherStart + other.minutes && otherStart < end;
  });
  if (!conflict) return '';
  return conflict.dentistId === visit.dentistId
    ? 'This dentist already has a visit at that time.'
    : conflict.patientId === visit.patientId
      ? 'This patient already has a visit at that time.'
      : 'This room is already booked at that time.';
}

// Search the selected day only. Prefer the requested room at each start time.
export function firstOpening(
  draft: Appointment,
  bookings: readonly Appointment[],
  dentist: Staff,
  roomIds: readonly string[],
  now: Date,
) {
  if (!draft.date || draft.date < dateKey(now) || !dentist.active || !draft.start) return null;
  const earliest =
    draft.date === dateKey(now)
      ? now.getHours() * 60 + now.getMinutes() + (now.getSeconds() > 0 ? 1 : 0)
      : 0;
  const first =
    Math.ceil(Math.max(earliest, minutesAt(draft.start), minutesAt(dentist.start)) / 5) * 5;
  const rooms = roomIds.includes(draft.roomId)
    ? [draft.roomId, ...roomIds.filter((id) => id !== draft.roomId)]
    : roomIds;
  const daily = bookings.filter((v) => v.date === draft.date);
  for (let t = first; t + draft.minutes <= minutesAt(dentist.end); t += 5) {
    const start = clockAt(t);
    for (const roomId of rooms) {
      if (
        !scheduleError(
          { ...draft, roomId, start, status: AppointmentStatus.Confirmed },
          daily,
          dentist,
        )
      )
        return { start, roomId };
    }
  }
  return null;
}
