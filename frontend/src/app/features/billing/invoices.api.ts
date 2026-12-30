import type { Invoice, InvoiceCommission, Payment } from '../../core/models';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const invoices = '/invoices';

@Injectable({ providedIn: 'root' })
export class InvoicesApi {
  private readonly client = inject(ApiClient);
  listInvoices(etag: string) {
    return this.client.list<Invoice>(invoices, etag);
  }
  listDeleted(etag: string) {
    return this.client.list<Invoice>(invoices + '?deleted=true', etag);
  }
  remove(id: string) {
    return this.client.write('DELETE', itemPath(invoices, id));
  }
  restore(id: string) {
    return this.client.write('POST', itemPath(invoices, id) + '/restore');
  }

  save(invoice: Invoice, existing: boolean) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(invoices, invoice.id) : invoices,
      invoice,
      invoice.doctorCommission ? ['earnings'] : [],
    );
  }
  commission(id: string, terms: InvoiceCommission, reason: string) {
    return this.client.write('PUT', itemPath(invoices, id) + '/commission', { terms, reason }, [
      'earnings',
    ]);
  }
  payment(id: string, payment: Omit<Payment, 'id'>) {
    return this.client.write('POST', itemPath(invoices, id) + '/payments', payment, ['claims']);
  }
  coverage(id: string, shares: Pick<Invoice, 'insurerShare' | 'coverage' | 'policyId'>) {
    return this.client.write('PUT', itemPath(invoices, id) + '/coverage', shares);
  }
}
