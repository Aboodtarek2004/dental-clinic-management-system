import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { subtotal, toFils } from '../../core/finance';
import { Procedure } from '../../core/models';
import { ProcedureEditor, blankProcedure, validRows } from '../../ui/procedure-editor';
import { PatientPicker } from '../../ui/patient-picker';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
@Component({
  selector: 'invoice-editor',
  imports: [FormsModule, Dialog, PatientPicker, ProcedureEditor],
  templateUrl: './invoice-editor.html',
})
export class InvoiceEditor implements OnInit {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly initialPlan = input('');
  readonly dismissed = output<void>();
  readonly saved = output<string>();
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly patient = signal('');
  readonly plan = signal('');
  readonly discount = signal(0);
  readonly insurer = signal(0);
  readonly items = signal<Procedure[]>([blankProcedure()]);
  readonly error = signal('');
  readonly available = computed(() => {
    const invoiced = new Set(this.store.data().invoices.map((i) => i.planId));
    return this.store
      .data()
      .plans.filter(
        (p) => p.patientId === this.patient() && p.status !== 'Cancelled' && !invoiced.has(p.id),
      );
  });
  readonly total = computed(() => subtotal(this.items()) - toFils(this.discount()));
  ngOnInit(): void {
    const p = this.store.data().plans.find((p) => p.id === this.initialPlan());
    if (p) {
      this.patient.set(p.patientId);
      this.choosePlan(p.id);
    }
  }
  choosePatient(id: string): void {
    this.patient.set(id);
    this.choosePlan('');
  }
  choosePlan(id: string): void {
    const p = this.available().find((row) => row.id === id);
    this.plan.set(p?.id ?? '');
    this.items.set(
      p
        ? p.procedures.filter((row) => row.status !== 'Cancelled').map((row) => ({ ...row }))
        : [blankProcedure()],
    );
  }
  async save(): Promise<void> {
    if (!this.patient() || !validRows(this.items())) {
      this.error.set('Select a patient and enter valid procedure details.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      const id = await this.store.issueInvoice({
        id: '',
        patientId: this.patient(),
        planId: this.plan() || null,
        date: this.store.today(),
        items: this.items(),
        discount: toFils(this.discount()),
        insurerShare: toFils(this.insurer()),
        payments: [],
      });
      this.feedback.show('Invoice issued.');
      this.saved.emit(id);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
