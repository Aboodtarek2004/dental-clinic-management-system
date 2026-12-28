import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  expenseCategories,
  expensePaymentsFor,
  paymentMethods,
  paymentSummary,
  totals,
  ExpensePayment,
  CashPayment,
  Expense,
} from '../../core/accounts';
import { toFils } from '../../core/finance';
import { newId, monthStart, shiftDay, shiftMonth, startOfWeek } from '../../core/date';
import { validDate } from '../../core/account-store';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Badge } from '../../ui/badge';
import { AccountView, AccountNav, PostingDialog, PostingActions } from './account-ui';
import { PaymentDialog } from './payment-dialog';
import { PaymentHistory } from './payment-history';
import { ExpenseTable } from './expense-table';
import { PaymentReview, UndoPayment } from './undo-payment';
@Component({
  selector: 'expense-editor',
  imports: [Dialog, ReactiveFormsModule, PostingActions],
  templateUrl: './expense-editor.html',
  styles: `
    .correction {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: 10px;
      margin: 0;
      padding: 14px;
      background: var(--canvas);
      border-radius: 10px;
    }
    dt,
    small {
      font-size: 0.85rem;
      color: var(--muted);
    }
    dd {
      font-weight: 700;
      margin: 4px 0 0;
      overflow-wrap: anywhere;
    }
    .inline {
      display: flex;
      cursor: pointer;
      align-items: center;
      gap: 9px;
    }
    .inline input {
      width: 18px;
      height: 18px;
      accent-color: var(--blue);
    }
    .remaining {
      color: var(--blue);
    }
  `,
})
export class ExpenseEditor extends PostingDialog implements OnInit {
  readonly original = input<Expense>();
  readonly payments = computed(() =>
    expensePaymentsFor(this.store.data(), this.original()?.id ?? ''),
  );
  readonly toFils = toFils;
  readonly categories = expenseCategories;
  readonly methods = paymentMethods;
  private readonly id = newId();
  private readonly paymentId = newId();
  readonly form = inject(FormBuilder).nonNullable.group({
    category: ['Rent' as Expense['category']],
    amount: [0, [Validators.required, Validators.min(0.001)]],
    date: [this.store.today(), Validators.required],
    due: [this.store.today(), Validators.required],
    description: ['', Validators.required],
    payInFull: [false],
    paymentDate: [this.store.today()],
    method: ['Cash' as CashPayment['method']],
  });
  ngOnInit() {
    const e = this.original();
    if (e)
      this.form.patchValue({
        ...e,
        amount: e.amount / 1000,
        description: this.i18n.label(e.description),
      });
  }
  save() {
    const { payInFull, paymentDate, method, ...v } = this.form.getRawValue();
    const original = this.original();
    const amount = toFils(v.amount);
    const payment =
      !original && payInFull
        ? { id: this.paymentId, amount, method, date: paymentDate, reference: '', notes: '' }
        : undefined;
    if (
      payment &&
      (!validDate(paymentDate) || paymentDate < v.date || paymentDate > this.store.today())
    ) {
      this.error.set('Choose a payment date between the expense date and today.');
      return;
    }
    const description =
      original && !this.form.controls.description.dirty
        ? original.description
        : v.description.trim();
    void this.submit(
      this.form.valid &&
        v.due >= v.date &&
        !!description &&
        v.amount === amount / 1000 &&
        amount >= this.payments().paid &&
        v.date <= (this.payments().firstPayment || this.store.today()),
      () =>
        this.accounts.expense(
          { ...v, id: original?.id ?? this.id, amount, description },
          original,
          payment,
        ),
      original ? 'Expense updated.' : 'Expense recorded.',
    );
  }
}
const periods = [
  'All dates',
  'Today',
  'Yesterday',
  'Last 7 days',
  'This week',
  'This month',
  'Last month',
  'Custom range',
] as const;
type ExpensePeriod = (typeof periods)[number];

