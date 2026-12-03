import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClinicFiles, PendingLabFile } from '../../core/attachments';
import { errorText } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { Laboratory, LabWorkType, labWorkTypes } from '../../core/laboratory';
import { LaboratoryStore } from '../../core/laboratory-store';
import { Dialog } from '../../ui/dialog';
import { LabFiles } from './lab-files';

@Component({
  selector: 'lab-editor',
  imports: [FormsModule, Dialog, LabFiles],
  templateUrl: './laboratory-editor.html',
  styles:
    'fieldset{border:1px solid var(--line);border-radius:8px;padding:12px}legend{font-weight:650}.services{gap:10px}.services label{display:flex;align-items:center;gap:8px}.services input{width:auto}',
})
export class LaboratoryEditor implements OnInit {
  private readonly fileStorage = inject(ClinicFiles);
  readonly i18n = inject(LanguageService);
  private readonly store = inject(LaboratoryStore);
  readonly laboratory = input<Laboratory>();
  readonly saved = output<string>();
  readonly dismissed = output<void>();
  readonly types = labWorkTypes;
  readonly pending = signal<PendingLabFile[]>([]);
  readonly error = signal('');
  readonly busy = signal(false);
  draft: Laboratory = {
    id: '',
    name: '',
    contact: '',
    phone: '',
    email: '',
    address: '',
    services: [],
    notes: '',
    attachments: [],
  };
  private original?: Laboratory;
  ngOnInit(): void {
    this.original = this.laboratory();
    if (this.original) this.draft = { ...this.original, services: [...this.original.services] };
  }
  toggle(type: LabWorkType): void {
    const services = this.draft.services;
    this.draft.services = services.includes(type)
      ? services.filter((s) => s !== type)
      : [...services, type];
  }
  async save(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const id = await this.fileStorage.withLabFiles(this.pending(), (files) =>
        this.store.saveLaboratory(this.draft, files, this.original),
      );
      this.saved.emit(id);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
