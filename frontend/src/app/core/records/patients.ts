import { validateAllergies } from '../allergies';
import { nextId } from '../date';
import { historyRecord, nextHistoryId } from '../medical-history';
import type { ClinicData, HistoryDraft, MedicalHistoryEntry, Patient } from '../models';
import { savePerson } from '../person-name';
import { staleRecord, unavailable } from './guards';

export function savePatient(
  state: ClinicData,
  patient: Omit<Patient, 'name'>,
  history: HistoryDraft[],
  clinical: boolean,
) {
  const prior = patient.id ? state.patients.find((p) => p.id === patient.id) : undefined;
  if (patient.id && !prior) throw new Error(staleRecord);
  const id =
    patient.id || nextId('P-', [...state.patients, ...(state.removed?.patients ?? [])], 1042);
  if (history.length && (prior || !clinical)) throw new Error(unavailable);
  const saved = {
    ...savePerson(patient, prior?.name),
    id,
    allergies: prior?.allergies ?? (clinical ? patient.allergies : []),
  };
  validateAllergies(saved.allergies);
  if (prior) {
    saved.medications = prior.medications;
    saved.history = prior.history;
  }
  const firstId = nextHistoryId(state.medicalHistory);
  const entries = history.map((draft, index) => historyRecord(id, draft, firstId + index));
  const data = {
    ...state,
    medicalHistory: entries.length ? [...entries, ...state.medicalHistory] : state.medicalHistory,
    patients: patient.id
      ? state.patients.map((p) => (p.id === id ? saved : p))
      : [saved, ...state.patients],
  };
  return { data, record: saved };
}

export function saveMedicalHistory(
  data: ClinicData,
  patientId: string,
  draft: HistoryDraft,
  previous?: MedicalHistoryEntry,
): ClinicData {
  if (!data.patients.some((p) => p.id === patientId)) throw new Error(unavailable);
  const current =
    previous &&
    data.medicalHistory.find(
      (row) => row.historyId === previous.historyId && row.patientId === patientId,
    );
  if (previous && (!current || JSON.stringify(previous) !== JSON.stringify(current)))
    throw new Error(staleRecord);
  const entry = historyRecord(
    patientId,
    draft,
    current?.historyId ?? nextHistoryId(data.medicalHistory),
    current,
  );
  return {
    ...data,
    medicalHistory: [entry, ...data.medicalHistory.filter((row) => row !== current)],
  };
}

export function saveAllergies(
  state: ClinicData,
  id: string,
  rows: Patient['allergies'],
  expected: Patient['allergies'],
): ClinicData {
  const patient = state.patients.find((p) => p.id === id);
  if (!patient || JSON.stringify(patient.allergies) !== JSON.stringify(expected))
    throw new Error(staleRecord);
  validateAllergies(rows);
  return {
    ...state,
    patients: state.patients.map((p) => (p.id === id ? { ...p, allergies: rows } : p)),
  };
}
