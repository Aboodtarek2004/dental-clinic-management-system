import { PagedTable } from '../../ui/paged-table';
import { RecordTools } from '../../ui/record-tools';
import { searchText } from '../../core/i18n/search';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Supplier, purchaseAccount, supplierAccount } from '../../core/accounts';
import { newId } from '../../core/date';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { AccountNav, AccountView, PostingActions, PostingDialog } from './account-ui';
import { PaymentDialog } from './payment-dialog';
import { PaymentHistory } from './payment-history';

@Component({
  selector: 'supplier-editor',
  imports: [Dialog, ReactiveFormsModule, PostingActions],
  template: ` <ui-dialog
    [heading]="i18n.label(row() ? 'Edit supplier' : 'Add supplier')"
    (dismissed)="!busy() && dismissed.emit()"
    ><form ngNativeValidate [formGroup]="form" (ngSubmit)="save()">
      <fieldset class="posting-fields" [disabled]="reviewing()">
        <label
          >{{ i18n.label('Supplier name') }}<input required maxlength="100" formControlName="name"
        /></label>
        <div class="form-grid">
          <label
            >{{ i18n.label('Contact person')
            }}<input required maxlength="100" formControlName="contact" /></label
          ><label
            >{{ i18n.label('Phone')
            }}<input required maxlength="40" type="tel" formControlName="phone"
          /></label>
          <label
            >{{ i18n.label('Email')
            }}<input type="email" maxlength="160" formControlName="email" /></label
          ><label
            >{{ i18n.label('Address') }}<input maxlength="180" formControlName="address"
          /></label>
        </div>
      </fieldset>
      <posting-actions
        [busy]="busy()"
        [reviewing]="reviewing()"
        [error]="error()"
        confirm="Save supplier"
        (back)="reviewing() ? reviewing.set(false) : dismissed.emit()"
      /></form
  ></ui-dialog>`,
})
export class SupplierEditor extends PostingDialog implements OnInit {
  readonly row = input<Supplier>();
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', Validators.required],
    contact: ['', Validators.required],
    phone: ['', Validators.required],
    email: ['', Validators.email],
    address: [''],
  });
  private readonly id = newId();
  ngOnInit() {
    if (this.row()) this.form.patchValue(this.row()!);
  }
  save() {
    void this.submit(
      this.form.valid,
      () =>
        this.accounts.saveSupplier({ ...this.form.getRawValue(), id: this.row()?.id ?? this.id }),
      'Supplier saved.',
    );
  }
}
@Component({
  selector: 'app-suppliers',
  imports: [
    RecordTools,
    PagedTable,
    Dialog,
    RouterLink,
    AccountNav,
    PaymentDialog,
    PaymentHistory,
    SupplierEditor,
    Icon,
  ],
  templateUrl: './suppliers.html',
})
export class Suppliers extends AccountView {
  private readonly route = inject(ActivatedRoute);
  readonly finance = this.route.snapshot.data['area'] === 'Finance';
  readonly paymentsOnly = this.route.snapshot.data['payments'] === true;
  readonly query = signal('');
  readonly selected = signal('');
  readonly dialog = signal<'' | 'new' | 'edit' | 'pay'>('');
  readonly item = computed(() => this.store.data().suppliers.find((s) => s.id === this.selected()));
  readonly rows = computed(() =>
    this.store
      .data()
      .suppliers.map((s) => ({ ...s, ...supplierAccount(this.store.data(), s.id) }))
      .filter((s) =>
        searchText([s.name, s.contact, s.phone, s.email].join(' ')).includes(
          searchText(this.query()),
        ),
      ),
  );
  readonly invoices = computed(() =>
    this.store
      .data()
      .purchases.filter((p) => p.supplierId === this.selected())
      .map((p) => ({ ...p, ...purchaseAccount(this.store.data(), p) })),
  );
  readonly payments = computed(() =>
    this.store
      .data()
      .supplierPayments.filter((p) => !this.selected() || p.supplierId === this.selected())
      .map((p) => ({
        ...p,
        account:
          this.supplier(p.supplierId) +
          ' · ' +
          (this.store.data().purchases.find((i) => i.id === p.purchaseId)?.number ?? p.purchaseId),
      }))
      .filter((p) => !this.paymentsOnly || searchText(p.account).includes(searchText(this.query())))
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
  readonly canPay = computed(() =>
    this.store.data().suppliers.some((s) => supplierAccount(this.store.data(), s.id).balance > 0),
  );
  readonly account = computed(() => supplierAccount(this.store.data(), this.selected()));
}
