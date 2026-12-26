import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { toFils } from '../../core/finance';
import { invoiceShares, receivedFor, matchesShare, shareOption } from '../../core/insurance-shares';
import { policiesOn } from '../../core/policies';
import { Claim, claimStatuses, ClaimStatus, Invoice } from '../../core/models';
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
  private readonly byInvoice = computed(() => {
    const byId = new Map<string, Claim[]>();
    for (const c of this.store.data().claims) {
      if (c.id === this.selected()) continue;
      const siblings = byId.get(c.invoiceId) ?? [];
      siblings.push(c);
      byId.set(c.invoiceId, siblings);
    }
    return byId;
  });
  availableShares(i: Invoice) {
    const claims = this.byInvoice().get(i.id) ?? [];
    return invoiceShares(i).filter((row) => !claims.some((c) => matchesShare(i, row, c)));
  }
  readonly available = computed(() =>
    this.store.invoices().filter((i) => this.availableShares(i).length > 0),
  );
  readonly rows = computed(() =>
    this.store
      .data()
      .claims.map((c) => {
        const i = this.invoiceMap().get(c.invoiceId)!;
        return { c, i, received: receivedFor(i, c) };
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
              r.c.member +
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
        this.section.set('Claims');
        const policy = params.get('policy') ?? '';
        const id = params.get('claim');
        const invoice = this.invoiceMap().get(invoiceId)!;
        const shares = invoiceShares(invoice);
        const target = shares.find((row) => shareOption(invoice, row) === policy);
        const claims = this.store.data().claims.filter((c) => c.invoiceId === invoiceId);
        const existing = id
          ? claims.find((c) => c.id === id)
          : policy
            ? claims.find((c) =>
                target ? matchesShare(invoice, target, c) : c.policyId === policy,
              )
            : shares.length === 1
              ? claims[0]
              : undefined;
        this.open(existing, invoiceId, policy);
      } else this.editing.set(false);
    });
  }
  open(claim?: Claim, invoiceId = '', policyId = ''): void {
    this.selected.set(claim?.id ?? '');
    this.error.set('');
    if (claim) this.form.controls.invoiceId.disable();
    else this.form.controls.invoiceId.enable();
    const invoice = claim && this.invoiceMap().get(claim.invoiceId);
    const linked =
      invoice && invoiceShares(invoice).find((row) => matchesShare(invoice, row, claim!));
    this.form.reset({
      invoiceId: claim?.invoiceId ?? invoiceId,
      policyId: claim?.policyId || (invoice && linked ? shareOption(invoice, linked) : ''),
      provider: claim?.provider ?? '',
      member: claim?.member ?? '',
      requested: (claim?.requested ?? this.invoiceMap().get(invoiceId)?.insurerShare ?? 0) / 1000,
      approved: (claim?.approved ?? 0) / 1000,
      status: claim?.status ?? 'Draft',
    });
    if (!claim && invoiceId) this.chooseInvoice(policyId);
    this.editing.set(true);
  }
  activeInvoice() {
    return this.invoiceMap().get(this.form.controls.invoiceId.value);
  }
  lockedPolicy() {
    return (
      !!this.selected() &&
      (!!this.activeInvoice()?.coverage?.length ||
        !!this.store.data().claims.find((c) => c.id === this.selected())?.policyId)
    );
  }
  policies() {
    const invoice = this.activeInvoice();
    if (!invoice) return [];
    const shares = this.availableShares(invoice);
    const registered = policiesOn(this.store.data(), invoice.patientId, invoice.date);
    if (!invoice.coverage?.length && !invoice.policyId) return registered;
    return shares.map((row) => {
      const policy = registered.find((p) => p.id === row.policyId);
      return {
        id: shareOption(invoice, row),
        provider: policy?.provider ?? row.provider,
        member: policy?.member ?? row.member,
        percent: row.percent,
      };
    });
  }
  allocation() {
    const invoice = this.activeInvoice();
    return invoice
      ? this.availableShares(invoice).find((row) => {
          const option = shareOption(invoice, row);
          return !option || option === this.form.controls.policyId.value;
        })
      : undefined;
  }
  chooseInvoice(preferred = '') {
    const options = this.policies();
    const id =
      options.find((p) => p.id === preferred)?.id ?? (options.length === 1 ? options[0].id : '');
    this.form.controls.policyId.setValue(id);
    this.choosePolicy();
  }
  choosePolicy(): void {
    const policy = this.policies().find((p) => p.id === this.form.controls.policyId.value);
    this.form.patchValue({
      provider: policy?.provider ?? '',
      member: policy?.member ?? '',
      requested: (this.allocation()?.amount ?? 0) / 1000,
      approved: 0,
      status: 'Draft',
    });
    this.error.set('');
  }
  async save(): Promise<void> {
    const allocation = this.allocation();
    if (!allocation && this.activeInvoice()) {
      this.error.set('Choose an available policy on this invoice.');
      return;
    }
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
        policyId: allocation?.provider && !allocation.policyId ? undefined : v.policyId,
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
