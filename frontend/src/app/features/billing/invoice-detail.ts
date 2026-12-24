import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { balances, paymentLimit, toFils } from '../../core/finance';
import { newId } from '../../core/date';
import { policiesOn } from '../../core/policies';
import { Invoice, Payment } from '../../core/models';
import { Badge } from '../../ui/badge';
import { Icon } from '../../ui/icon';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
import { InvoiceCommissionDialog } from './invoice-commission-dialog';
import { InvoiceEditor } from './invoice-editor';
import { DeleteRecord } from '../../ui/delete-record';
import { hasPostedEarnings, RecordCorrections } from '../../core/record-corrections';
@Component({
  selector: 'app-invoice',
  imports: [
    FormsModule,
    RouterLink,
    Badge,
    Icon,
    Dialog,
    InvoiceCommissionDialog,
    InvoiceEditor,
    DeleteRecord,
  ],
  templateUrl: './invoice-detail.html',
})
export class InvoiceDetail {
  readonly i18n = inject(LanguageService);
  private saving = false;
  private paymentRequest = '';
  readonly id = input.required<string>();
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly invoice = computed(() => this.store.invoices().find((i) => i.id === this.id()));
  readonly claim = computed(() => this.store.data().claims.find((c) => c.invoiceId === this.id()));
  readonly balance = computed(() => (this.invoice() ? balances(this.invoice()!) : undefined));
  readonly paying = signal(false);
  readonly editingCommission = signal(false);
  private readonly corrections = inject(RecordCorrections);
  readonly editing = signal<Invoice | null>(null);
  readonly editingInsurance = signal<Invoice | null>(null);
  readonly policyId = signal('');
  readonly policies = computed(() => {
    const i = this.invoice();
    return i ? policiesOn(this.store.data(), i.patientId, i.date) : [];
  });
  readonly linkedPolicy = computed(() =>
    this.policies().find((p) => p.id === (this.claim()?.policyId || this.invoice()?.policyId)),
  );
  readonly insuranceAmount = signal<number | null>(null);
  readonly insuranceBusy = signal(false);
  readonly lockedItems = computed(
    () => !!this.invoice() && hasPostedEarnings(this.store.data(), this.invoice()!),
  );
  readonly receipt = signal<Payment | null>(null);
  readonly payer = signal<Payment['payer']>('Patient');
  readonly amount = signal<number | null>(null);
  readonly method = signal('Card');
  readonly error = signal('');
  openInsurance(invoice: Invoice) {
    this.insuranceAmount.set(invoice.insurerShare / 1000);
    this.policyId.set(invoice.policyId ?? '');
    this.error.set('');
    this.editingInsurance.set(invoice);
  }
  async saveInsurance(original: Invoice) {
    if (this.insuranceBusy() || this.insuranceAmount() === null) return;
    this.insuranceBusy.set(true);
    try {
      await this.corrections.insurance(original, toFils(this.insuranceAmount()!), this.policyId());
      this.editingInsurance.set(null);
      this.feedback.show('Insurance allocation saved.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.insuranceBusy.set(false);
    }
  }
  readonly limit = computed(() =>
    this.invoice() ? paymentLimit(this.invoice()!, this.payer(), this.claim()) : 0,
  );
  openPayment(): void {
    const i = this.invoice();
    if (!i) return;
    this.paymentRequest = newId();
    this.payer.set(balances(i).patientBalance > 0 ? 'Patient' : 'Insurer');
    this.amount.set(this.limit() / 1000);
    this.error.set('');
    this.paying.set(true);
  }
  switchPayer(payer: Payment['payer']): void {
    this.payer.set(payer);
    this.amount.set(this.limit() / 1000);
    this.error.set('');
  }
  async save(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.recordPayment(
        this.id(),
        {
          amount: toFils(this.amount() ?? 0),
          date: this.store.today(),
          payer: this.payer(),
          method: this.method(),
        },
        this.paymentRequest,
      );
      this.paying.set(false);
      this.feedback.show('Payment recorded.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
  print(): void {
    window.print();
  }
}
