import {
  Component,
  computed,
  inject,
  input,
  model,
  resource,
  signal,
  OnChanges,
  SimpleChanges,
} from '@angular/core';
import { ClinicFiles } from '../../core/attachments';
import { FormsModule } from '@angular/forms';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { historyTypeNames, medicalHistoryTypes } from '../../core/contracts';
import { timestampDate } from '../../core/date';
import { LanguageService } from '../../core/i18n/language';
import { type HistoryDraft, type MedicalHistoryEntry, MedicalHistoryType } from '../../core/models';
import { timeOf } from '../../core/visit-timing';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
import { Icon } from '../../ui/icon';
import { PatientFiles } from './files';

interface HistoryEditor {
  type: MedicalHistoryType | null;
  description: string;
  resolved: boolean;
  previous?: MedicalHistoryEntry;
  draftIndex?: number;
}
@Component({
  selector: 'patient-medical-history',
  imports: [FormsModule, Dialog, Icon, PatientFiles],
  templateUrl: './medical-history.html',
  styleUrl: './medical-history.css',
})
export class MedicalHistory implements OnChanges {
  readonly i18n = inject(LanguageService);
  private readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly patientId = input('');
  readonly drafts = model<HistoryDraft[]>([]);
  readonly types = medicalHistoryTypes;
  readonly names = historyTypeNames;
  readonly icons: Record<MedicalHistoryType, string> = {
    [MedicalHistoryType.Disease]: 'activity',
    [MedicalHistoryType.Medication]: 'capsule',
    [MedicalHistoryType.Surgery]: 'scalpel',
    [MedicalHistoryType.ClinicalNote]: 'clipboard',
    [MedicalHistoryType.Other]: 'layers',
  };
  readonly dateOf = timestampDate;
  readonly timeOf = timeOf;
  readonly editor = signal<HistoryEditor | null>(null);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly filesFor = signal<number | null>(null);
  readonly filter = signal<MedicalHistoryType | null>(null);
  readonly entries = computed(() => this.store.medicalHistoryFor(this.patientId()));
  readonly selected = computed(() =>
    this.entries().find((row) => row.historyId === this.filesFor()),
  );
  private readonly storage = inject(ClinicFiles);
  // Count all links in one patient-scoped read. The dialog refreshes them on open and after edits.
  readonly attachments = resource({
    params: () => (this.patientId() && this.entries().length ? this.patientId() : undefined),
    loader: ({ params }) => this.storage.listPatientFiles(params),
  });
  readonly fileCounts = computed(() => {
    const counts = new Map<number, number>();
    if (this.attachments.hasValue()) {
      for (const file of this.attachments.value()) {
        if (file.historyId != null)
          counts.set(file.historyId, (counts.get(file.historyId) ?? 0) + 1);
      }
    }
    return counts;
  });
  readonly rows = computed(() =>
    this.patientId()
      ? this.entries()
          .filter((row) => this.filter() === null || row.type === this.filter())
          .map((entry) => ({
            entry,
            type: entry.type,
            description: entry.description,
            resolved: !!entry.resolvedAt,
          }))
      : this.drafts().map((draft) => ({ ...draft, entry: undefined })),
  );

  ngOnChanges(changes: SimpleChanges) {
    if (changes['patientId']) {
      this.editor.set(null);
      this.filter.set(null);
      this.filesFor.set(null);
      this.error.set('');
    }
  }
  open(previous?: MedicalHistoryEntry, draftIndex?: number) {
    const draft = draftIndex === undefined ? undefined : this.drafts()[draftIndex];
    const row = previous ?? draft;
    this.error.set('');
    this.editor.set({
      previous,
      draftIndex,
      type: row?.type ?? null,
      description: row?.description ?? '',
      resolved: previous ? !!previous.resolvedAt : !!draft?.resolved,
    });
  }
  remove(index: number) {
    this.drafts.update((rows) => rows.filter((_, i) => i !== index));
  }
  async save() {
    const editor = this.editor();
    if (!editor || this.saving()) return;
    const description = editor.description.trim();
    if (
      editor.type === null ||
      !this.types.includes(editor.type) ||
      !description ||
      description.length > 4000
    ) {
      this.error.set('Choose a history type and enter a description.');
      return;
    }
    const draft: HistoryDraft = { type: editor.type, description, resolved: editor.resolved };
    this.saving.set(true);
    try {
      if (this.patientId()) {
        await this.store.saveMedicalHistory(this.patientId(), draft, editor.previous);
        if (this.editor() !== editor) return;
        this.feedback.show('Medical history saved.');
        if (this.filter() !== draft.type) this.filter.set(null);
      } else {
        this.drafts.update((rows) =>
          editor.draftIndex === undefined
            ? [...rows, draft]
            : rows.map((row, i) => (i === editor.draftIndex ? draft : row)),
        );
      }
      this.editor.set(null);
    } catch (e) {
      if (this.editor() === editor) this.error.set(errorText(e));
    } finally {
      this.saving.set(false);
    }
  }
}
