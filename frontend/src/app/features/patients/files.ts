import { Component, inject, input, OnChanges, signal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';
import { errorText } from '../../core/clinic-store';
import { dateKey, newId } from '../../core/date';
import { downloadBlob } from '../../core/download';

interface AttachedFile {
  id: string;
  patientId: string;
  name: string;
  date: string;
  size: number;
  file: Blob;
}
let database: Promise<IDBDatabase> | undefined;
function openFiles(): Promise<IDBDatabase> {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('dental-clinic-files', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('files', { keyPath: 'id' });
      store.createIndex('patientId', 'patientId');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      database = undefined;
      reject(new Error('Attachment storage could not be opened.'));
    };
  }));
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
@Component({
  selector: 'patient-files',
  imports: [Icon],
  templateUrl: './files.html',
  styles:
    '.file-input{position:absolute;width:1px!important;height:1px;min-height:0!important;opacity:0;padding:0!important}.btn:focus-within{outline:3px solid #3687ec;outline-offset:3px}',
})
export class PatientFiles implements OnChanges {
  readonly i18n = inject(LanguageService);
  readonly patientId = input.required<string>();
  readonly files = signal<AttachedFile[]>([]);
  readonly error = signal('');
  readonly busy = signal(true);
  private readonly feedback = inject(Feedback);
  ngOnChanges(): void {
    void this.refresh();
  }
  private async refresh(): Promise<void> {
    const id = this.patientId();
    this.busy.set(true);
    this.files.set([]);
    this.error.set('');
    try {
      const files = await fileOperation('readonly', (s) => s.index('patientId').getAll(id));
      if (id === this.patientId()) this.files.set(files as AttachedFile[]);
    } catch (e) {
      if (id === this.patientId()) this.error.set(errorText(e));
    } finally {
      if (id === this.patientId()) this.busy.set(false);
    }
  }
  async upload(event: Event): Promise<void> {
    const control = event.target as HTMLInputElement;
    const file = control.files?.[0];
    if (!file) return;
    const id = this.patientId();
    try {
      await fileOperation('readwrite', (s) =>
        s.add({
          id: newId(),
          patientId: id,
          name: file.name,
          date: dateKey(),
          size: file.size,
          file,
        }),
      );
      if (id === this.patientId()) {
        await this.refresh();
        this.feedback.show('File attached to record.');
      }
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      control.value = '';
    }
  }
  download(file: AttachedFile): void {
    downloadBlob(file.file, file.name);
  }
  size(bytes: number): string {
    return bytes >= 1048576
      ? this.i18n.number(Math.round((bytes / 1048576) * 10) / 10) + ' ' + this.i18n.t('MB')
      : this.i18n.number(Math.max(1, Math.round(bytes / 1024))) + ' ' + this.i18n.t('KB');
  }
}
