import { ClinicFiles, PatientFile } from '../../core/attachments';
import { Component, inject, input, OnChanges, signal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';
import { errorText } from '../../core/clinic-store';
import { downloadBlob } from '../../core/download';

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
  readonly files = signal<PatientFile[]>([]);
  readonly error = signal('');
  readonly busy = signal(true);
  private readonly storage = inject(ClinicFiles);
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
      const files = await this.storage.listPatientFiles(id);
      if (id === this.patientId()) this.files.set(files);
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
      await this.storage.uploadPatientFile(id, file);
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
  async download(file: PatientFile): Promise<void> {
    try {
      downloadBlob(await this.storage.readPatientFile(file), file.name);
    } catch (error) {
      this.error.set(errorText(error));
    }
  }
  size(bytes: number): string {
    return bytes >= 1048576
      ? this.i18n.number(Math.round((bytes / 1048576) * 10) / 10) + ' ' + this.i18n.t('MB')
      : this.i18n.number(Math.max(1, Math.round(bytes / 1024))) + ' ' + this.i18n.t('KB');
  }
}
