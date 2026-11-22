import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { expenseAccount, expenseCategories, Expense } from '../../core/accounts';
import { toFils } from '../../core/finance';
import { newId } from '../../core/date';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Badge } from '../../ui/badge';
import { AccountView, AccountNav, PostingDialog, PostingActions } from './account-ui';
import { PaymentDialog } from './payment-dialog';
import { PaymentHistory } from './payment-history';
@Component({
  selector: 'expense-editor',
  imports: [Dialog, ReactiveFormsModule, PostingActions],
  template: ` <ui-dialog
    [heading]="i18n.label('Add expense')"
    (dismissed)="!busy() && dismissed.emit()"
    ><form ngNativeValidate [formGroup]="form" (ngSubmit)="save()">
      <fieldset class="posting-fields" [disabled]="reviewing()">
        <div class="form-grid">
          <label
            >{{ i18n.label('Category')
            }}<select formControlName="category">
              @for (c of categories; track c) {
                <option [value]="c">{{ i18n.label(c) }}</option>
              }
            </select></label
          ><label
            >{{ i18n.label('Amount (JOD)')
            }}<input type="number" min=".001" step=".001" required formControlName="amount"
          /></label>
          <label
            >{{ i18n.label('Expense date')
            }}<input type="date" required [max]="store.today()" formControlName="date" /></label
          ><label
            >{{ i18n.label('Due date')
            }}<input type="date" required [min]="form.controls.date.value" formControlName="due"
          /></label>
        </div>
        <label
          >{{ i18n.label('Description')
          }}<textarea required maxlength="300" dir="auto" formControlName="description"></textarea>
        </label>
      </fieldset>
      <posting-actions
        [busy]="busy()"
        [reviewing]="reviewing()"
        [error]="error()"
        confirm="Save expense"
        (back)="reviewing() ? reviewing.set(false) : dismissed.emit()"
      /></form
  ></ui-dialog>`,
})
export class ExpenseEditor extends PostingDialog {
  readonly categories = expenseCategories;
  private readonly id = newId();
  readonly form = inject(FormBuilder).nonNullable.group({
    category: ['Rent' as Expense['category']],
    amount: [0, [Validators.required, Validators.min(0.001)]],
    date: [this.store.today(), Validators.required],
    due: [this.store.today(), Validators.required],
    description: ['', Validators.required],
  });
  save() {
    const v = this.form.getRawValue();
    void this.submit(
      this.form.valid && v.due >= v.date && !!v.description.trim(),
      () => this.accounts.expense({ ...v, id: this.id, amount: toFils(v.amount) }),
      'Expense recorded.',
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
  ],
  templateUrl: './expenses.html',
})
export class Expenses extends AccountView {
  readonly categories = expenseCategories;
  readonly query = signal('');
  readonly category = signal('');
  readonly status = signal('');
  readonly selected = signal('');
  readonly dialog = signal<'' | 'new' | 'pay'>('');
  readonly rows = computed(() =>
    this.store
      .data()
      .expenses.map((e) => ({ ...e, ...expenseAccount(this.store.data(), e) }))
      .filter(
        (e) =>
          (!this.category() || this.category() === e.category) &&
          (!this.status() || this.status() === e.status) &&
          this.i18n.label(e.description).toLowerCase().includes(this.query().trim().toLowerCase()),
      ),
  );
  readonly item = computed(() => {
    const e = this.store.data().expenses.find((e) => e.id === this.selected());
    return e ? { ...e, ...expenseAccount(this.store.data(), e) } : undefined;
  });
  readonly payments = computed(() =>
    this.store
      .data()
      .expensePayments.filter((p) => p.expenseId === this.selected())
      .map((p) => ({ ...p, account: this.i18n.label(this.item()?.description ?? '') }))
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
}
