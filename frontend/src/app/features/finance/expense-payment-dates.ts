import { Component, computed, inject, input, signal } from '@angular/core';
import type { ExpensePayment } from '../../core/accounts';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'expense-payment-dates',
  imports: [Icon],
  template: `
    <ul>
      @for (p of visible(); track p.id) {
        <li>
          <time [attr.datetime]="p.date">{{ i18n.date(p.date) }}</time>
          <strong
            ><bdi dir="ltr">{{ i18n.money(p.amount) }}</bdi> {{ i18n.t('JOD') }}</strong
          >
        </li>
      }
    </ul>
    @if (payments().length > limit) {
      <button
        type="button"
        class="row-link no-print"
        [attr.aria-expanded]="expanded()"
        (click)="expanded.set(!expanded())"
      >
        {{
          expanded()
            ? i18n.t('Show less')
            : i18n.t('Show all ({count})', { count: i18n.number(payments().length) })
        }}
        <ui-icon name="chevron-down" />
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    ul {
      list-style: none;
      padding: 0;
      margin: 0;
      font-size: 0.81rem;
      line-height: 1.55;
    }
    li {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0 10px;
    }
    li + li {
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px solid var(--soft-line);
    }
    strong {
      color: var(--positive);
      font-weight: 650;
      white-space: nowrap;
    }
    button {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-top: 5px;
      font-size: 0.8rem;
    }
    [aria-expanded='true'] ui-icon {
      transform: rotate(180deg);
    }
  `,
})
export class ExpensePaymentDates {
  readonly i18n = inject(LanguageService);
  readonly payments = input.required<readonly ExpensePayment[]>();
  readonly limit = 2;
  readonly expanded = signal(false);
  readonly visible = computed(() =>
    this.expanded() ? this.payments() : this.payments().slice(0, this.limit),
  );
}