function datesFor(period: ExpensePeriod, today: string) {
  switch (period) {
    case 'Today':
      return { from: today, to: today };
    case 'Yesterday':
      return { from: shiftDay(today, -1), to: shiftDay(today, -1) };
    case 'Last 7 days':
      return { from: shiftDay(today, -6), to: today };
    case 'This week':
      return { from: startOfWeek(today), to: shiftDay(startOfWeek(today), 6) };
    case 'This month':
      return { from: monthStart(today), to: shiftDay(shiftMonth(today, 1), -1) };
    case 'Last month':
      return { from: shiftMonth(today, -1), to: shiftDay(monthStart(today), -1) };
    default:
      return { from: '', to: '' };
  }
}
@Component({
  selector: 'app-expenses',
  imports: [
    FormsModule,
    Dialog,
    Icon,
    Badge,
    AccountNav,
    ExpenseEditor,
    PaymentDialog,
    PaymentHistory,
    ExpenseTable,
    UndoPayment,
  ],
  templateUrl: './expenses.html',
  styleUrl: './expenses.css',
})
export class Expenses extends AccountView {
  readonly categories = expenseCategories;
  readonly query = signal('');
  readonly category = signal('');
  readonly status = signal('');
  readonly selected = signal('');
  readonly review = signal<PaymentReview | null>(null);
  undo(id: string) {
    const e = this.accountsByExpense().find((e) => e.id === id);
    if (e?.paid)
      this.review.set({
        description: e.description,
        balance: e.balance,
        payments: e.payments.filter((p) => !p.voided).sort((a, b) => b.date.localeCompare(a.date)),
      });
  }
  readonly dialog = signal<'' | 'new' | 'pay'>('');
  readonly editing = signal<Expense | undefined>(undefined);
  edit(id: string) {
    this.editing.set(this.store.data().expenses.find((e) => e.id === id));
  }
  readonly dates = ['Expense date', 'Due date', 'Settlement date'] as const;
  readonly periods = periods;
  readonly basis = signal<(typeof this.dates)[number]>('Expense date');
  readonly period = signal<ExpensePeriod>('All dates');
  readonly custom = signal({ from: '', to: '' });
  readonly range = computed(() =>
    this.period() === 'Custom range' ? this.custom() : datesFor(this.period(), this.store.today()),
  );
  readonly invalidRange = computed(() => {
    const { from, to } = this.range();
    return !!(from && to && from > to);
  });
  readonly byPayment = computed(() => this.basis() === 'Settlement date');
  readonly filtered = computed(
    () =>
      this.query() ||
      this.category() ||
      this.status() ||
      this.basis() !== 'Expense date' ||
      this.period() !== 'All dates',
  );
  changeDate(key: 'from' | 'to', value: string) {
    this.custom.set({ ...this.range(), [key]: value });
    this.period.set('Custom range');
  }
  clearFilters() {
    this.query.set('');
    this.category.set('');
    this.status.set('');
    this.basis.set('Expense date');
    this.period.set('All dates');
    this.custom.set({ from: '', to: '' });
  }
  private readonly accountsByExpense = computed(() => {
    const data = this.store.data();
    const groups = new Map<string, ExpensePayment[]>();
    for (const p of data.expensePayments) {
      const list = groups.get(p.expenseId) ?? [];
      list.push(p);
      groups.set(p.expenseId, list);
    }
    return data.expenses.map((e) => {
      const payments = groups.get(e.id) ?? [];
      const { paid, lastPayment } = paymentSummary(payments);
      return { ...e, displayRef: this.ref(e.id), ...totals(e.amount, paid), lastPayment, payments };
    });
  });
  readonly rows = computed(() => {
    if (this.invalidRange()) return [];
    const { from, to } = this.range();
    const inPeriod = (day: string) => (!from || day >= from) && (!to || day <= to);
    const query = this.query().toLowerCase().trim();
    return this.accountsByExpense()
      .filter(
        (e) =>
          (!this.category() || this.category() === e.category) &&
          (!this.status() || this.status() === e.status) &&
          (!query ||
            this.i18n.label(e.description).toLowerCase().includes(query) ||
            e.id.toLowerCase().includes(query)),
      )
      .map((e) => {
        if (this.byPayment()) {
          const matched = paymentSummary(e.payments.filter((p) => inPeriod(p.date)));
          return matched.lastPayment ? { ...e, matched } : null;
        }
        return inPeriod(this.basis() === 'Due date' ? e.due : e.date)
          ? { ...e, matched: null }
          : null;
      })
      .filter((e) => e !== null);
  });
  readonly periodPaid = computed(() =>
    this.rows().reduce((sum, row) => sum + (row.matched?.paid ?? 0), 0),
  );
  readonly summary = computed(() => {
    const rows = this.rows();
    const total = rows.reduce((n, e) => n + e.total, 0);
    const paid = rows.reduce((n, e) => n + e.paid, 0);
    return [
      { label: 'Total expenses', icon: 'wallet', amount: total, tone: 'total' },
      { label: 'Total paid', icon: 'check-ring', amount: paid, tone: 'paid' },
      { label: 'Remaining balance', icon: 'clock', amount: total - paid, tone: 'balance' },
    ] as const;
  });
  readonly item = computed(() => this.accountsByExpense().find((e) => e.id === this.selected()));
  readonly payments = computed(() =>
    this.store
      .data()
      .expensePayments.filter((p) => p.expenseId === this.selected())
      .map((p) => ({ ...p, account: this.i18n.label(this.item()?.description ?? '') }))
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
}
