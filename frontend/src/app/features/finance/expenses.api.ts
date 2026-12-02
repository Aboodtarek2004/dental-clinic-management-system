import type { Expense, ExpensePayment, CashPayment } from '../../core/accounts';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const expenses = '/expenses';
const expensePayments = '/expense-payments';

@Injectable({ providedIn: 'root' })
export class ExpensesApi {
  private readonly client = inject(ApiClient);
  listExpenses(etag: string) {
    return this.client.list<Expense>(expenses, etag);
  }
  listExpensePayments(etag: string) {
    return this.client.list<ExpensePayment>(expensePayments, etag);
  }
  expense(row: Expense) {
    return this.client.write('POST', expenses, row);
  }
  recordPayment(id: string, payment: CashPayment) {
    return this.client.write('POST', itemPath(expenses, id) + '/payments', payment);
  }
}
