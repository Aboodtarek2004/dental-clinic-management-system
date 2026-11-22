import { dateKey, newId } from './date';
import type { LabAttachment, LabFileType } from './laboratory';

let database: Promise<IDBDatabase> | undefined;
function openFiles(): Promise<IDBDatabase> {
  if (database) return database;
  database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('dental-clinic-files', 1);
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
export async function withLabFiles<T>(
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
export async function readLabFile(id: string): Promise<Blob> {
  const record = await fileOperation('readonly', (store) => store.get(id));
  if (!record?.file) throw new Error('The attachment could not be stored or read.');
  return record.file;
}
export async function fileOperation<T>(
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
