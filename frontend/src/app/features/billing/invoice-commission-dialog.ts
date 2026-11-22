import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { Invoice, InvoiceCommission } from '../../core/models';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { invoiceCommissionPreview, validPercent } from '../../core/invoice-commission';
import { rateOn } from '../../core/accounts';
import { LanguageService } from '../../core/i18n/language';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';

@Component({
  selector: 'invoice-commission-dialog',
  imports: [Dialog, ReactiveFormsModule],
  templateUrl: './invoice-commission-dialog.html',
  styles:
    '.completion-check{display:flex;align-items:center;gap:.65rem}.completion-check input{width:auto;flex:none}',
})
export class InvoiceCommissionDialog implements OnInit {
  readonly invoice = input.required<Invoice>();
  readonly saved = output<string>();
  readonly dismissed = output<void>();
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  private readonly feedback = inject(Feedback);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly reviewed = signal<string | null>(null);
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
  readonly terms = computed((): InvoiceCommission => ({
    doctorId: this.values().doctorId ?? '',
    percent: this.values().percent ?? NaN,
    standaloneCompleted: this.values().standaloneCompleted === true,
  }));
  readonly hasRate = computed(() => validPercent(this.terms().percent));
  readonly suggestion = computed(() =>
    rateOn(this.store.data(), this.terms().doctorId, this.invoice().date),
  );
  readonly preview = computed(() =>
    invoiceCommissionPreview(this.store.data(), this.invoice(), this.terms()),
  );
  readonly changedRate = computed(
    () =>
      !!this.invoice().doctorCommission &&
      this.invoice().doctorCommission!.percent !== this.terms().percent,
  );
  ngOnInit() {
    const i = this.invoice();
    const suggested = this.store.patient(i.patientId)?.dentistId;
    this.form.patchValue({
      doctorId:
        this.lockedDoctor() ?? this.store.dentists().find((d) => d.id === suggested)?.id ?? '',
      percent: i.doctorCommission?.percent ?? null,
      standaloneCompleted: i.doctorCommission?.standaloneCompleted ?? false,
    });
  }
  money(value: number) {
    return this.i18n.money(value) + ' ' + this.i18n.t('JOD');
  }
  selectDoctor() {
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
      this.error.set('Choose the treating doctor and enter an invoice rate from 0 to 100%.');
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
      if (id) await this.store.updateInvoiceCommission(id, terms, reason, reviewed);
      else id = await this.store.issueInvoice({ ...i, doctorCommission: terms }, reviewed);
      this.feedback.show(i.id ? 'Invoice commission saved.' : 'Invoice issued.');
      this.saved.emit(id);
    } catch (e) {
      this.error.set(errorText(e));
      this.reviewed.set(null);
    } finally {
      this.busy.set(false);
    }
  }
}
