import { conditions, medicalHistoryTypes, toothSurfaces } from '../../core/contracts';
import { validAllergyCodes } from '../../core/allergies';
import { firstValueFrom } from 'rxjs';
import type { Patient, ClinicalNote, Finding, MedicalHistoryEntry } from '../../core/models';
import { personPayload, readPerson } from '../../core/person-name';
import type { PatientFile } from '../../core/attachments';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
function validPatientCodes(p: Pick<Patient, 'allergies'>) {
  return Array.isArray(p?.allergies) && p.allergies.every(validAllergyCodes);
}
const patients = '/patients';
const notes = '/clinical-notes';
const historyPath = '/medical-history';
const findings = '/tooth-findings';
function historyBody({
  patientId,
  type,
  description,
  recordedAt,
  resolvedAt,
}: MedicalHistoryEntry) {
  return { patientId, type, description, recordedAt, resolvedAt };
}
function validHistory(row: MedicalHistoryEntry) {
  return (
    Number.isSafeInteger(row?.historyId) &&
    row.historyId > 0 &&
    typeof row.patientId === 'string' &&
    !!row.patientId &&
    medicalHistoryTypes.includes(row.type) &&
    typeof row.description === 'string' &&
    [row.recordedAt, row.resolvedAt].every(
      (value) =>
        value === null || (typeof value === 'string' && Number.isFinite(Date.parse(value))),
    ) &&
    (!row.resolvedAt || !row.recordedAt || Date.parse(row.resolvedAt) >= Date.parse(row.recordedAt))
  );
}

@Injectable({ providedIn: 'root' })
export class PatientsApi {
  private readonly client = inject(ApiClient);
  private async list(path: string) {
    const rows = await this.client.list<Omit<Patient, 'name'>>(path, validPatientCodes);
    return rows.map(readPerson);
  }
  listPatients() {
    return this.list(patients);
  }
  listDeleted() {
    return this.list(patients + '?deleted=true');
  }
  remove(id: string) {
    return this.client.write('DELETE', itemPath(patients, id));
  }
  restore(id: string) {
    return this.client.write('POST', itemPath(patients, id) + '/restore');
  }
  listNotes() {
    return this.client.list<ClinicalNote>(notes);
  }
  listFindings() {
    return this.client.list<Finding>(
      findings,
      (row) =>
        (row?.condition === null || conditions.includes(row?.condition)) &&
        (row.surface == null || toothSurfaces.includes(row.surface)),
    );
  }

  listMedicalHistory() {
    return this.client.list<MedicalHistoryEntry>(historyPath, validHistory);
  }
  saveMedicalHistory(row: MedicalHistoryEntry, existing: boolean) {
    const path = itemPath(patients, row.patientId) + historyPath;
    return existing
      ? this.client.write('PUT', itemPath(path, String(row.historyId)), {
          historyId: row.historyId,
          ...historyBody(row),
        })
      : this.client.write('POST', path, historyBody(row));
  }
  create(patient: Patient, history: MedicalHistoryEntry[] = []) {
    const fields = personPayload(patient);
    return this.client.write(
      'POST',
      patients,
      history.length ? { ...fields, medicalHistory: history.map(historyBody) } : fields,
    );
  }
  update(patient: Patient) {
    return this.client.write('PUT', itemPath(patients, patient.id), personPayload(patient));
  }
  addFinding(row: Finding) {
    return this.client.write('POST', itemPath(patients, row.patientId) + '/findings', row);
  }
  listFiles(id: string) {
    return firstValueFrom(
      this.client.http.get<PatientFile[]>(this.client.base + this.filesPath(id)),
    );
  }
  uploadFile(id: string, file: File, historyId: number | null = null) {
    return this.client.upload<void>(
      this.filesPath(id),
      file,
      historyId === null ? {} : { historyId: String(historyId) },
    );
  }
  updateFileHistory(meta: PatientFile, historyId: number | null) {
    const path = itemPath(this.filesPath(meta.patientId), meta.id) + '/history';
    return firstValueFrom(
      this.client.http.put<void>(this.client.base + path, {
        historyId,
        previousHistoryId: meta.historyId ?? null,
      }),
    );
  }
  downloadFile(patientId: string, id: string) {
    return this.client.download(itemPath(this.filesPath(patientId), id));
  }
  private filesPath(id: string) {
    return itemPath(patients, id) + '/files';
  }
}
