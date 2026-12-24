import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { balances, toFils } from '../../core/finance';
import { policiesOn } from '../../core/policies';
import { Claim, claimStatuses, ClaimStatus } from '../../core/models';
import { Badge } from '../../ui/badge';
import { Icon } from '../../ui/icon';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
import { Coverage } from './coverage';
@Component({
  selector: 'app-insurance',
  imports: [FormsModule, ReactiveFormsModule, RouterLink, Badge, Icon, Dialog, Coverage],
  templateUrl: './insurance.html',
})
export class Insurance {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly sections = ['Claims', 'Policies', 'Providers'] as const;
  readonly section = signal<'Claims' | 'Policies' | 'Providers'>('Claims');
  readonly store = inject(ClinicStore);
  private readonly route = inject(ActivatedRoute);
  private readonly feedback = inject(Feedback);
  readonly filter = signal('');
  readonly query = signal('');
  private readonly searchTerm = computed(() => searchText(this.query()));
  readonly editing = signal(false);
  readonly selected = signal('');
  readonly error = signal('');
  readonly statuses = claimStatuses;
  readonly invoiceMap = computed(() => new Map(this.store.data().invoices.map((i) => [i.id, i])));
  readonly available = computed(() => {
    const taken = new Set(
      this.store
        .data()
        .claims.filter((c) => c.id !== this.selected())
        .map((c) => c.invoiceId),
    );
    return this.store.data().invoices.filter((i) => i.insurerShare > 0 && !taken.has(i.id));
  });
  readonly rows = computed(() =>
    this.store
      .data()
      .claims.map((c) => {
        const i = this.invoiceMap().get(c.invoiceId)!;
        return { c, i, received: balances(i).insurerPaid };
      })
      .filter((r) => {
        const f = this.filter();
        const matches =
          !f ||
          (f === 'pending' ? ['Submitted', 'Under Review'].includes(r.c.status) : r.c.status === f);
        return (
          matches &&
          searchText(
            r.c.id +
              ' ' +
              r.c.provider +
              ' ' +
              r.i.id +
              ' ' +
              this.store.patientName(r.i.patientId),
          ).includes(this.searchTerm())
        );
      }),
  );
  readonly form = inject(FormBuilder).nonNullable.group({
    invoiceId: ['', Validators.required],
    policyId: [''],
    provider: ['', Validators.required],
    member: ['', Validators.required],
    requested: [0, [Validators.required, Validators.min(0.001)]],
    approved: [0, Validators.min(0)],
    status: ['Draft' as ClaimStatus, Validators.required],
  });
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.filter.set(params.get('filter') ?? '');
      if (params.has('filter')) this.section.set('Claims');
      const invoiceId = params.get('invoice');
      if (invoiceId && this.invoiceMap().has(invoiceId)) {
        this.open(
          this.store.data().claims.find((c) => c.invoiceId === invoiceId),
          invoiceId,
        );
      } else this.editing.set(false);
    });
  }
  open(claim?: Claim, invoiceId = ''): void {
    this.selected.set(claim?.id ?? '');
    this.error.set('');
    if (claim) this.form.controls.invoiceId.disable();
    else this.form.controls.invoiceId.enable();
    this.form.reset({
      invoiceId: claim?.invoiceId ?? invoiceId,
      policyId: claim?.policyId ?? '',
      provider: claim?.provider ?? '',
      member: claim?.member ?? '',
      requested: (claim?.requested ?? this.invoiceMap().get(invoiceId)?.insurerShare ?? 0) / 1000,
      approved: (claim?.approved ?? 0) / 1000,
      status: claim?.status ?? 'Draft',
    });
    if (!claim && invoiceId) this.chooseInvoice();
    this.editing.set(true);
  }
  lockedPolicy() {
    return (
      !!this.invoiceMap().get(this.form.controls.invoiceId.value)?.policyId ||
      this.store.data().claims.some((c) => c.id === this.selected() && !!c.policyId)
    );
  }
  policies() {
    const invoice = this.invoiceMap().get(this.form.controls.invoiceId.value);
    return invoice ? policiesOn(this.store.data(), invoice.patientId, invoice.date) : [];
  }
  chooseInvoice(): void {
    const invoice = this.invoiceMap().get(this.form.controls.invoiceId.value);
    const policies = this.policies();
    this.form.patchValue({
      requested: (invoice?.insurerShare ?? 0) / 1000,
      policyId: invoice?.policyId || (policies.length === 1 ? policies[0].id : ''),
    });
    this.choosePolicy();
  }
  choosePolicy(): void {
    const policy = this.policies().find((p) => p.id === this.form.controls.policyId.value);
    this.form.patchValue({ provider: policy?.provider ?? '', member: policy?.member ?? '' });
  }
  async save(): Promise<void> {
    if (this.form.invalid) {
      this.error.set('Select an invoice and complete the claim details.');
      return;
    }
    const v = this.form.getRawValue();
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.saveClaim({
        ...v,
        id: this.selected(),
        provider: v.provider.trim(),
        member: v.member.trim(),
        requested: toFils(v.requested),
        approved: toFils(v.approved),
      });
      this.editing.set(false);
      this.feedback.show('Insurance claim saved.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
