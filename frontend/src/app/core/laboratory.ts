import type { Plan, Role } from './models';
import { shiftDay, timestampDate } from './date';

export const labWorkTypes = [
  'Dental crown',
  'Dental bridge',
  'Implant crown',
  'Custom abutment',
  'Denture',
  'Veneer',
  'Orthodontic appliance',
  'Surgical guide',
] as const;
export type LabWorkType = (typeof labWorkTypes)[number];
export const labStatuses = [
  'Draft',
  'Sent to laboratory',
  'Accepted',
  'In Progress',
  'Ready for delivery',
  'Delivered to clinic',
  'Fitted / completed',
  'Revision required',
  'Cancelled',
] as const;
export type LabStatus = (typeof labStatuses)[number];
export const labFileTypes = [
  'Dental impression',
  'Intraoral scan',
  'Clinical photo',
  'Supporting document',
] as const;
export type LabFileType = (typeof labFileTypes)[number];
export interface LabAttachment {
  id: string;
  name: string;
  category: LabFileType;
  date: string;
}
export interface Laboratory {
  id: string;
  name: string;
  contact: string;
  phone: string;
  email: string;
  address: string;
  services: LabWorkType[];
  notes: string;
  attachments: LabAttachment[];
}
export interface LabOrderSpecs {
  patientId: string;
  planId: string;
  laboratoryId: string;
  workType: LabWorkType;
  teeth: number[];
  material: string;
  shade: string;
  quantity: number;
  implant: string;
  instructions: string;
  dueDate: string;
}
export interface LabEvent {
  id: string;
  at: string;
  author: string;
  action:
    | LabStatus
    | 'Status corrected'
    | 'Order note'
    | 'Specifications updated'
    | 'Lab cost updated'
    | 'Delivery rescheduled';
  note: string;
  correction?: {
    from: LabStatus;
    to: LabStatus;
    restoreEventId: string;
  };
  deliveryDate?: string;
  dueDate?: string;
  costChange?: number;
}
export interface LabPayment {
  id: string;
  amount: number;
  date: string;
  method: string;
  author: string;
}
export interface LabOrder extends LabOrderSpecs {
  id: string;
  createdDate: string;
  deliveredDate: string;
  status: LabStatus;
  cost: number;
  attachments: LabAttachment[];
  history: LabEvent[];
  payments: LabPayment[];
}
export const labStages = labStatuses.slice(0, 7);
export const labActionLabels: Record<LabStatus, string> = {
  Draft: 'Draft',
  'Sent to laboratory': 'Mark as sent',
  Accepted: 'Confirm acceptance',
  'In Progress': 'Start work',
  'Ready for delivery': 'Mark ready',
  'Delivered to clinic': 'Receive at clinic',
  'Fitted / completed': 'Confirm fitting',
  'Revision required': 'Request revision',
  Cancelled: 'Cancel order',
};
const transitions: Record<LabStatus, LabStatus[]> = {
  Draft: ['Sent to laboratory', 'Cancelled'],
  'Sent to laboratory': ['Accepted', 'Cancelled'],
  Accepted: ['In Progress', 'Revision required', 'Cancelled'],
  'In Progress': ['Ready for delivery', 'Revision required', 'Cancelled'],
  'Ready for delivery': ['Delivered to clinic', 'Revision required', 'Cancelled'],
  'Delivered to clinic': ['Fitted / completed', 'Revision required', 'Cancelled'],
  'Revision required': ['In Progress', 'Cancelled'],
  'Fitted / completed': [],
  Cancelled: [],
};
export function nextLabStatuses(status: LabStatus, role: Role): LabStatus[] {
  if (role === 'Accountant') return [];
  if (role === 'Receptionist')
    return transitions[status].filter(
      (s) => !['Fitted / completed', 'Revision required', 'Cancelled'].includes(s),
    );
  return transitions[status];
}
export type LabStep = LabEvent & { action: LabStatus };

