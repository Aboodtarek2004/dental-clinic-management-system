import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore } from '../../core/clinic-store';
import { balances, invoiceStatus } from '../../core/finance';
import { dateKey, localDay } from '../../core/date';
import { Badge } from '../../ui/badge';
import { Icon } from '../../ui/icon';
import { InvoiceEditor } from './invoice-editor';
import { DeletedRecords } from '../../ui/deleted-records';
@Component({
  selector: 'app-billing',
  imports: [FormsModule, RouterLink, Badge, Icon, InvoiceEditor, DeletedRecords],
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
  readonly rows = computed(() =>
    this.store
      .data()
      .invoices.map((i) => ({
        i,
        balance: balances(i),
        status: invoiceStatus(i),
        received: this.receivedDate()
          ? i.payments.reduce((sum, p) => sum + (p.date === this.receivedDate() ? p.amount : 0), 0)
          : 0,
      }))
      .filter(
        (r) =>
          (!this.receivedDate() || r.received > 0) &&
          (!this.patientBalances() || r.balance.patientBalance > 0) &&
          (!this.filter() || r.status === this.filter()) &&
          searchText(r.i.id + ' ' + this.store.patientName(r.i.patientId)).includes(
            this.searchTerm(),
          ),
      ),
  );
  open(id: string): void {
    this.adding.set(false);
    void this.router.navigate(['/billing', id]);
  }
}
