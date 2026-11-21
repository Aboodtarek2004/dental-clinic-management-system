import { Appointment, Staff } from './models';
import { minutesAt } from './date';
export function occupiesSlot(status: Appointment['status']): boolean {
  return status !== 'Cancelled' && status !== 'No-Show';
}
export function scheduleError(
  visit: Appointment,
  existing: readonly Appointment[],
  dentist?: Staff,
  outsideHours = (start: string, end: string) =>
    `Choose a time within the dentist’s working hours (${start}–${end}).`,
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
    if (other.dentistId !== visit.dentistId && other.patientId !== visit.patientId) return false;
    const otherStart = minutesAt(other.start);
    return start < otherStart + other.minutes && otherStart < end;
  });
  if (!conflict) return '';
  return conflict.dentistId === visit.dentistId
    ? 'This dentist already has a visit at that time.'
    : 'This patient already has a visit at that time.';
}
