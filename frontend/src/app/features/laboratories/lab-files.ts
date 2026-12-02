import { Component, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClinicFiles, PendingLabFile } from '../../core/attachments';
import { errorText } from '../../core/clinic-store';
import { downloadBlob } from '../../core/download';
import { LanguageService } from '../../core/i18n/language';
import { LabAttachment, LabFileType, labFileTypes } from '../../core/laboratory';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'lab-files',
  imports: [FormsModule, Icon],
  templateUrl: './lab-files.html',
  styles:
    '.file-options{display:flex;align-items:end;gap:12px;flex-wrap:wrap}.file-options label{min-width:0}.file-options input{max-width:100%}.file-options .field{flex:1 1 170px}.file-options .btn{position:relative;display:inline-flex;cursor:pointer}.file-options .btn:focus-within{outline:3px solid var(--blue)}.file-options .btn input{position:absolute;inset:0;width:100%;opacity:0;cursor:pointer}',
})
export class LabFiles {
  private readonly fileStorage = inject(ClinicFiles);
  readonly i18n = inject(LanguageService);
  readonly files = input<LabAttachment[]>([]);
  readonly editable = input(false);
  readonly directory = input(false);
  readonly pending = model<PendingLabFile[]>([]);
  readonly category = signal<LabFileType>('Intraoral scan');
  readonly types = labFileTypes;
  readonly error = signal('');
  pick(input: HTMLInputElement): void {
    const category = this.directory() ? 'Supporting document' : this.category();
    const items = Array.from(input.files ?? [], (file) => ({ file, category }));
    this.pending.update((list) => [...list, ...items]);
    input.value = '';
  }
  remove(index: number): void {
    this.pending.update((list) => list.filter((_, i) => i !== index));
  }
  async download(meta: LabAttachment): Promise<void> {
    this.error.set('');
    try {
      downloadBlob(await this.fileStorage.readLabFile(meta.id), meta.name);
    } catch (reason) {
      this.error.set(errorText(reason));
    }
  }
}
