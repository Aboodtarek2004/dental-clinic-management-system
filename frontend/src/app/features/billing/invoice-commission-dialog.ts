import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { Invoice, InvoiceCommission } from '../../core/models';
import { ClinicStore, errorText } from '../../core/clinic-store';
import {
  fixedCommission,
  invoiceCommissionPreview,
  validPercent,
} from '../../core/invoice-commission';
import { rateOn } from '../../core/accounts';
import { LanguageService } from '../../core/i18n/language';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
import { RecordCorrections } from '../../core/record-corrections';

@Component({
  selector: 'invoice-commission-dialog',
  imports: [Dialog, ReactiveFormsModule],
  templateUrl: './invoice-commission-dialog.html',
  styles:
    '.completion-check{display:flex;align-items:center;gap:.65rem}.completion-check input{width:auto;flex:none}',
})
export class InvoiceCommissionDialog implements OnInit {
  readonly invoice = input.required<Invoice>();
  readonly original = input<Invoice>();
  private readonly corrections = inject(RecordCorrections);
  readonly saved = output<string>();
  readonly dismissed = output<void>();
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  private readonly feedback = inject(Feedback);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly reviewed = signal<string | null>(null);
  readonly byAmount = signal(false);
  readonly amount = signal<number | null>(null);
  private readonly fb = inject(FormBuilder);
  readonly form = this.fb.group({
    doctorId: ['', Validators.required],
    percent: [null as number | null, [Validators.required, Validators.min(0), Validators.max(100)]],
    standaloneCompleted: [false],
    reason: [''],
  });
  private readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  readonly plan = computed(() =>
    this.store.data().plans.find((p) => p.id === this.invoice().planId),
  );
  readonly lockedDoctor = computed(
    () => this.invoice().doctorCommission?.doctorId ?? this.plan()?.dentistId,
  );
  private readonly rateTerms = computed((): InvoiceCommission => ({
    doctorId: this.values().doctorId ?? '',
    percent: this.values().percent ?? NaN,
    standaloneCompleted: this.values().standaloneCompleted === true,
  }));
  readonly allocation = computed(() => {
    const amount = this.amount();
    if (!this.byAmount() || amount === null) return null;
    const fils = Math.round(amount * 1000);
    if (Math.abs(amount * 1000 - fils) > 0.000001) return null;
    const previous = this.invoice().doctorCommission;
    if (previous?.fixed?.amount === fils)
      return { percent: previous.percent, fixed: previous.fixed };
    const basis = invoiceCommissionPreview(this.store.data(), this.invoice(), this.rateTerms());
    return fixedCommission(basis.rows, fils);
  });
  readonly terms = computed((): InvoiceCommission => ({
    ...this.rateTerms(),
    ...this.allocation(),
  }));
  readonly hasRate = computed(() =>
    this.byAmount() ? !!this.allocation() : validPercent(this.terms().percent),
  );
  readonly suggestion = computed(() =>
    rateOn(this.store.data(), this.terms().doctorId, this.invoice().date),
  );
  readonly preview = computed(() =>
    invoiceCommissionPreview(this.store.data(), this.invoice(), this.terms()),
  );
  readonly changedRate = computed(
    () =>
      !!this.invoice().doctorCommission &&
      (this.invoice().doctorCommission!.percent !== this.terms().percent ||
        JSON.stringify(this.invoice().doctorCommission!.fixed) !==
          JSON.stringify(this.terms().fixed)),
  );
  ngOnInit() {
    const i = this.invoice();
    const original = this.original();
    const previous =
      i.doctorCommission ??
      (original?.patientId === i.patientId && original.planId === i.planId
        ? original.doctorCommission
        : undefined);
    const suggested = this.store.patient(i.patientId)?.dentistId;
    this.form.patchValue({
      doctorId:
        this.lockedDoctor() ??
        previous?.doctorId ??
        this.store.dentists().find((d) => d.id === suggested)?.id ??
        '',
      percent: previous?.percent ?? null,
      standaloneCompleted: previous?.standaloneCompleted ?? false,
    });
    if (previous?.fixed) this.enterAmount(previous.fixed.amount / 1000);
  }
  enterAmount(value: number | null) {
    this.byAmount.set(true);
    this.amount.set(value);
    this.form.controls.percent.setValue(this.allocation()?.percent ?? null);
  }
  money(value: number) {
    return this.i18n.money(value) + ' ' + this.i18n.t('JOD');
  }
  selectDoctor() {
    this.byAmount.set(false);
    this.form.controls.percent.setValue(null);
  }
  back() {
    if (this.reviewed() !== null) {
      this.reviewed.set(null);
      this.error.set('');
    } else this.dismissed.emit();
  }
  async submit() {
    if (this.busy()) return;
    this.error.set('');
    const terms = this.terms(),
      i = this.invoice(),
      reason = this.form.controls.reason.value?.trim() ?? '';
    if (!this.form.valid || !this.hasRate()) {
      this.error.set(
        this.byAmount()
          ? 'Enter a commission amount within the value of the billed services.'
          : 'Choose the treating doctor and enter an invoice rate from 0 to 100%.',
      );
      return;
    }
    if (this.changedRate() && !reason) {
      this.error.set('Enter a reason for the adjustment.');
      return;
    }
    const reviewed = this.reviewed();
    if (reviewed === null) {
      this.reviewed.set(this.preview().snapshot);
      return;
    }
    this.busy.set(true);
    try {
      let id = i.id;
      const original = this.original();
      if (original) await this.corrections.editInvoice(original, i, terms, reviewed);
      else if (id) await this.store.updateInvoiceCommission(id, terms, reason, reviewed);
      else id = await this.store.issueInvoice({ ...i, doctorCommission: terms }, reviewed);
      this.feedback.show(
        original ? 'Invoice updated.' : i.id ? 'Invoice commission saved.' : 'Invoice issued.',
      );
      this.saved.emit(id);
    } catch (e) {
      this.error.set(errorText(e));
      this.reviewed.set(null);
    } finally {
      this.busy.set(false);
    }
  }
}
