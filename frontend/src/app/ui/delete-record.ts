import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ClinicRecord, RecordCorrections, RecordKind } from '../core/record-corrections';
import { errorText } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import { Dialog } from './dialog';
import { Feedback } from './feedback';

@Component({
  selector: 'ui-delete-record',
  imports: [Dialog],
  template: ` @if (corrections.allowed(kind())) {
      <button type="button" class="btn danger no-print" (click)="open()">
        {{ i18n.t(actions[kind()]) }}
      </button>
    }
    @if (selected(); as row) {
      <ui-dialog
        [heading]="i18n.t(blocked() ? 'Deletion unavailable' : 'Confirm deletion')"
        (dismissed)="!busy() && selected.set(null)"
      >
        <p>
          {{ i18n.label(labels[kind()]) }} ·
          <strong
            ><bdi>{{ row.id }}</bdi></strong
          >
        </p>
        <p>{{ i18n.label(blocked() || 'Remove this record from the clinic workspace?') }}</p>
        @if (error()) {
          <p class="message error" role="alert">{{ i18n.label(error()) }}</p>
        }
        <div class="form-actions">
          <button class="btn" type="button" [disabled]="busy()" (click)="selected.set(null)">
            {{ i18n.t(blocked() ? 'Close' : 'Cancel') }}
          </button>
          @if (!blocked()) {
            <button
              class="btn danger"
              type="button"
              [disabled]="busy() || !!error()"
              (click)="remove(row)"
            >
              {{ i18n.t('Delete record') }}
            </button>
          }
        </div>
      </ui-dialog>
    }`,
})
export class DeleteRecord {
  readonly kind = input.required<RecordKind>();
  readonly record = input.required<ClinicRecord>();
  readonly labels = { patients: 'Patient', invoices: 'Invoice', labOrders: 'Laboratory order' };
  readonly actions = {
    patients: 'Delete patient',
    invoices: 'Delete invoice',
    labOrders: 'Delete draft order',
  } as const;
  readonly selected = signal<ClinicRecord | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly i18n = inject(LanguageService);
  readonly corrections = inject(RecordCorrections);
  readonly blocked = computed(() =>
    this.selected() ? this.corrections.removalBlock(this.kind(), this.selected()!) : '',
  );
  private readonly router = inject(Router);
  private readonly feedback = inject(Feedback);
  open() {
    this.error.set('');
    this.selected.set(this.record());
  }
  async remove(row: ClinicRecord) {
    if (this.busy()) return;
    this.busy.set(true);
    const kind = this.kind();
    try {
      await this.corrections.remove(kind, row);
      this.feedback.show('Record deleted.');
      await this.router.navigateByUrl(
        { patients: '/patients', invoices: '/billing', labOrders: '/laboratories' }[kind],
      );
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
