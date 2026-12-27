import { medicalHistoryTypes } from './contracts';
import {
  MedicalHistoryType,
  type ClinicData,
  type HistoryDraft,
  type MedicalHistoryEntry,
} from './models';

export function patientHistory(rows: MedicalHistoryEntry[], patientId: string) {
  return rows
    .filter((row) => row.patientId === patientId)
    .sort(
      (a, b) =>
        Number(!!a.resolvedAt) - Number(!!b.resolvedAt) ||
        (b.recordedAt ? Date.parse(b.recordedAt) : -Infinity) -
          (a.recordedAt ? Date.parse(a.recordedAt) : -Infinity) ||
        b.historyId - a.historyId,
    );
}

export function nextHistoryId(rows: MedicalHistoryEntry[]) {
  return rows.reduce((max, row) => Math.max(max, row.historyId), 0) + 1;
}

export function historyRecord(
  patientId: string,
  draft: HistoryDraft,
  historyId: number,
  previous?: MedicalHistoryEntry,
): MedicalHistoryEntry {
  const description = draft.description.trim();
  if (!medicalHistoryTypes.includes(draft.type) || !description || description.length > 4000)
    throw new Error('Choose a history type and enter a description.');
  const now = new Date().toISOString();
  const resolved = draft.resolved ?? !!previous?.resolvedAt;
  const resolvedAt = resolved ? (previous?.resolvedAt ?? now) : null;
  const recordedAt = previous ? previous.recordedAt : now;
  if (recordedAt && resolvedAt && Date.parse(resolvedAt) < Date.parse(recordedAt))
    throw new Error('The resolution time cannot precede the recorded time.');
  return {
    historyId,
    patientId,
    type: draft.type,
    description,
    recordedAt,
    resolvedAt,
    ...(previous?.author ? { author: previous.author } : {}),
  };
}

// Old patient text had no timestamp or explicit diagnosis. Preserve the text
// without attributing a diagnosis or a recording time to it.
export function upgradeMedicalHistory(changes: Partial<ClinicData>, seed: () => ClinicData): void {
  if (changes.medicalHistory) return;
  const patients = [...(changes.patients ?? []), ...(changes.removed?.patients ?? [])];
  if (!changes.notes && !patients.some((p) => p.history?.trim() || p.medications?.trim())) return;
  const rows: MedicalHistoryEntry[] = changes.notes
    ? changes.notes.map((note, index) => ({
        historyId: index + 1,
        patientId: note.patientId,
        type: MedicalHistoryType.ClinicalNote,
        description: note.text,
        recordedAt: note.at,
        resolvedAt: null,
        author: note.author,
      }))
    : seed().medicalHistory.filter(
        (row) => !changes.patients || patients.some((p) => p.id === row.patientId),
      );
  for (const patient of patients) {
    for (const [text, type] of [
      [patient.medications, MedicalHistoryType.Medication],
      [patient.history, MedicalHistoryType.Other],
    ] as const) {
      if (text?.trim())
        rows.push({
          historyId: rows.length + 1,
          patientId: patient.id,
          type,
          description: text,
          recordedAt: null,
          resolvedAt: null,
        });
    }
  }
  changes.medicalHistory = rows;
  if (changes.notes) changes.notes = [];
}
