import { visitNames } from './contracts';
import {
  AppointmentStatus,
  PlanStatus,
  ToothProblem,
  VisitType,
  type BookingStatus,
  type ClinicData,
} from './models';

function visitType(value: VisitType | string): VisitType {
  if (typeof value === 'number') return value;
  switch (value) {
    case 'Checkup':
    case 'Consultation':
      return VisitType.Consultation;
    case 'Follow-up':
    case 'Crown review':
      return VisitType.FollowUp;
    default:
      return VisitType.Treatment;
  }
}

function visitFields(value: VisitType | string) {
  const type = visitType(value);
  return typeof value === 'string' && value !== visitNames[type]
    ? { type, legacyVisitType: value }
    : { type };
}

function booking(value: BookingStatus | string): BookingStatus {
  return value === 'Pending' || value === AppointmentStatus.Pending
    ? AppointmentStatus.Pending
    : AppointmentStatus.Confirmed;
}

function visitStatus(value: AppointmentStatus | string, previous?: BookingStatus) {
  if (typeof value === 'number') return value;
  switch (value) {
    case 'With dentist':
      return previous ?? AppointmentStatus.Confirmed;
    case 'Completed':
      return AppointmentStatus.Completed;
    case 'Cancelled':
      return AppointmentStatus.Cancelled;
    case 'No-Show':
      return AppointmentStatus.NoShow;
    default:
      return booking(value);
  }
}

function planStatus(value: PlanStatus | string) {
  if (typeof value === 'number') return value;
  if (value === 'Completed') return PlanStatus.Completed;
  if (value === 'Cancelled') return PlanStatus.Cancelled;
  // Both "Planned" and "In Progress" represent open plans.
  return PlanStatus.InProgress;
}

function problem(value: ToothProblem | string | null) {
  if (typeof value !== 'string') return value;
  switch (value) {
    case 'Sound':
      return null;
    case 'Decay':
      return ToothProblem.Caries;
    case 'Filling':
      return ToothProblem.Filling;
    case 'Crown':
      return ToothProblem.Crown;
    case 'Root canal':
      return ToothProblem.RootCanal;
    case 'Missing':
      return ToothProblem.Missing;
    default:
      return ToothProblem.Other;
  }
}

// Convert only the stored collections. The rest are generated from the anchor date.
export function upgradeCodes(changes: Partial<ClinicData>): Partial<ClinicData> {
  const result = { ...changes };
  if (changes.appointments)
    result.appointments = changes.appointments.map((v) => {
      const previous = v.activeEntry && booking(v.activeEntry.previousStatus);
      return {
        ...v,
        ...(v.activeEntry && previous
          ? { activeEntry: { id: v.activeEntry.id, previousStatus: previous } }
          : {}),
        ...visitFields(v.type),
        status: visitStatus(v.status, previous),
      };
    });
  if (changes.waiting)
    result.waiting = changes.waiting.map((w) => ({ ...w, ...visitFields(w.type) }));
  if (changes.plans)
    result.plans = changes.plans.map((p) => ({ ...p, status: planStatus(p.status) }));
  if (changes.findings)
    result.findings = changes.findings.map((f) => ({ ...f, condition: problem(f.condition) }));
  return result;
}
