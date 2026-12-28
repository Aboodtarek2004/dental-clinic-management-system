import { populateExampleFiles } from './sample-files';
import { sampleMode, fileDatabase } from './demo-mode';
import { PatientsApi } from '../features/patients/patients.api';
import { LaboratoriesApi } from '../features/laboratories/laboratories.api';
import { inject, Injectable } from '@angular/core';
import { API_BASE, apiError } from './api/api-client';
import { dateKey, newId } from './date';
import { ClinicStore } from './clinic-store';
import type { LabAttachment, LabFileType } from './laboratory';

let database: Promise<IDBDatabase> | undefined;
function openFiles(): Promise<IDBDatabase> {
  if (database) return database;
  database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(fileDatabase, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('files', { keyPath: 'id' });
      store.createIndex('patientId', 'patientId');
      if (sampleMode) populateExampleFiles(store, dateKey());
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        database = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(() => {
    database = undefined;
    throw new Error('Attachment storage could not be opened.');
  });
  return database;
}
export interface PendingLabFile {
  file: File;
  category: LabFileType;
}

async function fileBatch(operation: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openFiles();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () =>
      reject(new Error('The attachment could not be stored or read.'));
    try {
      operation(tx.objectStore('files'));
    } catch (reason) {
      tx.abort();
      reject(reason);
    }
  });
}

// Publish file references with the owning record only after the whole batch is durable.
async function withDemoLabFiles<T>(
  pending: PendingLabFile[],
  save: (files: LabAttachment[]) => Promise<T>,
): Promise<T> {
  if (!pending.length) return save([]);
  const files = pending.map(({ file, category }) => ({
    id: newId(),
    name: file.name,
    category,
    date: dateKey(),
  }));
  await fileBatch((store) =>
    files.forEach((meta, i) => store.add({ id: meta.id, file: pending[i].file })),
  );
  try {
    return await save(files);
  } catch (reason) {
    await fileBatch((store) => files.forEach((meta) => store.delete(meta.id)));
    throw reason;
  }
}
async function readDemoFile(id: string, patientId?: string): Promise<Blob> {
  const record = await fileOperation('readonly', (store) => store.get(id));
  if (!record?.file || record.patientId !== patientId)
    throw new Error('The attachment could not be stored or read.');
  return record.file;
}
async function fileOperation<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openFiles();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const request = operation(tx.objectStore('files'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () =>
      reject(new Error('The attachment could not be stored or read.'));
  });
}

export interface PatientFile {
  id: string;
  patientId: string;
  historyId?: number | null;
  name: string;
  date: string;
  size: number;
}

@Injectable({ providedIn: 'root' })
export class ClinicFiles {
  private readonly clinic = inject(ClinicStore);
  private readonly base = inject(API_BASE);
  private readonly patients = this.base ? inject(PatientsApi) : null;
  private readonly labs = this.base ? inject(LaboratoriesApi) : null;

  private checkPatient(patientId: string, historyId: number | null = null): void {
    if (!this.clinic.clinical() || !this.clinic.canOpenPatient(patientId))
      throw new Error('This action is unavailable in your workspace.');
    if (
      historyId !== null &&
      !this.clinic.medicalHistoryFor(patientId).some((row) => row.historyId === historyId)
    )
      throw new Error('Choose a medical history entry for this patient.');
  }

  async listPatientFiles(id: string): Promise<PatientFile[]> {
    this.checkPatient(id);
    const records: PatientFile[] = this.patients
      ? await this.request(this.patients.listFiles(id))
      : await fileOperation('readonly', (store) => store.index('patientId').getAll(id));
    return records
      .filter((row) => row.patientId === id)
      .map(({ id, patientId, name, date, size, historyId }) => ({
        id,
        patientId,
        name,
        date,
        size,
        historyId: historyId ?? null,
      }));
  }

  async uploadPatientFile(id: string, file: File, historyId: number | null = null): Promise<void> {
    this.checkPatient(id, historyId);
    if (this.patients) {
      await this.request(this.patients.uploadFile(id, file, historyId));
    } else {
      await fileOperation('readwrite', (store) =>
        store.add({
          id: newId(),
          patientId: id,
          historyId,
          name: file.name,
          date: dateKey(),
          size: file.size,
          file,
        }),
      );
    }
  }

  async setPatientFileHistory(meta: PatientFile, historyId: number | null): Promise<void> {
    this.checkPatient(meta.patientId, historyId);
    if (this.patients) return this.request(this.patients.updateFileHistory(meta, historyId));
    let updated = false;
    await fileBatch((store) => {
      const request = store.get(meta.id);
      request.onsuccess = () => {
        const record = request.result;
        if (
          record?.patientId !== meta.patientId ||
          (record.historyId ?? null) !== (meta.historyId ?? null)
        )
          return;
        store.put({ ...record, historyId });
        updated = true;
      };
    });
    if (!updated) throw new Error('This record changed. Reopen it before editing.');
  }

  async readPatientFile(meta: PatientFile): Promise<Blob> {
    this.checkPatient(meta.patientId);
    if (!this.patients) return readDemoFile(meta.id, meta.patientId);
    return this.request(this.patients.downloadFile(meta.patientId, meta.id));
  }
  readLabFile(id: string): Promise<Blob> {
    return this.labs ? this.request(this.labs.downloadFile(id)) : readDemoFile(id);
  }
  async withLabFiles<T>(
    pending: PendingLabFile[],
    save: (files: LabAttachment[]) => Promise<T>,
  ): Promise<T> {
    if (!this.labs) return withDemoLabFiles(pending, save);
    const files: LabAttachment[] = [];
    for (const { file, category } of pending) {
      const result = await this.request(this.labs.uploadFile(file));
      if (!result || typeof result.id !== 'string' || !result.id)
        throw new Error('The server returned an invalid file ID.');
      files.push({ id: result.id, name: file.name, date: dateKey(), category });
    }
    // The server claims staged files in the record transaction and expires orphaned uploads.
    return save(files);
  }

  private async request<T>(request: Promise<T>): Promise<T> {
    try {
      return await request;
    } catch (error) {
      throw apiError(error);
    }
  }
}
