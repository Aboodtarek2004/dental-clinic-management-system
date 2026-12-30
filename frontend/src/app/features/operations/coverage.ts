import { PagedTable } from '../../ui/paged-table';
import { RecordTools } from '../../ui/record-tools';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { nextId } from '../../core/date';
import { toFils } from '../../core/finance';
import { Policy, Provider } from '../../core/models';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { PatientPicker } from '../../ui/patient-picker';
import { Feedback } from '../../ui/feedback';
@Component({
  selector: 'insurance-coverage',
  imports: [RecordTools, PagedTable, ReactiveFormsModule, Dialog, Icon, PatientPicker],
  templateUrl: './coverage.html',
})
export class Coverage {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly patientId = input('');
  readonly policyQuery = signal('');
  readonly providerQuery = signal('');
  readonly policies = computed(() => {
    const id = this.patientId();
    const term = searchText(this.policyQuery());
    return this.store
      .data()
      .policies.filter((p) =>
        id
          ? id === p.patientId
          : !term ||
            searchText(
              [
                p.member,
                this.providerMap().get(p.providerId),
                this.store.patientName(p.patientId),
              ].join(' '),
            ).includes(term),
      );
  });
  readonly providers = computed(() => {
    const term = searchText(this.providerQuery());
    return this.store
      .data()
      .providers.filter(
        (p) => !term || searchText([p.name, p.email, p.phone].join(' ')).includes(term),
      );
  });
  readonly view = input.required<'Policies' | 'Providers'>();
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly editing = signal(false);
  readonly selected = signal('');
  readonly error = signal('');
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly providerForm = this.fb.group({
    name: ['', Validators.required],
    email: ['', Validators.email],
    phone: [''],
  });
  readonly policyForm = this.fb.group({
    patientId: ['', Validators.required],
    providerId: ['', Validators.required],
    member: ['', Validators.required],
    start: ['', Validators.required],
    end: ['', Validators.required],
    percent: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    limit: [0, [Validators.required, Validators.min(0)]],
  });
  readonly providerMap = computed(
    () => new Map(this.store.data().providers.map((p) => [p.id, p.name])),
  );
  openProvider(provider?: Provider): void {
    this.selected.set(provider?.id ?? '');
    this.error.set('');
    this.providerForm.reset();
    if (provider) this.providerForm.patchValue(provider);
    this.editing.set(true);
  }
  openPolicy(policy?: Policy): void {
    this.selected.set(policy?.id ?? '');
    this.error.set('');
    this.policyForm.reset({
      patientId: this.patientId(),
      start: this.store.today(),
      providerId: this.store.data().providers[0]?.id ?? '',
      percent: 0,
      limit: 0,
    });
    if (policy) this.policyForm.patchValue({ ...policy, limit: policy.limit / 1000 });
    this.editing.set(true);
  }
  async saveProvider(): Promise<void> {
    const value = this.providerForm.getRawValue();
    if (this.providerForm.invalid || !value.name.trim()) {
      this.error.set('Enter a provider name and a valid email when supplied.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.mutate(
        (s) => {
          const id = this.selected() || nextId('INS-', s.providers);
          if (
            s.providers.some(
              (p) => p.id !== id && p.name.toLowerCase() === value.name.trim().toLowerCase(),
            )
          )
            throw new Error('A provider with this name already exists.');
          return {
            ...s,
            providers: [
              { ...value, id, name: value.name.trim() },
              ...s.providers.filter((p) => p.id !== id),
            ],
          };
        },
        (api, next, before) =>
          api.insurance.saveProvider(
            next.providers[0],
            before.providers.some((p) => p.id === next.providers[0].id),
          ),
      );
      this.editing.set(false);
      this.feedback.show('Insurance provider saved.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
  async savePolicy(): Promise<void> {
    const value = this.policyForm.getRawValue();
    if (this.policyForm.invalid || !value.member.trim() || value.end < value.start) {
      this.error.set('Complete the policy details and check the coverage dates and amounts.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.mutate(
        (s) => {
          const id = this.selected() || nextId('POL-', s.policies);
          if (
            !s.patients.some((p) => p.id === value.patientId) ||
            !s.providers.some((p) => p.id === value.providerId)
          )
            throw new Error(
              'Complete the policy details and check the coverage dates and amounts.',
            );
          const prior = s.policies.find((p) => p.id === id);
          if (
            prior &&
            (prior.patientId !== value.patientId ||
              prior.providerId !== value.providerId ||
              prior.member !== value.member.trim() ||
              prior.start !== value.start ||
              prior.end !== value.end) &&
            s.invoices.some(
              (i) =>
                (i.policyId === id ||
                  i.coverage?.some((r) => r.policyId === id) ||
                  s.claims.some((c) => c.invoiceId === i.id && c.policyId === id)) &&
                (value.patientId !== i.patientId ||
                  prior.member !== value.member.trim() ||
                  prior.providerId !== value.providerId ||
                  value.start > i.date ||
                  value.end < i.date),
            )
          )
            throw new Error('Keep the identity and dates of a policy used on an invoice.');
          if (
            s.policies.some(
              (p) =>
                p.id !== id &&
                p.patientId === value.patientId &&
                p.providerId === value.providerId &&
                p.member.toLowerCase() === value.member.trim().toLowerCase() &&
                p.start <= value.end &&
                value.start <= p.end,
            )
          )
            throw new Error('An overlapping policy already exists for this member.');
          return {
            ...s,
            policies: [
              { ...value, id, member: value.member.trim(), limit: toFils(value.limit) },
              ...s.policies.filter((p) => p.id !== id),
            ],
          };
        },
        (api, next, before) =>
          api.insurance.savePolicy(
            next.policies[0],
            before.policies.some((p) => p.id === next.policies[0].id),
          ),
      );
      this.editing.set(false);
      this.feedback.show('Patient policy saved.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
