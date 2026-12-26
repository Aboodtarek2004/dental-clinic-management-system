import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { balances, paymentLimit, toFils } from '../../core/finance';
import { newId } from '../../core/date';
import { addInsuranceRow, policiesOn } from '../../core/policies';
import {
  type ShareInput,
  shareInputs,
  splitInsurance,
  invoiceShares,
  shareOption,
  matchesShare,
  receivedFor,
} from '../../core/insurance-shares';
import { InsuranceSplit } from './insurance-split';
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
    InsuranceSplit,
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
  readonly claims = computed(() =>
    this.store.data().claims.filter((c) => c.invoiceId === this.id()),
  );
  readonly approved = computed(() => this.claims().reduce((sum, c) => sum + c.approved, 0));
  readonly paymentClaim = signal('');
  readonly claim = computed(() => this.claims().find((c) => c.id === this.paymentClaim()));
  readonly breakdown = computed(() => {
    const invoice = this.invoice();
    if (!invoice) return [];
    const policies = policiesOn(this.store.data(), invoice.patientId, invoice.date);
    return invoiceShares(invoice).map((row) => {
      const claim = this.claims().find((c) => matchesShare(invoice, row, c));
      const policy = policies.find((p) => p.id === row.policyId);
      const paid = claim ? receivedFor(invoice, claim) : 0;
      return {
        ...row,
        claim,
        option: shareOption(invoice, row),
        provider: claim?.provider ?? policy?.provider ?? row.provider,
        member: claim?.member ?? policy?.member ?? row.member,
        paid,
        remaining: row.amount - paid,
        limit: paymentLimit(invoice, 'Insurer', claim),
      };
    });
  });
  payerName(p: Payment) {
    if (p.payer === 'Patient') return this.i18n.t('Patient');
    const claim = p.claimId
      ? this.claims().find((c) => c.id === p.claimId)
      : this.claims().length === 1
        ? this.claims()[0]
        : undefined;
    return claim ? claim.provider + ' · ' + claim.id : this.i18n.t('Insurer');
  }
  readonly balance = computed(() => (this.invoice() ? balances(this.invoice()!) : undefined));
  readonly paying = signal(false);
  readonly editingCommission = signal(false);
  private readonly corrections = inject(RecordCorrections);
  readonly editing = signal<Invoice | null>(null);
  readonly editingInsurance = signal<Invoice | null>(null);
  readonly shares = signal<ShareInput[]>([]);
  readonly insuranceBusy = signal(false);
  readonly lockedItems = computed(
    () => !!this.invoice() && hasPostedEarnings(this.store.data(), this.invoice()!),
  );
  readonly receipt = signal<Payment | null>(null);
  readonly payer = signal<Payment['payer']>('Patient');
  readonly amount = signal<number | null>(null);
  readonly method = signal('Card');
  readonly error = signal('');
  openInsurance(invoice: Invoice, add = false) {
    const rows = shareInputs(invoice, this.claims());
    this.shares.set(
      add
        ? addInsuranceRow(rows, policiesOn(this.store.data(), invoice.patientId, invoice.date))
        : rows,
    );
    this.error.set('');
    this.editingInsurance.set(invoice);
  }
  async saveInsurance(original: Invoice) {
    if (this.insuranceBusy()) return;
    const result = splitInsurance(this.shares(), balances(original).total);
    if (result.error) {
      this.error.set(result.error);
      return;
    }
    this.insuranceBusy.set(true);
    try {
      await this.corrections.insurance(original, result.allocation);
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
  openPayment(claimId = ''): void {
    const i = this.invoice();
    if (!i) return;
    this.paymentRequest = newId();
    this.paymentClaim.set(
      claimId || (this.breakdown().length === 1 ? (this.claims()[0]?.id ?? '') : ''),
    );
    this.payer.set(!claimId && balances(i).patientBalance > 0 ? 'Patient' : 'Insurer');
    this.amount.set(this.limit() / 1000);
    this.error.set('');
    this.paying.set(true);
  }
  pickClaim(id: string) {
    this.paymentClaim.set(id);
    this.switchPayer('Insurer');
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
          ...(this.payer() === 'Insurer' && this.paymentClaim()
            ? { claimId: this.paymentClaim() }
            : {}),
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
