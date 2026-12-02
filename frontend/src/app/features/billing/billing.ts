import { Component, computed, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore } from '../../core/clinic-store';
import { balances } from '../../core/finance';
import { dateKey, localDay } from '../../core/date';
import { Badge } from '../../ui/badge';
import { Icon } from '../../ui/icon';
import { InvoiceEditor } from './invoice-editor';
import { DeletedRecords } from '../../ui/deleted-records';
@Component({
  selector: 'app-billing',
  imports: [RouterLink, Badge, Icon, InvoiceEditor, DeletedRecords],
  templateUrl: './billing.html',
})
export class Billing {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly router = inject(Router);
  readonly adding = signal(this.params.has('new'));
  readonly plan = this.params.get('plan') ?? '';
  readonly query = signal('');
  private readonly searchTerm = computed(() => searchText(this.query()));
  readonly filter = signal('');
  readonly received = input<string>();
  readonly balance = input<string>();
  readonly receivedDate = computed(() => {
    const key = this.received();
    return key && /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(localDay(key)) === key ? key : '';
  });
  readonly patientBalances = computed(() => this.balance() === 'patient');
  private readonly invoiceRows = computed(() => {
    const date = this.receivedDate();
    return this.store.invoices().map((invoice) => {
      const patient = this.store.patientName(invoice.patientId);
      return {
        invoice,
        patient,
        search: searchText(invoice.id + ' ' + patient),
        balance: balances(invoice),
        received: date
          ? invoice.payments.reduce((sum, p) => sum + (p.date === date ? p.amount : 0), 0)
          : 0,
      };
    });
  });
  readonly rows = computed(() => {
    const term = this.searchTerm();
    const status = this.filter();
    const date = this.receivedDate();
    const patientBalances = this.patientBalances();
    return this.invoiceRows().filter(
      (row) =>
        (!date || row.received > 0) &&
        (!patientBalances || row.balance.patientBalance > 0) &&
        (!status || row.balance.status === status) &&
        row.search.includes(term),
    );
  });
  open(id: string): void {
    this.adding.set(false);
    void this.router.navigate(['/billing', id]);
  }
}
