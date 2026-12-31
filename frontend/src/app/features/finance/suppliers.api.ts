import type { Supplier, SupplierPayment } from '../../core/accounts';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const suppliers = '/suppliers';
const supplierPayments = '/supplier-payments';

@Injectable({ providedIn: 'root' })
export class SuppliersApi {
  private readonly client = inject(ApiClient);
  listSuppliers() {
    return this.client.list<Supplier>(suppliers);
  }
  listSupplierPayments() {
    return this.client.list<SupplierPayment>(supplierPayments);
  }
  saveSupplier(row: Supplier, existing: boolean) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(suppliers, row.id) : suppliers,
      row,
    );
  }
}
