import { Component, input } from '@angular/core';
import { CashPayment, ExpensePayment } from '../../core/accounts';
import { AccountView } from './account-ui';

@Component({
  selector: 'payment-history',
  template: `<div class="table-scroll">
    <table class="data-table">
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
            <th>{{ i18n.label(c) }}</th>
          }
        </tr>
      </thead>
      <tbody>
        @for (p of rows(); track p.id) {
          <tr>
            <td>
              <bdi>{{ ref(p.id) }}</bdi>
            </td>
            <td>{{ p.account }}</td>
            <td>{{ i18n.date(p.date) }}</td>
            <td>{{ i18n.label(p.method) }}</td>
            <td>{{ p.reference || '—' }}</td>
            <td>
              {{ p.notes || '—' }}
              @if (p.voided; as voided) {
                <small class="voided"
                  >{{ i18n.t('Voided payment') }} · {{ i18n.date(voided.date) }}</small
                >
                @if (voided.reason) {
                  <small>{{ voided.reason }}</small>
                }
              }
            </td>
            <td class="amount">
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
  </div>`,
})
export class PaymentHistory extends AccountView {
  readonly rows =
    input.required<(CashPayment & Pick<ExpensePayment, 'voided'> & { account: string })[]>();
}
