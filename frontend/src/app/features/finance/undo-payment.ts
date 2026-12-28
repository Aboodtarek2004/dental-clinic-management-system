import { Component, computed, inject, input, output, signal } from '@angular/core';
import { ExpensePayment } from '../../core/accounts';
import { errorText } from '../../core/clinic-store';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
import { AccountView } from './account-ui';

export interface PaymentReview {
  description: string;
  balance: number;
  payments: ExpensePayment[];
}

@Component({
  selector: 'undo-payment',
  imports: [Dialog],
  template: ` <ui-dialog
    [heading]="i18n.t('Undo payment')"
    (dismissed)="!busy() && dismissed.emit()"
  >
    <div class="stack">
      <strong
        ><bdi>{{ i18n.label(review().description) }}</bdi></strong
      >
      <fieldset>
        <legend>{{ i18n.t('Choose the incorrect payment') }}</legend>
        @for (p of review().payments; track p.id) {
          <label class="choice">
            <input
              type="radio"
              name="receipt"
              [value]="p.id"
              [checked]="selected()?.id === p.id"
              (change)="picked.set(p.id)"
              [disabled]="busy()"
            />
            <span
              >{{ i18n.date(p.date) }} · {{ i18n.label(p.method) }}
              <small
                ><bdi>{{ ref(p.id) }}</bdi> {{ p.reference }} {{ p.notes }}</small
              >
            </span>
            <bdi>{{ money(p.amount) }}</bdi>
          </label>
        }
      </fieldset>
      @if (selected(); as p) {
        <div class="after" aria-live="polite">
          {{ i18n.t('Balance after reversal') }}
          <strong>{{ money(review().balance + p.amount) }}</strong>
        </div>
      }
      <label class="note"
        >{{ i18n.t('Reason (optional)') }}
        <input type="text" #reason maxlength="300" [disabled]="busy()" />
      </label>
      <small>{{ i18n.t('This corrects the records only. No money is transferred.') }}</small>
      @if (error()) {
        <p class="message error" role="alert">{{ i18n.label(error()) }}</p>
      }
      <div class="form-actions">
        <button type="button" class="btn" [disabled]="busy()" (click)="dismissed.emit()">
          {{ i18n.t('Cancel') }}
        </button>
        <button
          type="button"
          class="btn primary"
          [disabled]="busy() || !selected()"
          (click)="confirm(reason.value)"
        >
          {{ i18n.t('Confirm reversal') }}
        </button>
      </div>
    </div>
  </ui-dialog>`,
  styles: `
    .note {
      display: grid;
      gap: 6px;
    }
    .note input {
      width: 100%;
      min-width: 0;
    }
    fieldset {
      border: 0;
      padding: 0;
      min-width: 0;
      display: grid;
      gap: 8px;
    }
    legend {
      padding: 0 0 10px;
      color: var(--muted);
    }
    .choice,
    .after {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px;
      border-radius: 12px;
    }
    .choice {
      border: 1px solid var(--line);
      cursor: pointer;
    }
    .choice:has(:checked) {
      background: var(--blue-wash);
      border-color: var(--blue);
    }
    .choice input {
      width: 18px;
      height: 18px;
      min-height: 0;
      flex: none;
    }
    .choice span,
    bdi {
      overflow-wrap: anywhere;
    }
    .choice bdi,
    .after strong {
      margin-inline-start: auto;
    }
    .after {
      background: var(--canvas);
    }
    .after strong {
      color: var(--blue);
      font-size: 1.1rem;
    }
    small {
      display: block;
      color: var(--muted);
      font-weight: 450;
    }
  `,
})
export class UndoPayment extends AccountView {
  readonly review = input.required<PaymentReview>();
  readonly dismissed = output<void>();
  private readonly feedback = inject(Feedback);
  readonly picked = signal('');
  readonly selected = computed(() => {
    const rows = this.review().payments;
    return rows.length === 1 ? rows[0] : rows.find((p) => p.id === this.picked());
  });
  readonly busy = signal(false);
  readonly error = signal('');
  async confirm(note: string) {
    const payment = this.selected();
    if (!payment || this.busy()) return;
    this.busy.set(true);
    try {
      await this.accounts.voidExpensePayment(payment, this.review().balance, note);
      this.feedback.show('Payment reversed.');
      this.dismissed.emit();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
