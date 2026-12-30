import { PagedTable } from '../../ui/paged-table';
import { RecordTools } from '../../ui/record-tools';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { inject } from '@angular/core';
import { lineTotal, purchaseAccount, received } from '../../core/accounts';
import { Dialog } from '../../ui/dialog';
import { Badge } from '../../ui/badge';
import { Icon } from '../../ui/icon';
import { searchText } from '../../core/i18n/search';
import { AccountView, AccountNav } from './account-ui';
import { PaymentDialog } from './payment-dialog';
import { PurchaseDialog } from './purchase-dialog';

@Component({
  selector: 'app-purchases',
  imports: [
    RecordTools,
    PagedTable,
    FormsModule,
    Dialog,
    Badge,
    Icon,
    AccountNav,
    PurchaseDialog,
    PaymentDialog,
  ],
  templateUrl: './purchases.html',
})
export class Purchases extends AccountView {
  readonly query = signal('');
  readonly status = signal('');
  readonly receipt = signal('');
  receiptLabel(status: string): string {
    return status === 'Received' ? 'Received in full' : status;
  }
  readonly selected = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('invoice') ?? '');
  readonly dialog = signal<'' | 'new' | 'receive' | 'pay'>('');
  readonly lineTotal = lineTotal;
  readonly received = received;
  readonly rows = computed(() =>
    this.store
      .data()
      .purchases.map((p) => ({ ...p, ...purchaseAccount(this.store.data(), p) }))
      .filter(
        (p) =>
          searchText(p.number + ' ' + this.supplier(p.supplierId)).includes(
            searchText(this.query()),
          ) &&
          (!this.status() || this.status() === p.status) &&
          (!this.receipt() || this.receipt() === p.receiptStatus),
      ),
  );
  readonly item = computed(() => {
    const p = this.store.data().purchases.find((p) => p.id === this.selected());
    return p ? { ...p, ...purchaseAccount(this.store.data(), p) } : undefined;
  });
  readonly receipts = computed(() =>
    this.store.data().receipts.filter((r) => r.purchaseId === this.selected()),
  );
}
