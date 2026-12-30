import { Component, input } from '@angular/core';
import { CashPayment, ExpensePayment } from '../../core/accounts';
import { PagedTable } from '../../ui/paged-table';
import { AccountView } from './account-ui';

@Component({
  selector: 'payment-history',
  imports: [PagedTable],
  template: `<ui-paged-table #list [rows]="rows()" [label]="i18n.label('Payment history')">
    <table class="data-table cards" [attr.aria-label]="i18n.label('Payment history')">
      <thead>
        <tr>
          @for (
            c of [
              'Payment',
              'Account',
              'Date',
              'Payment method',
              'Reference number',
              'Notes',
              'Amount (JOD)',
            ];
            track c
          ) {
            <th scope="col" [class.amount]="$last">{{ i18n.label(c) }}</th>
          }
        </tr>
      </thead>
      <tbody>
        @for (p of list.visible(); track p.id) {
          <tr>
            <td>
              <bdi dir="ltr">{{ ref(p.id) }}</bdi>
            </td>
            <td [attr.data-label]="i18n.label('Account')">
              <strong
                ><bdi>{{ p.account }}</bdi></strong
              >
            </td>
            <td [attr.data-label]="i18n.t('Date')">
              <time [attr.datetime]="p.date">{{ i18n.date(p.date) }}</time>
            </td>
            <td [attr.data-label]="i18n.label('Payment method')">{{ i18n.label(p.method) }}</td>
            <td class="subtle" [attr.data-label]="i18n.label('Reference number')">
              <bdi>{{ p.reference || '—' }}</bdi>
            </td>
            <td [attr.data-label]="i18n.label('Notes')">
              <div>
                <bdi>{{ p.notes || '—' }}</bdi>
                @if (p.voided; as voided) {
                  <small class="voided"
                    >{{ i18n.t('Voided payment') }} · {{ i18n.date(voided.date) }}</small
                  >
                  @if (voided.reason) {
                    <small>{{ voided.reason }}</small>
                  }
                }
              </div>
            </td>
            <td class="amount key-figure corner">
              @if (p.voided) {
                <s>{{ money(p.amount) }}</s>
              } @else {
                {{ money(p.amount) }}
              }
            </td>
          </tr>
        } @empty {
          <tr>
            <td class="empty" colspan="7">{{ i18n.label('No payments in this view.') }}</td>
          </tr>
        }
      </tbody>
    </table>
  </ui-paged-table>`,
})
export class PaymentHistory extends AccountView {
  readonly rows =
    input.required<(CashPayment & Pick<ExpensePayment, 'voided'> & { account: string })[]>();
}
