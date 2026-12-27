# Dental Clinic OS enum codes

The Angular client uses [these numeric enums](../frontend/src/app/core/contracts.ts) for the .NET contracts under `DentalClinicOS.Contracts.Enums`. Send JSON numbers for these fields. English and Arabic labels are for display only. Keep both `Unknown` values as the number `0`.

| Namespace suffix | .NET enum | Angular fields | Members |
| --- | --- | --- | --- |
| `Appointments` | `enAppointmentStatus` | `Appointment.status`, `activeEntry.previousStatus` (1 or 2) | `Pending = 1`, `Confirmed = 2`, `Completed = 3`, `Cancelled = 4`, `NoShow = 5` |
| `Appointments` | `enVisitType` | `Appointment.type`, `WaitEntry.type` | `Consultation = 1`, `FollowUp = 2`, `Treatment = 3` |
| — | `enMedicalHistoryType` | `MedicalHistoryEntry.type` | `Disease = 1`, `Medication = 2`, `Surgery = 3`, `ClinicalNote = 4`, `Other = 5` |
| `PatientAllergy` | `enAllergyType` | `Allergy.type` | `Drug = 1`, `Food = 2`, `Material = 3`, `Environmental = 4`, `Other = 5` |
| `PatientAllergy` | `enAllergySeverity` | `Allergy.severity` | `Unknown = 0`, `Mild = 1`, `Moderate = 2`, `Severe = 3` |
| `PatientAllergy` | `enAllergyStatus` | `Allergy.status` | `Unknown = 0`, `Active = 1`, `Inactive = 2`, `Resolved = 3` |
| `ThoothFindings` | `enToothProblemType` | `Finding.condition` | `Caries = 1`, `Pulpitis = 2`, `Fracture = 3`, `NonRestorableTooth = 4`, `Calculus = 5`, `Filling = 6`, `Crown = 7`, `RootCanal = 8`, `Missing = 9`, `Implant = 10`, `Bridge = 11`, `Impacted = 12`, `Unerupted = 13`, `Extracted = 14`, `Other = 15` |
| `ToothSurface` | `enToothSurface` | `Finding.surface` | `Mesial = 1`, `Distal = 2`, `Buccal = 3`, `Lingual = 4`, `Occlusal = 5`, `Incisal = 6`, `Facial = 7`, `Palatal = 8` |
| `TreatmentPlans` | `TreatmentPlanStatus` | `Plan.status` | `InProgress = 1`, `Completed = 2`, `Cancelled = 3` |

## How to read these values

- A running visit has `actualStart` and no `actualEnd`. Its booking status stays pending or confirmed. The interface displays **With dentist** until checkout or undo. Checkout sets the status to `3`.
- Plan status covers the entire treatment plan. Individual procedure outcomes and laboratory stages have separate fields and keep their existing values.
- A finding requires a problem. Use `null` or omit `surface` when no single surface applies. For example, `{"tooth":16,"condition":1,"surface":5}` records caries on the occlusal surface of tooth 16.
- The connected client checks the codes when it loads collections. A .NET service must return numeric codes and validate incoming requests. See the [API integration notes](backend-integration.md) for the remaining server work.

## Existing browser data

The demo reads earlier V2 snapshots and saves the numeric form on the next successful edit. It maps checkups and consultations to Consultation, crown reviews and follow-ups to FollowUp, and cleaning, orthodontics and restorations to Treatment. Previously stored visit details remain available in the visit list. Both Planned and In Progress become InProgress. A running visit without a stored prior status falls back to Confirmed and asks for the prior status on undo.

The old Decay label becomes Caries. Old Sound observations retain their notes with a null condition. Sound is a chart label with no problem code. Snapshot version 6 preserves clinical notes as type 4, medication text as type 2 and unclassified history as type 5. Procedure outcomes, laboratory orders and financial records stay unchanged.

The [contract tests](../frontend/src/app/core/contracts.spec.ts) check every code and the demo migration. The [HTTP tests](../frontend/src/app/core/api/clinic-resources.spec.ts) verify numeric requests and rejection of unsupported values.
