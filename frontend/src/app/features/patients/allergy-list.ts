import { Component, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Allergy, AllergySeverity, AllergyStatus, AllergyType } from '../../core/models';
import { allergyStatuses, allergyTypes, severities, validateAllergies } from '../../core/allergies';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { newId, timestampDate } from '../../core/date';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'patient-allergies',
  imports: [FormsModule, Dialog, Icon],
  templateUrl: './allergy-list.html',
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .allergy-row {
      border-inline-start: 4px solid #97abbe;
      padding: 10px 14px;
      background: var(--canvas);
      border-radius: 8px;
      overflow-wrap: anywhere;
    }
    .allergy-row.active {
      border-color: #cf861b;
    }
    .allergy-row.urgent {
      border-color: #c6434b;
      background: var(--negative-soft);
    }
    .allergy-row.urgent strong {
      color: var(--negative);
    }
    .allergy-row small {
      display: block;
      margin-block-start: 6px;
    }
    .allergy-row p {
      margin-block-start: 5px;
      white-space: pre-line;
    }
  `,
})
export class AllergyList {
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  readonly feedback = inject(Feedback);
  readonly entries = model.required<Allergy[]>();
  readonly patientId = input('');
  readonly types = allergyTypes;
  readonly severities = severities;
  readonly statuses = allergyStatuses;
  readonly Type = AllergyType;
  readonly Severity = AllergySeverity;
  readonly Status = AllergyStatus;
  readonly dateOf = timestampDate;
  readonly draft = signal<Allergy | null>(null);
  readonly error = signal('');
  readonly saving = signal(false);
  private previous: Allergy[] = [];
  open(row?: Allergy) {
    this.previous = this.entries();
    this.error.set('');
    this.draft.set(
      row
        ? { ...row }
        : {
            id: '',
            allergen: '',
            type: AllergyType.Drug,
            severity: AllergySeverity.Unknown,
            status: AllergyStatus.Active,
            reaction: '',
            author: '',
            updatedAt: '',
          },
    );
  }
  async save() {
    const draft = this.draft();
    if (!draft || this.saving()) return;
    this.saving.set(true);
    try {
      const row = {
        ...draft,
        id: draft.id || newId(),
        allergen: draft.allergen.trim(),
        reaction: draft.reaction.trim(),
        author: this.store.profile().name,
        updatedAt: new Date().toISOString(),
      };
      const entries = [row, ...this.previous.filter((e) => e.id !== row.id)];
      validateAllergies(entries);
      if (this.patientId()) {
        await this.store.saveAllergies(this.patientId(), entries, this.previous);
        this.feedback.show('Allergy saved.');
      } else this.entries.set(entries);
      this.draft.set(null);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving.set(false);
    }
  }
}
