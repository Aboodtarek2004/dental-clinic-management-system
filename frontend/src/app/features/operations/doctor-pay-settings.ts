import { Component, computed, inject, linkedSignal, output, signal } from '@angular/core';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { outstandingDoctorBalance } from '../../core/accounts';
import { LanguageService } from '../../core/i18n/language';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'doctor-pay-settings',
  imports: [Dialog, Icon],
  template: `
    <ui-dialog
      [heading]="i18n.t('Dentist pay structure')"
      (dismissed)="!busy() && dismissed.emit()"
    >
      <p class="intro" id="pay-scope">
        {{ i18n.t('Choose one option for all dentists in this clinic.') }}
      </p>
      <div class="choices" role="radiogroup" aria-labelledby="pay-scope">
        @for (item of choices; track item.commissions) {
          <label [class.selected]="selection() === item.commissions">
            <span class="mark"><ui-icon [name]="item.icon" art="accent" /></span>
            <span
              ><strong>{{ i18n.t(item.title) }}</strong
              ><small>{{ i18n.t(item.detail) }}</small></span
            >
            <input
              type="radio"
              name="pay-mode"
              [value]="item.commissions"
              [checked]="selection() === item.commissions"
              (change)="selection.set(item.commissions)"
              [disabled]="busy()"
            />
          </label>
        }
      </div>
      @if (!selection() && hasHistory()) {
        <div class="history">
          <ui-icon name="clock" />
          <div>
            @if (outstanding() > 0) {
              <strong
                >{{ i18n.t('Previous balance') }} ·
                <bdi>{{ i18n.money(outstanding()) }} {{ i18n.t('JOD') }}</bdi></strong
              >
            }
            {{
              i18n.t(
                'Past entries stay in your totals. Switch back to commission to view or settle them.'
              )
            }}
          </div>
        </div>
      }
      @if (error()) {
        <p role="alert" class="message error">{{ i18n.label(error()) }}</p>
      }
      <div class="form-actions">
        <button type="button" class="btn" [disabled]="busy()" (click)="dismissed.emit()">
          {{ i18n.t('Cancel') }}
        </button>
        <button
          type="button"
          class="btn primary"
          [disabled]="busy() || selection() === store.commissions()"
          (click)="save()"
        >
          {{ i18n.t(busy() ? 'Saving…' : 'Save changes') }}
        </button>
      </div>
    </ui-dialog>
  `,
  styles: `
    .intro {
      margin: 0 0 16px;
      color: var(--muted);
    }
    .choices {
      display: grid;
      grid-auto-rows: 1fr;
      gap: 10px;
    }
    .choices label {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 12px;
      align-items: center;
      padding: 16px;
      cursor: pointer;
      border: 1px solid var(--line);
      border-radius: 14px;
      color: var(--ink);
    }
    label:hover,
    label:focus-within {
      border-color: var(--blue);
    }
    label.selected {
      background: color-mix(in srgb, var(--blue) 6%, transparent);
      border-color: var(--blue);
      box-shadow: inset 0 0 0 0.5px var(--blue);
    }
    .selected strong {
      color: var(--blue);
    }
    .mark {
      display: grid;
      place-items: center;
      width: 38px;
      height: 38px;
      background: var(--canvas);
      color: var(--muted);
      border-radius: 12px;
    }
    .selected .mark {
      background: var(--blue-soft);
      color: var(--blue);
    }
    .choices input[type='radio'] {
      width: 18px;
      height: 18px;
      min-height: 0;
      margin: 0;
      cursor: pointer;
      accent-color: var(--blue);
    }
    small,
    .history {
      color: var(--muted);
      font-size: 0.85rem;
      line-height: 1.6;
      font-weight: 400;
    }
    small {
      display: block;
      text-wrap: pretty;
      margin-top: 4px;
    }
    .history {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin-top: 16px;
    }
    .history ui-icon {
      margin-top: 0.2em;
    }
    .history strong {
      display: block;
      color: var(--ink);
    }
    @media (max-width: 420px) {
      .choices label {
        grid-template-columns: minmax(0, 1fr) auto;
        padding: 12px;
      }
      .mark {
        display: none;
      }
    }
  `,
})
export class DoctorPaySettings {
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  private readonly feedback = inject(Feedback);
  readonly dismissed = output<void>();
  readonly selection = linkedSignal(() => this.store.commissions());
  readonly error = signal('');
  readonly busy = signal(false);
  readonly choices = [
    {
      commissions: false,
      icon: 'wallet',
      title: 'Fixed salary',
      detail:
        'Hide commission fields and reports. Enter salaries manually under Expenses → Salaries.',
    },
    {
      commissions: true,
      icon: 'receipt',
      title: 'Invoice commission',
      detail:
        'Set a percentage or amount per invoice. Track dentist earnings and payments in financial reports.',
    },
  ] as const;
  readonly hasHistory = computed(() => {
    const data = this.store.data();
    return data.earnings.length > 0 || data.doctorPayments.length > 0;
  });
  readonly outstanding = computed(() => outstandingDoctorBalance(this.store.data()));
  async save() {
    if (this.busy() || this.selection() === this.store.commissions()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.store.setDoctorCommissions(this.selection());
      this.feedback.show('Pay structure saved.');
      this.dismissed.emit();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
