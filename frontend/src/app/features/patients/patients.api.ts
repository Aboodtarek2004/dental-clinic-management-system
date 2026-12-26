import { conditions, toothSurfaces } from '../../core/contracts';
import { validAllergyCodes } from '../../core/allergies';
import { firstValueFrom } from 'rxjs';
import type { Patient, ClinicalNote, Finding } from '../../core/models';
import type { PatientFile } from '../../core/attachments';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
function validPatientCodes(p: Patient) {
  return Array.isArray(p?.allergies) && p.allergies.every(validAllergyCodes);
}
const patients = '/patients';
const notes = '/clinical-notes';
const findings = '/tooth-findings';

@Injectable({ providedIn: 'root' })
export class PatientsApi {
  private readonly client = inject(ApiClient);
  listPatients(etag: string) {
    return this.client.list<Patient>(patients, etag, validPatientCodes);
  }
  listDeleted(etag: string) {
    return this.client.list<Patient>(patients + '?deleted=true', etag, validPatientCodes);
  }
  remove(id: string) {
    return this.client.write('DELETE', itemPath(patients, id));
  }
  restore(id: string) {
    return this.client.write('POST', itemPath(patients, id) + '/restore');
  }
  listNotes(etag: string) {
    return this.client.list<ClinicalNote>(notes, etag);
  }
  listFindings(etag: string) {
    return this.client.list<Finding>(
      findings,
      etag,
      (row) =>
        (row?.condition === null || conditions.includes(row?.condition)) &&
        (row.surface == null || toothSurfaces.includes(row.surface)),
    );
  }

  create(patient: Patient) {
    return this.client.write('POST', patients, patient);
  }
  update(patient: Patient) {
    return this.client.write('PUT', itemPath(patients, patient.id), patient);
  }
  addNote(note: ClinicalNote) {
    return this.client.write('POST', itemPath(patients, note.patientId) + '/notes', note);
  }
  addFinding(row: Finding) {
    return this.client.write('POST', itemPath(patients, row.patientId) + '/findings', row);
  }
  listFiles(id: string) {
    return firstValueFrom(
      this.client.http.get<PatientFile[]>(this.client.base + this.filesPath(id)),
    );
  }
  uploadFile(id: string, file: File) {
    return this.client.upload<void>(this.filesPath(id), file);
  }
  downloadFile(patientId: string, id: string) {
    return this.client.download(itemPath(this.filesPath(patientId), id));
  }
  private filesPath(id: string) {
    return itemPath(patients, id) + '/files';
  }
}
