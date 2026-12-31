import {
  enAppointmentStatus as AppointmentStatus,
  enVisitType as VisitType,
  enMedicalHistoryType as MedicalHistoryType,
  enAllergyType as AllergyType,
  enAllergySeverity as AllergySeverity,
  enAllergyStatus as AllergyStatus,
  enToothProblemType as ToothProblem,
  enToothSurface as ToothSurface,
  TreatmentPlanStatus as PlanStatus,
} from './contracts';
import type { Laboratory, LabOrder } from './laboratory';
import type { Accounts } from './accounts';
import type { PersonName } from './person-name';

export const roles = ['Clinic administrator', 'Dentist', 'Receptionist', 'Accountant'] as const;
export type Role = (typeof roles)[number];
export interface Staff extends PersonName {
  id: string;
  role: Role;
  email: string;
  active: boolean;
  start: string;
  end: string;
}
export {
  AppointmentStatus,
  VisitType,
  MedicalHistoryType,
  AllergyType,
  AllergySeverity,
  AllergyStatus,
  ToothProblem,
  ToothSurface,
  PlanStatus,
};
export {
  appointmentStatuses,
  visitTypes,
  conditions,
  toothSurfaces,
  planStatuses,
} from './contracts';
export interface Allergy {
  id: string;
  allergen: string;
  type: AllergyType;
  severity: AllergySeverity;
  status: AllergyStatus;
  reaction: string;
  updatedAt: string;
  author: string;
}
export interface Room {
  id: string;
  name: string;
  active: boolean;
}
export interface Patient extends PersonName {
  id: string;
  phone: string;
  email: string;
  birthDate: string;
  allergies: Allergy[];
  medications: string;
  history: string;
  registered: string;
}
export type BookingStatus = AppointmentStatus.Pending | AppointmentStatus.Confirmed;
export interface Appointment {
  roomId: string;
  planId?: string;
  /** Earlier V2 bookings could suggest procedures. Never infer completion from these. */
  procedureIds?: string[];
  actualStart?: string;
  /** Only present during a visit. An older running visit may predate this snapshot. */
  activeEntry?: {
    id: string;
    previousStatus: BookingStatus;
  };
  actualEnd?: string;
  startedBy?: string;
  endedBy?: string;
  id: string;
  patientId: string;
  dentistId: string;
  type: VisitType;
  /** Original detail retained for older browser records only. */
  legacyVisitType?: string;
  date: string;
  start: string;
  minutes: number;
  status: AppointmentStatus;
  notes: string;
}
export interface WaitEntry {
  id: string;
  patientId: string;
  type: VisitType;
  /** Original detail retained for older browser records only. */
  legacyVisitType?: string;
  dentistId: string;
  date: string;
}
// A nullable condition preserves older "Sound" observations without inventing a problem code.
export type Condition = ToothProblem | null;
export interface Finding {
  id: string;
  patientId: string;
  tooth: number;
  condition: Condition;
  surface?: ToothSurface | null;
  note: string;
  at: string;
  author: string;
}
export interface ClinicalNote {
  id: string;
  patientId: string;
  text: string;
  at: string;
  author: string;
}
export interface MedicalHistoryEntry {
  historyId: number;
  patientId: string;
  type: MedicalHistoryType;
  description: string;
  /** Older free-text fields did not record a date. */
  recordedAt: string | null;
  resolvedAt: string | null;
  author?: string;
}
export type HistoryDraft = Pick<MedicalHistoryEntry, 'type' | 'description'> & {
  resolved?: boolean;
};
export interface Procedure {
  id?: string;
  expectedSessions?: number;
  completedSessionId?: string;
  status?: 'Completed' | 'Cancelled' | 'Planned';
  label: string;
  tooth: number | null;
  fee: number;
} // Monetary amounts use integer fils (1 JOD = 1,000 fils).
export interface PlanSession {
  id: string;
  /** Existing explicit links are preserved. New completions use Procedure.completedSessionId. */
  procedureIds?: string[];
  pendingReview?: boolean;
  labOrderId?: string;
  appointmentId?: string;
  at: string;
  note: string;
  author: string;
}
export interface Plan {
  /** Earlier V2 workspaces stored a single estimate for the whole plan. */
  expectedSessions?: number;
  id: string;
  patientId: string;
  dentistId: string;
  title: string;
  status: PlanStatus;
  date: string;
  procedures: Procedure[];
  sessions: PlanSession[];
}
export interface Payment {
  claimId?: string;
  id: string;
  requestId?: string;
  payer: 'Patient' | 'Insurer';
  amount: number;
  method: string;
  date: string;
}
export interface InvoiceCommission {
  doctorId: string;
  percent: number;
  standaloneCompleted: boolean;
  fixed?: { amount: number; shares: Record<string, number> };
}
export interface InsuranceShare {
  /** Empty for invoice-only cover. In that case, provider and member identify the insurer. */
  policyId: string;
  provider?: string;
  member?: string;
  amount: number;
  /** Absent when the invoice specifies a fixed amount in fils. */
  percent?: number;
}
export interface Invoice {
  coverage?: InsuranceShare[];
  /** Earlier invoices stored one policy directly. */
  policyId?: string;
  doctorCommission?: InvoiceCommission;
  requestId?: string;
  id: string;
  patientId: string;
  planId: string | null;
  date: string;
  items: Procedure[];
  discount: number;
  insurerShare: number;
  payments: Payment[];
}
export const claimStatuses = [
  'Draft',
  'Submitted',
  'Under Review',
  'Approved',
  'Partially Approved',
  'Rejected',
  'Paid',
] as const;
export type ClaimStatus = (typeof claimStatuses)[number];
export interface Claim {
  policyId?: string;
  id: string;
  invoiceId: string;
  provider: string;
  member: string;
  requested: number;
  approved: number;
  status: ClaimStatus;
}
export interface Provider {
  id: string;
  name: string;
  email: string;
  phone: string;
}
export interface Policy {
  id: string;
  patientId: string;
  providerId: string;
  member: string;
  start: string;
  end: string;
  percent: number;
  limit: number;
}
export interface StockMovement {
  cost?: number;
  receiptId?: string;
  id: string;
  date: string;
  delta: number;
  note: string;
}
export interface StockItem {
  valueFils?: number;
  lots?: { batch: string; expiry: string; quantity: number }[];
  id: string;
  name: string;
  category: string;
  unit: string;
  supplier: string;
  batch: string;
  expiry: string;
  onHand: number;
  minimum: number;
  unitCost: number;
  movements: StockMovement[];
}
export interface ClinicData extends Accounts {
  customCategories?: Partial<Record<'inventory' | 'expenses', string[]>>;
  /** Absent in older workspaces, which used per-invoice commissions. */
  doctorCommissions?: boolean;
  rooms: Room[];
  removed?: { patients?: Patient[]; invoices?: Invoice[]; labOrders?: LabOrder[] };
  laboratories: Laboratory[];
  labOrders: LabOrder[];
  patients: Patient[];
  staff: Staff[];
  appointments: Appointment[];
  waiting: WaitEntry[];
  findings: Finding[];
  notes: ClinicalNote[];
  medicalHistory: MedicalHistoryEntry[];
  plans: Plan[];
  invoices: Invoice[];
  claims: Claim[];
  inventory: StockItem[];
  providers: Provider[];
  policies: Policy[];
}
