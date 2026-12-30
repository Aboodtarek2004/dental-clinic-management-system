import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { doctorAccount, sumAmount } from '../../core/accounts';
import { AccountNav, AccountView } from './account-ui';
import { PaymentDialog } from './payment-dialog';
import { Icon } from '../../ui/icon';
import { Initials } from '../../ui/record-tools';
import { PagedTable } from '../../ui/paged-table';
import { datesFor, periods, AccountPeriod } from './account-period';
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
  readonly periods = periods;
  readonly period = signal<AccountPeriod>('All dates');
  readonly custom = signal({ from: '', to: '' });
  readonly range = computed(() =>
    this.period() === 'Custom range' ? this.custom() : datesFor(this.period(), this.store.today()),
  );
  readonly start = computed(() => this.range().from);
  readonly end = computed(() => this.range().to);
  readonly hasRange = computed(() => !!(this.start() || this.end()));
  changeDate(key: 'from' | 'to', value: string) {
    this.custom.set({ ...this.range(), [key]: value });
    this.period.set('Custom range');
  }
  clearFilters() {
    this.selected.set('');
    this.period.set('All dates');
    this.custom.set({ from: '', to: '' });
  }
  readonly paying = signal(false);
  readonly doctors = computed(() =>
    this.store
      .data()
      .staff.filter(
        (d) => d.role === 'Dentist' || this.store.data().earnings.some((e) => e.doctorId === d.id),
      ),
  );
  readonly invalidRange = computed(
    () => !!this.start() && !!this.end() && this.start() > this.end(),
  );
  private inRange(date: string) {
    return date >= this.start() && (!this.end() || date <= this.end());
  }
  readonly earnings = computed(() =>
    this.store
      .data()
      .earnings.filter(
        (e) => (!this.selected() || this.selected() === e.doctorId) && this.inRange(e.date),
      )
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
  readonly payments = computed(() =>
    this.store
      .data()
      .doctorPayments.filter(
        (p) => (!this.selected() || this.selected() === p.doctorId) && this.inRange(p.date),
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
          n + doctorAccount(this.store.data(), d.id, this.end() || this.store.today()).balance,
        0,
      );
    return { earned, paid, balance };
  });
}
