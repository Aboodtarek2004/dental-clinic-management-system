import type {
  Supplier,
  PurchaseInvoice,
  StockReceipt,
  Expense,
  CashPayment,
  SupplierPayment,
  ExpensePayment,
  DoctorEarning,
  DoctorPayment,
} from '../../core/accounts';
import type { PaymentTarget } from '../../core/account-store';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const suppliers = '/suppliers';
const purchases = '/purchases';
const receipts = '/purchase-receipts';
const supplierPayments = '/supplier-payments';
const expenses = '/expenses';
const expensePayments = '/expense-payments';
const earnings = '/doctor-earnings';
const doctorPayments = '/doctor-payments';

@Injectable({ providedIn: 'root' })
export class FinanceApi {
  private readonly client = inject(ApiClient);
  listSuppliers(etag: string) {
    return this.client.list<Supplier>(suppliers, etag);
  }
  listPurchases(etag: string) {
    return this.client.list<PurchaseInvoice>(purchases, etag);
  }
  listReceipts(etag: string) {
    return this.client.list<StockReceipt>(receipts, etag);
  }
  listSupplierPayments(etag: string) {
    return this.client.list<SupplierPayment>(supplierPayments, etag);
  }
  listExpenses(etag: string) {
    return this.client.list<Expense>(expenses, etag);
  }
  listExpensePayments(etag: string) {
    return this.client.list<ExpensePayment>(expensePayments, etag);
  }
  listEarnings(etag: string) {
    return this.client.list<DoctorEarning>(earnings, etag);
  }
  listDoctorPayments(etag: string) {
    return this.client.list<DoctorPayment>(doctorPayments, etag);
  }

  saveSupplier(row: Supplier, existing: boolean) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(suppliers, row.id) : suppliers,
      row,
    );
  }
  purchase(row: PurchaseInvoice) {
    return this.client.write('POST', purchases, row);
  }
  receive(row: StockReceipt) {
    return this.client.write('POST', itemPath(purchases, row.purchaseId) + '/receipts', row, [
      'inventory',
    ]);
  }
  expense(row: Expense) {
    return this.client.write('POST', expenses, row);
  }
  pay(target: PaymentTarget, payment: CashPayment) {
    switch (target.kind) {
      case 'expense':
        return this.client.write(
          'POST',
          itemPath(expenses, target.expenseId) + '/payments',
          payment,
        );
      case 'doctor':
        return this.client.write(
          'POST',
          itemPath('/doctors', target.doctorId) + '/payments',
          payment,
        );
      case 'supplier':
        return this.client.write(
          'POST',
          itemPath(purchases, target.purchaseId) + '/payments',
          payment,
        );
    }
  }
}
