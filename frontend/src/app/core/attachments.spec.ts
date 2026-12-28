import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ClinicFiles, type PatientFile } from './attachments';
import { ClinicStore } from './clinic-store';

// jsdom has no IndexedDB. Exercise the service's asynchronous read/modify/write
// paths with file objects and an existing record that predates history links.
function stubFileStore(records: Map<string, PatientFile & { file: File }>) {
  const store = {
    get(id: string) {
      const request = { result: records.get(id), onsuccess: undefined as (() => void) | undefined };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
    add(record: PatientFile & { file: File }) {
      records.set(record.id, record);
      return { result: record.id };
    },
    put(record: PatientFile & { file: File }) {
      records.set(record.id, record);
    },
    index() {
      return {
        getAll: (patientId: string) => ({
          result: [...records.values()].filter((r) => r.patientId === patientId),
        }),
      };
    },
  };
  const database = {
    close() {},
    onversionchange: undefined as (() => void) | undefined,
    transaction() {
      const tx = { objectStore: () => store, oncomplete: undefined as (() => void) | undefined };
      queueMicrotask(() => queueMicrotask(() => tx.oncomplete?.()));
      return tx;
    },
  };
  vi.stubGlobal('indexedDB', {
    open() {
      const request = { result: database, onsuccess: undefined as (() => void) | undefined };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  });
  return () => {
    database.onversionchange?.();
    vi.unstubAllGlobals();
  };
}

describe('Local patient attachments', () => {
  beforeEach(() => {
    // The ownership checks below require a profile with access to both patients.
    localStorage.clear();
    sessionStorage.clear();
  });

  it('preserves file content when linking and detaching, and rejects stale or foreign edits', async () => {
    const patientId = 'P-1042';
    const file = new File(['demo'], 'scan.txt');
    const oldFile = {
      id: 'legacy',
      patientId,
      name: file.name,
      size: file.size,
      date: '2026-12-12',
      file,
    };
    const restore = stubFileStore(new Map([[oldFile.id, oldFile]]));
    try {
      const store = TestBed.inject(ClinicStore);
      const files = TestBed.inject(ClinicFiles);
      const { historyId } = store.medicalHistoryFor(patientId)[0];
      const [general] = await files.listPatientFiles(patientId);
      expect(general.historyId).toBeNull();
      expect(general).not.toHaveProperty('file');
      await files.setPatientFileHistory(general, historyId);
      const [linked] = await files.listPatientFiles(patientId);
      expect(linked.historyId).toBe(historyId);
      await expect(files.setPatientFileHistory(general, null)).rejects.toThrow(/changed/);
      const wrongOwner = { ...linked, patientId: 'P-1043' };
      await expect(files.setPatientFileHistory(wrongOwner, null)).rejects.toThrow(/changed/);
      await expect(files.readPatientFile(wrongOwner)).rejects.toThrow(/stored or read/);
      await files.setPatientFileHistory(linked, null);
      expect(await files.listPatientFiles(patientId)).toEqual([general]);
      expect(await files.readPatientFile(general)).toBe(file);
      await files.uploadPatientFile(patientId, file, historyId);
      await files.uploadPatientFile(patientId, file);
      expect((await files.listPatientFiles(patientId)).map((meta) => meta.historyId)).toEqual([
        null,
        historyId,
        null,
      ]);
      expect(await files.listPatientFiles('P-1043')).toEqual([]);
      store.switchProfile('dina');
      await expect(files.readPatientFile(general)).rejects.toThrow(/unavailable/);
    } finally {
      restore();
      sessionStorage.clear();
    }
  });
});
