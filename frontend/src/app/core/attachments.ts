import { PatientsApi } from '../features/patients/patients.api';
import { LaboratoriesApi } from '../features/laboratories/laboratories.api';
import { inject, Injectable } from '@angular/core';
import { API_BASE, apiError } from './api/api-client';
import { dateKey, newId } from './date';
import type { LabAttachment, LabFileType } from './laboratory';

let database: Promise<IDBDatabase> | undefined;
function openFiles(): Promise<IDBDatabase> {
  if (database) return database;
  database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('dental-clinic-files-v2', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('files', { keyPath: 'id' });
      store.createIndex('patientId', 'patientId');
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
async function readDemoFile(id: string): Promise<Blob> {
  const record = await fileOperation('readonly', (store) => store.get(id));
  if (!record?.file) throw new Error('The attachment could not be stored or read.');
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
  name: string;
  date: string;
  size: number;
}

@Injectable({ providedIn: 'root' })
export class ClinicFiles {
  private readonly base = inject(API_BASE);
  private readonly patients = this.base ? inject(PatientsApi) : null;
  private readonly labs = this.base ? inject(LaboratoriesApi) : null;

  async listPatientFiles(id: string): Promise<PatientFile[]> {
    if (!this.patients)
      return fileOperation('readonly', (store) => store.index('patientId').getAll(id));
    return this.request(this.patients.listFiles(id));
  }

  async uploadPatientFile(id: string, file: File): Promise<void> {
    if (this.patients) {
      await this.request(this.patients.uploadFile(id, file));
    } else {
      await fileOperation('readwrite', (store) =>
        store.add({
          id: newId(),
          patientId: id,
          name: file.name,
          date: dateKey(),
          size: file.size,
          file,
        }),
      );
    }
  }

  readPatientFile(meta: PatientFile): Promise<Blob> {
    if (!this.patients) return readDemoFile(meta.id);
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
