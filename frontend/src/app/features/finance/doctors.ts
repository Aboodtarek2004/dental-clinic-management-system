import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { doctorAccount, sumAmount } from '../../core/accounts';
import { AccountNav, AccountView } from './account-ui';
import { PaymentDialog } from './payment-dialog';
import { PaymentHistory } from './payment-history';
@Component({
  selector: 'app-doctor-accounts',
  imports: [FormsModule, AccountNav, PaymentDialog, PaymentHistory],
  templateUrl: './doctors.html',
})
export class DoctorAccounts extends AccountView {
  readonly paymentsOnly = inject(ActivatedRoute).snapshot.data['payments'] === true;
  readonly selected = signal('');
  readonly start = signal('');
  readonly end = signal('');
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
    return [
      { name: 'Total earned', value: earned },
      { name: 'Total paid', value: paid },
      { name: this.end() ? 'Closing balance (JOD)' : 'Remaining balance', value: balance },
    ];
  });
}
