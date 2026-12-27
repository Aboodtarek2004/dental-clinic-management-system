// Wire values agreed with DentalClinicOS.Contracts.Enums. Keep display labels separate.
export enum enAppointmentStatus {
  Pending = 1,
  Confirmed = 2,
  Completed = 3,
  Cancelled = 4,
  NoShow = 5,
}
export enum enVisitType {
  Consultation = 1,
  FollowUp = 2,
  Treatment = 3,
}
export enum enMedicalHistoryType {
  Disease = 1,
  Medication = 2,
  Surgery = 3,
  ClinicalNote = 4,
  Other = 5,
}
export enum enAllergyType {
  Drug = 1,
  Food = 2,
  Material = 3,
  Environmental = 4,
  Other = 5,
}
export enum enAllergySeverity {
  Unknown = 0,
  Mild = 1,
  Moderate = 2,
  Severe = 3,
}
export enum enAllergyStatus {
  Unknown = 0,
  Active = 1,
  Inactive = 2,
  Resolved = 3,
}
export enum enToothProblemType {
  Caries = 1,
  Pulpitis = 2,
  Fracture = 3,
  NonRestorableTooth = 4,
  Calculus = 5,
  Filling = 6,
  Crown = 7,
  RootCanal = 8,
  Missing = 9,
  Implant = 10,
  Bridge = 11,
  Impacted = 12,
  Unerupted = 13,
  Extracted = 14,
  Other = 15,
}
export enum enToothSurface {
  Mesial = 1,
  Distal = 2,
  Buccal = 3,
  Lingual = 4,
  Occlusal = 5,
  Incisal = 6,
  Facial = 7,
  Palatal = 8,
}
export enum TreatmentPlanStatus {
  InProgress = 1,
  Completed = 2,
  Cancelled = 3,
}

function codes<T extends number>(values: Record<string, string | T>): T[] {
  return Object.values(values).filter((v): v is T => typeof v === 'number');
}

export const medicalHistoryTypes = codes<enMedicalHistoryType>(enMedicalHistoryType);
export const historyTypeNames: Record<enMedicalHistoryType, string> = {
  [enMedicalHistoryType.Disease]: 'Disease',
  [enMedicalHistoryType.Medication]: 'Medication',
  [enMedicalHistoryType.Surgery]: 'Surgery',
  [enMedicalHistoryType.ClinicalNote]: 'Clinical note',
  [enMedicalHistoryType.Other]: 'Other',
};

export const allergyTypes = codes<enAllergyType>(enAllergyType);
export const severities = codes<enAllergySeverity>(enAllergySeverity);
export const allergyStatuses = codes<enAllergyStatus>(enAllergyStatus);

export const appointmentStatuses = codes<enAppointmentStatus>(enAppointmentStatus);
export const appointmentNames: Record<enAppointmentStatus, string> = {
  [enAppointmentStatus.Pending]: 'Pending',
  [enAppointmentStatus.Confirmed]: 'Confirmed',
  [enAppointmentStatus.Completed]: 'Completed',
  [enAppointmentStatus.Cancelled]: 'Cancelled',
  [enAppointmentStatus.NoShow]: 'No-Show',
};

export const visitTypes = codes<enVisitType>(enVisitType);
export const visitNames: Record<enVisitType, string> = {
  [enVisitType.Consultation]: 'Consultation',
  [enVisitType.FollowUp]: 'Follow-up',
  [enVisitType.Treatment]: 'Treatment',
};

export const conditions = codes<enToothProblemType>(enToothProblemType);
export const problemNames: Record<enToothProblemType, string> = {
  [enToothProblemType.Caries]: 'Caries',
  [enToothProblemType.Pulpitis]: 'Pulpitis',
  [enToothProblemType.Fracture]: 'Fracture',
  [enToothProblemType.NonRestorableTooth]: 'Non-restorable tooth',
  [enToothProblemType.Calculus]: 'Calculus',
  [enToothProblemType.Filling]: 'Filling',
  [enToothProblemType.Crown]: 'Crown',
  [enToothProblemType.RootCanal]: 'Root canal',
  [enToothProblemType.Missing]: 'Missing',
  [enToothProblemType.Implant]: 'Implant',
  [enToothProblemType.Bridge]: 'Bridge',
  [enToothProblemType.Impacted]: 'Impacted',
  [enToothProblemType.Unerupted]: 'Unerupted',
  [enToothProblemType.Extracted]: 'Extracted',
  [enToothProblemType.Other]: 'Other',
};

export const toothSurfaces = codes<enToothSurface>(enToothSurface);
export const surfaceNames: Record<enToothSurface, string> = {
  [enToothSurface.Mesial]: 'Mesial',
  [enToothSurface.Distal]: 'Distal',
  [enToothSurface.Buccal]: 'Buccal',
  [enToothSurface.Lingual]: 'Lingual',
  [enToothSurface.Occlusal]: 'Occlusal',
  [enToothSurface.Incisal]: 'Incisal',
  [enToothSurface.Facial]: 'Facial',
  [enToothSurface.Palatal]: 'Palatal',
};

export const planStatuses = codes<TreatmentPlanStatus>(TreatmentPlanStatus);
export const planNames: Record<TreatmentPlanStatus, string> = {
  [TreatmentPlanStatus.InProgress]: 'In Progress',
  [TreatmentPlanStatus.Completed]: 'Completed',
  [TreatmentPlanStatus.Cancelled]: 'Cancelled',
};
export function conditionName(value: enToothProblemType | null | undefined) {
  return value == null ? 'Sound' : problemNames[value];
}
