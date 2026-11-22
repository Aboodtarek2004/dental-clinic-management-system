import { Component, computed, inject, input, signal } from '@angular/core';
import { RecordCorrections, RecordKind } from '../core/record-corrections';
import { ClinicStore, errorText } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import { Dialog } from './dialog';
import { Feedback } from './feedback';

@Component({
  selector: 'ui-deleted-records',
  imports: [Dialog],
  styles: ':host:empty { display: none; }',
  template: ` @if (rows().length) {
      <button class="btn" type="button" (click)="error.set(''); open.set(true)">
        {{ i18n.t('Deleted records') }} ({{ i18n.number(rows().length) }})
      </button>
    }
    @if (open()) {
      <ui-dialog [heading]="i18n.t('Deleted records')" (dismissed)="open.set(false)">
        @for (row of rows(); track row.id) {
          <div class="ledger-line">
            <span
              ><bdi>{{ row.id }}</bdi> ·
              <bdi>{{ 'name' in row ? row.name : store.patientName(row.patientId) }}</bdi></span
            >
            <button class="btn" type="button" [disabled]="busy()" (click)="restore(row.id)">
              {{ i18n.t('Restore') }}
            </button>
          </div>
        }
        @if (error()) {
          <p class="message error" role="alert">{{ i18n.label(error()) }}</p>
        }
      </ui-dialog>
    }`,
})
export class DeletedRecords {
  readonly kind = input.required<RecordKind>();
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  private readonly corrections = inject(RecordCorrections);
  private readonly feedback = inject(Feedback);
  readonly rows = computed(() => this.corrections.removed(this.kind()));
  readonly open = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  async restore(id: string) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.corrections.restore(this.kind(), id);
      this.feedback.show('Record restored.');
      if (!this.rows().length) this.open.set(false);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
