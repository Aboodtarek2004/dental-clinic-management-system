import { ClinicFiles, PatientFile } from '../../core/attachments';
import { Component, computed, inject, input, OnChanges, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { historyTypeNames } from '../../core/contracts';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { downloadBlob } from '../../core/download';

@Component({
  selector: 'patient-files',
  imports: [Icon, FormsModule],
  templateUrl: './files.html',
  styles: `
    .file-input {
      position: absolute;
      width: 1px !important;
      height: 1px;
      min-height: 0 !important;
      opacity: 0;
      padding: 0 !important;
    }
    .btn:focus-within {
      outline: 3px solid var(--blue);
      outline-offset: 3px;
    }
    .inline {
      flex-wrap: wrap;
    }
    .details,
    .link-field {
      flex: 1 1 14rem;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .link-field select {
      width: 100%;
      min-width: 0;
      max-width: 100%;
      text-overflow: ellipsis;
    }
    .file-actions {
      align-items: end;
      margin-block-start: 12px;
    }
    .entry-files > .file-actions:first-child {
      margin-block-start: 18px;
      align-items: center;
    }
    .entry-files .summary {
      color: var(--muted);
      font-size: 0.94rem;
    }
    .entry-files .existing-file {
      border-top: 1px solid var(--soft-line);
      padding-block: 14px 2px;
    }
    .entry-files .note-list:not(:empty) {
      margin-block: 14px 0;
      border-top: 1px solid var(--soft-line);
    }
    .file-actions .btn {
      position: relative;
      cursor: pointer;
    }
    .waiting {
      opacity: 0.6;
    }
    small {
      display: block;
    }
  `,
})
export class PatientFiles implements OnChanges {
  readonly i18n = inject(LanguageService);
  readonly patientId = input.required<string>();
  readonly historyId = input<number | null>(null);
  private readonly store = inject(ClinicStore);
  readonly historyOptions = computed(() =>
    this.store.medicalHistoryFor(this.patientId()).map((row) => {
      const excerpt =
        row.description.length > 60 ? row.description.slice(0, 60) + '…' : row.description;
      return {
        id: row.historyId,
        label: [this.i18n.label(historyTypeNames[row.type]), '#' + row.historyId, excerpt]
          .filter(Boolean)
          .join(' · '),
      };
    }),
  );
  readonly uploadLink = signal<number | null>(null);
  readonly editing = signal<PatientFile | null>(null);
  readonly target = signal<number | null>(null);
  readonly existing = signal<PatientFile | null>(null);
  readonly files = signal<PatientFile[]>([]);
  readonly filesChanged = output<PatientFile[]>();
  readonly visible = computed(() =>
    this.files().filter((f) => this.historyId() === null || f.historyId === this.historyId()),
  );
  readonly general = computed(() => this.files().filter((f) => f.historyId == null));
  readonly error = signal('');
  readonly busy = signal(true);
  private readonly storage = inject(ClinicFiles);
  private readonly feedback = inject(Feedback);
  private generation = 0;
  ngOnChanges(): void {
    this.uploadLink.set(this.historyId());
    void this.refresh();
  }
  linkName(file: PatientFile) {
    return file.historyId == null
      ? this.i18n.t('General patient file')
      : (this.historyOptions().find((o) => o.id === file.historyId)?.label ??
          this.i18n.t('Medical history') + ' #' + file.historyId);
  }
  editLink(file: PatientFile) {
    this.target.set(file.historyId ?? null);
    this.editing.set(file);
    this.error.set('');
  }
  private async refresh(): Promise<void> {
    const id = this.patientId();
    const generation = ++this.generation;
    this.editing.set(null);
    this.existing.set(null);
    this.busy.set(true);
    this.files.set([]);
    this.error.set('');
    try {
      const files = await this.storage.listPatientFiles(id);
      if (generation === this.generation) {
        this.files.set(files);
        this.filesChanged.emit(files);
      }
    } catch (e) {
      if (generation === this.generation) this.error.set(errorText(e));
    } finally {
      if (generation === this.generation) this.busy.set(false);
    }
  }
  async relink(file: PatientFile, historyId: number | null) {
    if (this.busy() || file.patientId !== this.patientId()) return;
    const generation = this.generation;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.storage.setPatientFileHistory(file, historyId);
      if (generation !== this.generation) return;
      this.files.update((rows) =>
        rows.map((row) => (row.id === file.id ? { ...row, historyId } : row)),
      );
      this.filesChanged.emit(this.files());
      this.editing.set(null);
      this.existing.set(null);
      this.feedback.show('File link updated.');
    } catch (e) {
      if (generation === this.generation) this.error.set(errorText(e));
    } finally {
      if (generation === this.generation) this.busy.set(false);
    }
  }
  async upload(event: Event): Promise<void> {
    const control = event.target as HTMLInputElement;
    const file = control.files?.[0];
    if (!file || this.busy()) return;
    const id = this.patientId();
    const generation = this.generation;
    this.busy.set(true);
    try {
      await this.storage.uploadPatientFile(id, file, this.uploadLink());
      if (generation === this.generation) {
        this.uploadLink.set(this.historyId());
        await this.refresh();
        this.feedback.show('File attached to record.');
      }
    } catch (e) {
      if (generation === this.generation) this.error.set(errorText(e));
    } finally {
      if (generation === this.generation) this.busy.set(false);
      control.value = '';
    }
  }
  async download(file: PatientFile): Promise<void> {
    const generation = this.generation;
    try {
      const data = await this.storage.readPatientFile(file);
      if (generation === this.generation) downloadBlob(data, file.name);
    } catch (error) {
      if (generation === this.generation) this.error.set(errorText(error));
    }
  }
  size(bytes: number): string {
    return bytes >= 1048576
      ? this.i18n.number(Math.round((bytes / 1048576) * 10) / 10) + ' ' + this.i18n.t('MB')
      : this.i18n.number(Math.max(1, Math.round(bytes / 1024))) + ' ' + this.i18n.t('KB');
  }
}
