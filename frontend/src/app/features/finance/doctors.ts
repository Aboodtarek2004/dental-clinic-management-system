import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { doctorAccount, sumAmount } from '../../core/accounts';
import { AccountNav, AccountView } from './account-ui';
import { PaymentDialog } from './payment-dialog';
import { Icon } from '../../ui/icon';
import { Initials } from '../../ui/record-tools';
import { PagedTable } from '../../ui/paged-table';
import { AccountDateFilter } from './account-period';
import { PaymentHistory } from './payment-history';
@Component({
  selector: 'app-doctor-accounts',
  imports: [
    FormsModule,
    AccountNav,
    PaymentDialog,
    PaymentHistory,
    Icon,
    Initials,
    RouterLink,
    PagedTable,
  ],
  styleUrls: ['../../ui/financial-filters.css', '../../ui/financial-summary.css', './doctors.css'],
  templateUrl: './doctors.html',
})
export class DoctorAccounts extends AccountView {
  constructor() {
    super();
    const router = inject(Router);
    // A second window may have changed the clinic setting while this page was open.
    effect(() => {
      if (!this.store.commissions()) void router.navigateByUrl('/finance', { replaceUrl: true });
    });
  }
  readonly paymentsOnly = inject(ActivatedRoute).snapshot.data['payments'] === true;
  readonly selected = signal('');
  readonly dateFilter = new AccountDateFilter(this.store.today);
  clearFilters() {
    this.selected.set('');
    this.dateFilter.clear();
  }
  readonly paying = signal(false);
  readonly doctors = computed(() =>
    this.store
      .data()
      .staff.filter(
        (d) => d.role === 'Dentist' || this.store.data().earnings.some((e) => e.doctorId === d.id),
      ),
  );
  readonly earnings = computed(() =>
    this.store
      .data()
      .earnings.filter(
        (e) =>
          (!this.selected() || this.selected() === e.doctorId) && this.dateFilter.includes(e.date),
      )
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
  readonly payments = computed(() =>
    this.store
      .data()
      .doctorPayments.filter(
        (p) =>
          (!this.selected() || this.selected() === p.doctorId) && this.dateFilter.includes(p.date),
      )
      .map((p) => ({ ...p, account: this.store.staffName(p.doctorId) }))
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
  readonly canPay = computed(() =>
    this.doctors().some(
      (d) =>
        (!this.selected() || d.id === this.selected()) &&
        doctorAccount(this.store.data(), d.id).balance > 0,
    ),
  );
  readonly metrics = computed(() => {
    const earned = sumAmount(this.earnings()),
      paid = sumAmount(this.payments());
    const balance = this.doctors()
      .filter((d) => !this.selected() || d.id === this.selected())
      .reduce(
        (n, d) =>
          n +
          doctorAccount(this.store.data(), d.id, this.dateFilter.range().to || this.store.today())
            .balance,
        0,
      );
    return { earned, paid, balance };
  });
}
