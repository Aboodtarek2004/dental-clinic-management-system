import { Component, inject, input, output } from '@angular/core';
import { categoryLabel } from '../../core/categories';
import type { Expense, ExpensePayment, paymentSummary, totals } from '../../core/accounts';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';
import { ExpensePaymentDates } from './expense-payment-dates';

type ExpenseRow = Expense &
  ReturnType<typeof totals> & {
    displayRef: string;
    activePayments: readonly ExpensePayment[];
    matched: (ReturnType<typeof paymentSummary> & { payments: readonly ExpensePayment[] }) | null;
  };

@Component({
  selector: 'expense-table',
  imports: [Icon, ExpensePaymentDates],
  templateUrl: './expense-table.html',
  styleUrl: './expense-table.css',
})
export class ExpenseTable {
  readonly i18n = inject(LanguageService);
  readonly rows = input.required<readonly ExpenseRow[]>();
  readonly byPayment = input(false);
  readonly details = output<string>();
  readonly pay = output<string>();
  readonly edit = output<string>();
  readonly undo = output<string>();
  readonly categoryLabel = (name: string) => categoryLabel('expenses', name, this.i18n.language());
  readonly categoryIcons = new Map([
    ['Rent', 'home'],
    ['Electricity', 'bolt'],
    ['Water', 'drop'],
    ['Internet', 'wifi'],
    ['Maintenance', 'wrench'],
    ['Salaries', 'users'],
  ]);
  readonly columns = [
    { key: 'total', label: 'Amount' },
    { key: 'paid', label: 'Total paid' },
    { key: 'balance', label: 'Outstanding balance' },
  ] as const;
}
