import { PlanStatus, Invoice, Procedure } from '../../core/models';
import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { RecordCorrections } from '../../core/record-corrections';
import { Feedback } from '../../ui/feedback';
import { procedureRef } from '../../core/accounts';
import { newId } from '../../core/date';
import { InvoiceCommissionDialog } from './invoice-commission-dialog';
import { subtotal, toFils } from '../../core/finance';
import {
  blankShare,
  type ShareInput,
  shareInputs,
  splitInsurance,
} from '../../core/insurance-shares';
import { InsuranceSplit } from './insurance-split';
import { ProcedureEditor, blankProcedure, validRows } from '../../ui/procedure-editor';
import { PatientPicker } from '../../ui/patient-picker';
import { Dialog } from '../../ui/dialog';
@Component({
  selector: 'invoice-editor',
  imports: [
    InsuranceSplit,
    FormsModule,
    Dialog,
    PatientPicker,
    ProcedureEditor,
    InvoiceCommissionDialog,
  ],
  templateUrl: './invoice-editor.html',
})
export class InvoiceEditor implements OnInit {
  readonly i18n = inject(LanguageService);
  readonly draft = signal<Invoice | null>(null);
  private readonly requestId = newId();
  readonly initialPlan = input('');
  readonly original = input<Invoice>();
  readonly dismissed = output<void>();
  readonly saved = output<string>();
  readonly store = inject(ClinicStore);
  private readonly corrections = inject(RecordCorrections);
  private readonly feedback = inject(Feedback);
  readonly busy = signal(false);
  readonly patient = signal('');
  readonly plan = signal('');
  readonly shares = signal<ShareInput[]>([blankShare()]);
  readonly discount = signal(0);
  readonly date = computed(() => this.original()?.date ?? this.store.today());
  readonly items = signal<Procedure[]>([blankProcedure()]);
  readonly error = signal('');
  readonly available = computed(() => {
    const invoiced = new Set(
      this.store
        .data()
        .invoices.filter((i) => i.id !== this.original()?.id)
        .map((i) => i.planId),
    );
    return this.store
      .data()
      .plans.filter(
        (p) =>
          p.patientId === this.patient() &&
          (p.status !== PlanStatus.Cancelled || p.id === this.original()?.planId) &&
          !invoiced.has(p.id),
      );
  });
  readonly total = computed(() => subtotal(this.items()) - toFils(this.discount()));
  readonly lockedOwner = computed(() => {
    const original = this.original();
    return (
      !!original &&
      (original.payments.length > 0 ||
        this.store.data().claims.some((c) => c.invoiceId === original.id))
    );
  });
  ngOnInit(): void {
    const original = this.original();
    if (original) {
      this.patient.set(original.patientId);
      this.shares.set(shareInputs(original, this.store.data().claims));
      this.plan.set(original.planId ?? '');
      this.items.set(original.items.map((row) => ({ ...row })));
      this.discount.set(original.discount / 1000);
      return;
    }
    const p = this.store.data().plans.find((p) => p.id === this.initialPlan());
    if (p) {
      this.patient.set(p.patientId);
      this.choosePlan(p.id);
    }
  }
  choosePatient(id: string): void {
    this.patient.set(id);
    this.shares.set([blankShare()]);
    this.choosePlan('');
  }
  choosePlan(id: string): void {
    const p = this.available().find((row) => row.id === id);
    this.plan.set(p?.id ?? '');
    this.items.set(
      p
        ? p.procedures
            .map((row, index) => ({ ...row, id: row.id ?? procedureRef(p.id, index) }))
            .filter((row) => row.status !== 'Cancelled')
        : [blankProcedure()],
    );
  }
  async save(): Promise<void> {
    if (this.busy()) return;
    if (!this.patient() || !validRows(this.items())) {
      this.error.set('Select a patient and enter valid procedure details.');
      return;
    }
    const split = splitInsurance(this.shares(), this.total());
    if (split.error || this.discount() < 0) {
      this.error.set(split.error || 'Check the fees, discount and insurer share.');
      return;
    }
    this.error.set('');
    const invoice: Invoice = {
      requestId: this.requestId,
      id: this.original()?.id ?? '',
      patientId: this.patient(),
      planId: this.plan() || null,
      date: this.original()?.date ?? this.store.today(),
      items: this.items(),
      discount: toFils(this.discount()),
      ...split.allocation,
      payments: [],
    };
    if (this.store.commissions()) {
      this.draft.set(invoice);
      return;
    }
    this.busy.set(true);
    try {
      const original = this.original();
      let id = invoice.id;
      if (original) await this.corrections.editInvoice(original, invoice);
      else id = await this.store.issueInvoice(invoice);
      this.feedback.show(original ? 'Invoice updated.' : 'Invoice issued.');
      this.saved.emit(id);
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.busy.set(false);
    }
  }
}
