import type { Laboratory, LabOrder } from './laboratory';
import type { Accounts } from './accounts';

export const roles = ['Clinic administrator', 'Dentist', 'Receptionist', 'Accountant'] as const;
export type Role = (typeof roles)[number];
export interface Staff {
  id: string;
  name: string;
  role: Role;
  email: string;
  active: boolean;
  start: string;
  end: string;
}
export enum AllergyType {
  Drug = 1,
  Food = 2,
  Material = 3,
  Environmental = 4,
  Other = 5,
}
export enum AllergySeverity {
  Unknown = 0,
  Mild = 1,
  Moderate = 2,
  Severe = 3,
}
export enum AllergyStatus {
  Unknown = 0,
  Active = 1,
  Inactive = 2,
  Resolved = 3,
}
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
export interface Patient {
  id: string;
  name: string;
  phone: string;
  email: string;
  birthDate: string;
  allergies: Allergy[];
  medications: string;
  history: string;
  registered: string;
}
export const appointmentStatuses = [
  'Pending',
  'Confirmed',
  'With dentist',
  'Completed',
  'Cancelled',
  'No-Show',
] as const;
export type AppointmentStatus = (typeof appointmentStatuses)[number];
export interface Appointment {
  roomId: string;
  planId?: string;
  procedureId?: string;
  actualStart?: string;
  actualEnd?: string;
  startedBy?: string;
  endedBy?: string;
  id: string;
  patientId: string;
  dentistId: string;
  type: string;
  date: string;
  start: string;
  minutes: number;
  status: AppointmentStatus;
  notes: string;
}
export interface WaitEntry {
  id: string;
  patientId: string;
  type: string;
  dentistId: string;
  date: string;
}
export const conditions = ['Sound', 'Decay', 'Filling', 'Crown', 'Root canal', 'Missing'] as const;
export type Condition = (typeof conditions)[number];
export interface Finding {
  id: string;
  patientId: string;
  tooth: number;
  condition: Condition;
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
export const planStatuses = ['Planned', 'In Progress', 'Completed', 'Cancelled'] as const;
export type PlanStatus = (typeof planStatuses)[number];
export interface Procedure {
  id?: string;
  status?: 'Completed' | 'Cancelled' | 'Planned';
  label: string;
  tooth: number | null;
  fee: number;
} // Monetary amounts use integer fils (1 JOD = 1,000 fils).
export interface PlanSession {
  id: string;
  labOrderId?: string;
  appointmentId?: string;
  at: string;
  note: string;
  author: string;
}
export interface Plan {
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
export interface Invoice {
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
  plans: Plan[];
  invoices: Invoice[];
  claims: Claim[];
  inventory: StockItem[];
  providers: Provider[];
  policies: Policy[];
}
