import type { PurchaseInvoice, StockReceipt, CashPayment } from '../../core/accounts';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const purchases = '/purchases';
const receipts = '/purchase-receipts';

@Injectable({ providedIn: 'root' })
export class PurchasesApi {
  private readonly client = inject(ApiClient);
  listPurchases(etag: string) {
    return this.client.list<PurchaseInvoice>(purchases, etag);
  }
  listReceipts(etag: string) {
    return this.client.list<StockReceipt>(receipts, etag);
  }
  purchase(row: PurchaseInvoice) {
    return this.client.write('POST', purchases, row);
  }
  receive(row: StockReceipt) {
    return this.client.write('POST', itemPath(purchases, row.purchaseId) + '/receipts', row, [
      'inventory',
    ]);
  }
  recordPayment(id: string, payment: CashPayment) {
    return this.client.write('POST', itemPath(purchases, id) + '/payments', payment);
  }
}
