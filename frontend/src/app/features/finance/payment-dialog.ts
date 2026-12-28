import { Component, computed, inject, input, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  doctorAccount,
  expenseAccount,
  paymentMethods,
  purchaseAccount,
} from '../../core/accounts';
import { PaymentTarget } from '../../core/account-store';
import { newId } from '../../core/date';
import { toFils } from '../../core/finance';
import { Dialog } from '../../ui/dialog';
import { PostingDialog, PostingActions } from './account-ui';

@Component({
  selector: 'account-payment',
  imports: [ReactiveFormsModule, Dialog, PostingActions],
  templateUrl: './payment-dialog.html',
})
export class PaymentDialog extends PostingDialog implements OnInit {
  readonly kind = input.required<PaymentTarget['kind']>();
  readonly owner = input('');
  readonly invoice = input('');
  readonly methods = paymentMethods;
  private readonly id = newId();
  readonly title = computed(
    () =>
      ({
        supplier: 'Record supplier payment',
        expense: 'Record expense payment',
        doctor: 'Record doctor payment',
      })[this.kind()],
  );
  readonly form = inject(FormBuilder).nonNullable.group({
    owner: ['', Validators.required],
    invoice: [''],
    amount: [0, [Validators.required, Validators.min(0.001)]],
    date: [this.store.today(), Validators.required],
    method: ['Cash' as (typeof paymentMethods)[number], Validators.required],
    reference: [''],
    notes: [''],
  });
  readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  readonly invoices = computed(() =>
    this.store
      .data()
      .purchases.filter(
        (p) =>
          p.supplierId === this.values().owner && purchaseAccount(this.store.data(), p).balance > 0,
      ),
  );
  readonly doctors = computed(() =>
    this.store
      .data()
      .staff.filter(
        (d) => d.role === 'Dentist' && doctorAccount(this.store.data(), d.id).balance > 0,
      ),
  );
  readonly expenses = computed(() =>
    this.store.data().expenses.filter((e) => expenseAccount(this.store.data(), e).balance > 0),
  );
  readonly expenseDate = computed(() =>
    this.kind() === 'expense'
      ? (this.expenses().find((e) => e.id === this.values().owner)?.date ?? '')
      : '',
  );
  readonly suppliers = computed(() =>
    this.store
      .data()
      .suppliers.filter((s) =>
        this.store
          .data()
          .purchases.some(
            (p) => p.supplierId === s.id && purchaseAccount(this.store.data(), p).balance > 0,
          ),
      ),
  );
  readonly balance = computed(() => {
    const s = this.store.data(),
      v = this.values();
    if (this.kind() === 'doctor') return doctorAccount(s, v.owner ?? '').balance;
    if (this.kind() === 'expense') {
      const e = s.expenses.find((e) => e.id === v.owner);
      return e ? expenseAccount(s, e).balance : 0;
    }
    const p = this.invoices().find((i) => i.id === v.invoice);
    return p ? purchaseAccount(s, p).balance : 0;
  });
  ngOnInit() {
    this.form.patchValue({ owner: this.owner(), invoice: this.invoice() });
  }
  save() {
    const v = this.form.getRawValue(),
      amount = toFils(v.amount);
    const target: PaymentTarget =
      this.kind() === 'supplier'
        ? { kind: 'supplier', supplierId: v.owner, purchaseId: v.invoice }
        : this.kind() === 'expense'
          ? { kind: 'expense', expenseId: v.owner }
          : { kind: 'doctor', doctorId: v.owner };
    void this.submit(
      this.form.valid && amount > 0 && amount <= this.balance(),
      () =>
        this.accounts.pay(target, {
          id: this.id,
          amount,
          date: v.date,
          method: v.method,
          reference: v.reference.trim(),
          notes: v.notes.trim(),
        }),
      'Payment recorded.',
    );
  }
}
