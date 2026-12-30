import { appointmentStatuses, visitTypes } from '../contracts';
import { newId } from '../date';
import {
  AppointmentStatus,
  PlanStatus,
  type Appointment,
  type ClinicData,
  type Staff,
} from '../models';
import { validSessionLinks } from '../plan-sessions';
import { occupiesSlot, scheduleError } from '../scheduling';
import { isRunning } from '../visit-timing';
import { unavailable } from './guards';

export function saveRoom(
  data: ClinicData,
  name: string,
  id: string,
  active: boolean,
  today: string,
): ClinicData {
  const label = name.trim();
  if (!label || data.rooms.some((r) => r.id !== id && r.name.toLowerCase() === label.toLowerCase()))
    throw new Error('Enter a unique room name.');

  if (!active) {
    const anotherRoom = data.rooms.some((r) => r.active && r.id !== id);
    const inUse = data.appointments.some(
      (visit) =>
        visit.roomId === id &&
        (isRunning(visit) ||
          (visit.date >= today &&
            [AppointmentStatus.Confirmed, AppointmentStatus.Pending].includes(visit.status))),
    );
    if (!anotherRoom || inUse)
      throw new Error('Keep one room open and reschedule its visits before closing a room.');
  }
  const rooms = id
    ? data.rooms.map((room) => (room.id === id ? { ...room, name: label, active } : room))
    : [...data.rooms, { id: newId(), name: label, active }];
  return { ...data, rooms };
}

function checkPlan(data: ClinicData, visit: Appointment, previous?: Appointment) {
  const plan = data.plans.find((p) => p.id === visit.planId);
  const booked = occupiesSlot(visit.status);
  if (
    visit.planId &&
    booked &&
    (!plan ||
      plan.patientId !== visit.patientId ||
      plan.dentistId !== visit.dentistId ||
      plan.status !== PlanStatus.InProgress)
  )
    throw new Error('Choose an open plan for this patient and dentist.');

  // Cancelling a legacy booking must work even if its procedures are now closed.
  if (!visit.procedureIds?.length) return;
  const unchanged =
    previous &&
    previous.patientId === visit.patientId &&
    previous.planId === visit.planId &&
    JSON.stringify(previous.procedureIds) === JSON.stringify(visit.procedureIds);
  if (!booked && unchanged) return;
  if (!plan || !validSessionLinks(plan, visit.procedureIds))
    throw new Error('Select a procedure in the linked plan.');
}

interface BookingContext {
  profile: Staff;
  today: string;
  waitingId?: string;
  outsideHours: (start: string, end: string) => string;
}

export function saveAppointment(
  data: ClinicData,
  visit: Appointment,
  { profile, today, waitingId, outsideHours }: BookingContext,
): ClinicData {
  if (!data.patients.some((p) => p.id === visit.patientId))
    throw new Error('Choose a registered patient.');
  if (!appointmentStatuses.includes(visit.status) || !visitTypes.includes(visit.type))
    throw new Error('Select a patient and complete the appointment details.');

  const previous = data.appointments.find((a) => a.id === visit.id);
  if (
    previous?.actualStart ||
    visit.activeEntry ||
    visit.actualStart ||
    visit.actualEnd ||
    visit.status === AppointmentStatus.Completed
  )
    throw new Error('Use the session controls to record entry and exit.');
  if ((previous && previous.date < today) || visit.date < today)
    throw new Error('Past appointments are read-only.');
  if (!data.rooms.some((r) => r.id === visit.roomId && r.active))
    throw new Error('Choose an active dentist and room.');
  if (
    profile.role === 'Accountant' ||
    (profile.role === 'Dentist' &&
      (visit.dentistId !== profile.id || (previous && previous.dentistId !== profile.id)))
  )
    throw new Error(unavailable);

  checkPlan(data, visit, previous);
  const dentist = data.staff.find((p) => p.id === visit.dentistId);
  const error = scheduleError(visit, data.appointments, dentist, outsideHours);
  if (error) throw new Error(error);
  if (waitingId && !data.waiting.some((w) => w.id === waitingId && w.patientId === visit.patientId))
    throw new Error('This waiting-list entry has already been booked.');

  return {
    ...data,
    appointments: [...data.appointments.filter((a) => a.id !== visit.id), visit],
    waiting: waitingId ? data.waiting.filter((w) => w.id !== waitingId) : data.waiting,
  };
}
