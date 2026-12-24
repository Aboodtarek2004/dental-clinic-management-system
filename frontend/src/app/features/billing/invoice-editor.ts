import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore } from '../../core/clinic-store';
import { procedureRef } from '../../core/accounts';
import { newId } from '../../core/date';
import { InvoiceCommissionDialog } from './invoice-commission-dialog';
import { subtotal, toFils } from '../../core/finance';
import { policiesOn } from '../../core/policies';
import { Invoice, Procedure } from '../../core/models';
import { ProcedureEditor, blankProcedure, validRows } from '../../ui/procedure-editor';
import { PatientPicker } from '../../ui/patient-picker';
import { Dialog } from '../../ui/dialog';
@Component({
  selector: 'invoice-editor',
  imports: [FormsModule, Dialog, PatientPicker, ProcedureEditor, InvoiceCommissionDialog],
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
  readonly patient = signal('');
  readonly plan = signal('');
  readonly policyId = signal('');
  readonly policies = computed(() =>
    policiesOn(this.store.data(), this.patient(), this.original()?.date ?? this.store.today()),
  );
  readonly discount = signal(0);
  readonly insurer = signal(0);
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
          (p.status !== 'Cancelled' || p.id === this.original()?.planId) &&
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
      this.policyId.set(original.policyId ?? '');
      this.plan.set(original.planId ?? '');
      this.items.set(original.items.map((row) => ({ ...row })));
      this.discount.set(original.discount / 1000);
      this.insurer.set(original.insurerShare / 1000);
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
    this.policyId.set('');
    this.insurer.set(0);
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
  save(): void {
    if (!this.patient() || !validRows(this.items())) {
      this.error.set('Select a patient and enter valid procedure details.');
      return;
    }
    if (
      this.total() < 0 ||
      this.discount() < 0 ||
      this.insurer() < 0 ||
      toFils(this.insurer()) > this.total()
    ) {
      this.error.set('Check the fees, discount and insurer share.');
      return;
    }
    this.error.set('');
    this.draft.set({
      requestId: this.requestId,
      id: this.original()?.id ?? '',
      patientId: this.patient(),
      planId: this.plan() || null,
      date: this.original()?.date ?? this.store.today(),
      items: this.items(),
      discount: toFils(this.discount()),
      policyId: this.insurer() > 0 ? this.policyId() || undefined : undefined,
      insurerShare: toFils(this.insurer()),
      payments: [],
    });
  }
}
