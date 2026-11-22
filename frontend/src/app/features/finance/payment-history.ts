import { Component, input } from '@angular/core';
import { CashPayment } from '../../core/accounts';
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
            <td>{{ p.notes || '—' }}</td>
            <td class="amount">{{ money(p.amount) }}</td>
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
  readonly rows = input.required<(CashPayment & { account: string })[]>();
}