export function isLabStep(event: LabEvent): event is LabStep {
  return labStatuses.some((status) => status === event.action);
}

// Keep the full audit log. A correction returns to a specific occurrence of a
// stage, so a second delivery after a remake keeps its own date and history.
export function labStatusPath(order: LabOrder) {
  const steps: LabStep[] = [];
  for (const event of order.history) {
    if (isLabStep(event)) {
      steps.push(event);
    } else if (event.action === 'Status corrected') {
      const correction = event.correction;
      if (!correction || steps.at(-1)?.action !== correction.from) return [];
      const index = steps.findIndex((s) => s.id === correction.restoreEventId);
      if (index < 0 || steps[index].action !== correction.to) return [];
      steps.length = index + 1;
    }
  }
  return steps.at(-1)?.action === order.status ? steps : [];
}

export function labCorrectionTargets(order: LabOrder, role: Role) {
  const targets: LabStep[] = [];
  if (role === 'Accountant' || order.status === 'Draft') return targets;
  const steps = labStatusPath(order);
  const seen = new Set<LabStatus>([order.status]);
  for (let i = steps.length - 1; i > 0; i--) {
    const previous = steps[i - 1];
    // Only allow undoing transitions this role is permitted to make.
    if (!nextLabStatuses(previous.action, role).includes(steps[i].action)) break;
    if (seen.has(previous.action)) continue;
    seen.add(previous.action);
    targets.push(previous);
  }
  return targets;
}

// Notes, payments and cost edits should not invalidate a pending correction.
export function labStatusVersion(order: LabOrder) {
  for (let i = order.history.length - 1; i >= 0; i--) {
    const event = order.history[i];
    if (event.action === 'Status corrected' || isLabStep(event)) return event.id;
  }
  return '';
}

export const openLabOrder = (order: LabOrder) =>
  order.status !== 'Cancelled' && order.status !== 'Fitted / completed';
export function labDeadline(order: LabOrder, today: string): 'Overdue' | 'Due within 7 days' | '' {
  if (!openLabOrder(order) || order.deliveredDate) return '';
  if (order.dueDate < today) return 'Overdue';
  return order.dueDate <= shiftDay(today, 7) ? 'Due within 7 days' : '';
}
export function labNeedsAttention(
  order: LabOrder,
  today: string,
  role: Role = 'Clinic administrator',
): boolean {
  const awaitingFitting =
    order.status === 'Delivered to clinic' &&
    (role === 'Dentist' || role === 'Clinic administrator');
  return (
    !!labDeadline(order, today) ||
    order.status === 'Revision required' ||
    order.status === 'Ready for delivery' ||
    awaitingFitting
  );
}
export function visibleLabOrders(
  orders: LabOrder[],
  plans: Plan[],
  role: Role,
  staffId: string,
): LabOrder[] {
  if (role !== 'Dentist') return orders;
  const allowed = new Set(plans.filter((p) => p.dentistId === staffId).map((p) => p.id));
  return orders.filter((o) => allowed.has(o.planId));
}
export const labPaid = (order: LabOrder) => order.payments.reduce((sum, p) => sum + p.amount, 0);
export function labTotals(orders: LabOrder[]) {
  const cost = orders.reduce((sum, o) => sum + o.cost, 0);
  const paid = orders.reduce((sum, o) => sum + labPaid(o), 0);
  return { cost, paid, balance: cost - paid };
}
// Costs follow the date recorded or adjusted. Payments follow the actual payment date.
export function labExpenseActivity(order: LabOrder, start: string, end: string) {
  const row = { cost: 0, paid: 0, balance: 0 };
  for (const event of order.history) {
    const day = timestampDate(event.at);
    if (!event.costChange || day > end) continue;
    row.balance += event.costChange;
    if (day >= start) row.cost += event.costChange;
  }
  for (const p of order.payments) {
    if (p.date > end) continue;
    row.balance -= p.amount;
    if (p.date >= start) row.paid += p.amount;
  }
  return row;
}
