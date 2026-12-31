import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  expensePaymentsFor,
  paymentMethods,
  paymentSummary,
  totals,
  ExpensePayment,
  CashPayment,
  Expense,
} from '../../core/accounts';
import { toFils } from '../../core/finance';
import { categoryLabel, CategoryList, validCategory } from '../../core/categories';
import { CategoryField } from '../../ui/category-field';
import { searchText } from '../../core/i18n/search';
import { newId } from '../../core/date';
import { AccountDateFilter } from './account-period';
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
  imports: [Dialog, ReactiveFormsModule, PostingActions, CategoryField],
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
class ExpenseEditor extends PostingDialog implements OnInit {
  readonly original = input<Expense>();
  readonly payments = computed(() =>
    expensePaymentsFor(this.store.data(), this.original()?.id ?? ''),
  );
  readonly toFils = toFils;
  readonly categories = computed(() => new CategoryList(this.store.data(), 'expenses'));
  readonly methods = paymentMethods;
  private readonly id = newId();
  private readonly paymentId = newId();
  readonly form = inject(FormBuilder).nonNullable.group({
    category: ['Rent', Validators.required],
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
        category: this.categories().resolve(e.category),
        amount: e.amount / 1000,
        description: this.i18n.label(e.description),
      });
  }
  save() {
    const { payInFull, paymentDate, method, ...v } = this.form.getRawValue();
    if (!validCategory(v.category)) {
      this.form.controls.category.markAsTouched();
      return;
    }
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
  styleUrls: ['../../ui/financial-filters.css', './expenses.css'],
})
export class Expenses extends AccountView {
  readonly categories = computed(() => new CategoryList(this.store.data(), 'expenses'));
  readonly categoryLabel = (name: string) => categoryLabel('expenses', name, this.i18n.language());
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
        payments: e.activePayments,
      });
  }
  readonly adding = signal(false);
  readonly paying = signal('');
  readonly editing = signal<Expense | undefined>(undefined);
  edit(id: string) {
    this.editing.set(this.store.data().expenses.find((e) => e.id === id));
  }
  readonly dates = ['Expense date', 'Due date', 'Settlement date'] as const;
  readonly dateFilter = new AccountDateFilter(this.store.today);
  readonly basis = signal<(typeof this.dates)[number]>('Expense date');
  readonly byPayment = computed(() => this.basis() === 'Settlement date');
  readonly filtered = computed(
    () =>
      this.query() ||
      this.category() ||
      this.status() ||
      this.basis() !== 'Expense date' ||
      this.dateFilter.period() !== 'All dates',
  );
  clearFilters() {
    this.query.set('');
    this.category.set('');
    this.status.set('');
    this.basis.set('Expense date');
    this.dateFilter.clear();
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
      // Keep voided receipts in the full history only. Never merge payments made on the same day.
      const history = (groups.get(e.id) ?? []).sort((a, b) => b.date.localeCompare(a.date));
      const activePayments = history.filter((p) => !p.voided);
      const { paid, lastPayment } = paymentSummary(activePayments);
      return {
        ...e,
        displayRef: this.ref(e.id),
        ...totals(e.amount, paid),
        lastPayment,
        history,
        activePayments,
      };
    });
  });
  readonly rows = computed(() => {
    if (this.dateFilter.invalid()) return [];
    const query = searchText(this.query());
    return this.accountsByExpense()
      .filter(
        (e) =>
          (!this.category() || this.category() === this.categories().resolve(e.category)) &&
          (this.status() === 'Outstanding'
            ? e.balance > 0
            : !this.status() || this.status() === e.status) &&
          (!query ||
            searchText(this.i18n.label(e.description)).includes(query) ||
            searchText(this.categoryLabel(e.category)).includes(query) ||
            e.id.toLowerCase().includes(query)),
      )
      .map((e) => {
        if (this.byPayment()) {
          const payments = e.activePayments.filter((p) => this.dateFilter.includes(p.date));
          return payments.length
            ? { ...e, matched: { ...paymentSummary(payments), payments } }
            : null;
        }
        return this.dateFilter.includes(this.basis() === 'Due date' ? e.due : e.date)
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
      { label: 'Outstanding balance', amount: total - paid, tone: 'balance' },
    ] as const;
  });
  readonly item = computed(() => this.accountsByExpense().find((e) => e.id === this.selected()));
  readonly payments = computed(() => {
    const item = this.item();
    if (!item) return [];
    const account = this.i18n.label(item.description);
    return item.history.map((p) => ({ ...p, account }));
  });
}
