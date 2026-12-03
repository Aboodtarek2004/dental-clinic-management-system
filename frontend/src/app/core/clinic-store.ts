import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Appointment, Claim, ClinicData, Invoice, Patient, Payment, Plan } from './models';
import { dateKey, nextId, newId } from './date';
import { HttpErrorResponse } from '@angular/common/http';
import { DemoWorkspace } from './demo-workspace';
import { API_BASE, apiError, reloadWorkspace } from './api/api-client';
import {
  ClinicResources,
  emptyClinic,
  type Workspace,
  type RemoteAction,
} from './api/clinic-resources';
import { balances, paymentLimit, validateInvoiceDraft } from './finance';
import { scheduleError } from './scheduling';
import { LanguageService } from './i18n/language';
import { visibleLabOrders } from './laboratory';
import { procedureRef } from './accounts';
import type { InvoiceCommission } from './models';

@Injectable({ providedIn: 'root' })
export class ClinicStore {
  private readonly i18n = inject(LanguageService);
  readonly storageNotice = signal('');
  readonly apiMode = inject(API_BASE) !== null;
  private readonly api = this.apiMode ? inject(ClinicResources) : null;
  private readonly state = signal<ClinicData>(emptyClinic());
  private readonly demo = this.apiMode
    ? null
    : new DemoWorkspace(this.storageNotice, (data) => this.state.set(data));
  private workspace?: Workspace;
  private readonly serverRevision = signal('');
  readonly revision = this.serverRevision.asReadonly();
  private writes = Promise.resolve();
  readonly data = this.state.asReadonly();
  readonly invoices = computed(() => this.data().invoices);
  private readonly appointmentRows = computed(() => this.data().appointments);
  private readonly staffRows = computed(() => this.data().staff);
  readonly lowStock = computed(() =>
    this.data().inventory.filter((item) => item.onHand <= item.minimum),
  );
  readonly pendingClaims = computed(() =>
    this.data().claims.filter(
      (claim) => claim.status === 'Submitted' || claim.status === 'Under Review',
    ),
  );
  readonly today = signal(dateKey());
  private readonly profileId = signal(this.apiMode ? '' : this.initialProfile());
  readonly profile = computed(
    () =>
      this.staffRows().find((person) => person.id === this.profileId() && person.active) ??
      this.staffRows().find((person) => person.active && person.role === 'Clinic administrator')!,
  );
  readonly role = computed(() => this.profile().role);
  readonly clinical = computed(
    () => this.role() === 'Dentist' || this.role() === 'Clinic administrator',
  );
  readonly finance = computed(
    () => this.role() === 'Accountant' || this.role() === 'Clinic administrator',
  );
  readonly intake = computed(
    () => this.role() === 'Receptionist' || this.role() === 'Clinic administrator',
  );
  readonly dentists = computed(() =>
    this.staffRows().filter((staff) => staff.role === 'Dentist' && staff.active),
  );
  private readonly patientRows = computed(() => this.data().patients);
  private readonly patientMap = computed(() => new Map(this.patientRows().map((p) => [p.id, p])));
  private readonly staffMap = computed(() => new Map(this.staffRows().map((p) => [p.id, p])));
  readonly visits = computed(() =>
    this.role() === 'Dentist'
      ? this.appointmentRows().filter((a) => a.dentistId === this.profile().id)
      : this.appointmentRows(),
  );
  readonly plans = computed(() =>
    this.role() === 'Dentist'
      ? this.data().plans.filter((p) => p.dentistId === this.profile().id)
      : this.data().plans,
  );
  readonly labOrders = computed(() =>
    visibleLabOrders(this.data().labOrders, this.data().plans, this.role(), this.profile().id),
  );
  readonly laboratoryMap = computed(
    () => new Map(this.data().laboratories.map((lab) => [lab.id, lab])),
  );
  readonly patients = computed(() => {
    if (this.role() !== 'Dentist') return this.data().patients;
    const assigned = new Set([...this.visits(), ...this.plans()].map((record) => record.patientId));
    return this.data().patients.filter(
      (p) => p.dentistId === this.profile().id || assigned.has(p.id),
    );
  });
  constructor() {
    const refreshDate = () => this.today.set(dateKey());
    const timer = window.setInterval(refreshDate, 60_000);
    inject(DestroyRef).onDestroy(() => {
      window.clearInterval(timer);
      this.demo?.destroy();
    });
  }

  async initialize(): Promise<void> {
    if (!this.api) return;
    this.workspace = await this.api.load();
    this.profileId.set(this.workspace.profileId);
    this.serverRevision.set(this.workspace.revision);
    this.state.set(this.workspace.data);
  }
  private initialProfile(): string {
    try {
      return sessionStorage.getItem('dental-profile') ?? 'salma';
    } catch {
      return 'salma';
    }
  }
  switchProfile(id: string): void {
    if (this.apiMode || !this.data().staff.some((p) => p.id === id && p.active)) return;
    this.profileId.set(id);
    try {
      sessionStorage.setItem('dental-profile', id);
    } catch {
      /* The profile remains available in memory. */
    }
  }
  patient(id: string): Patient | undefined {
    return this.patientMap().get(id);
  }
  patientName(id: string): string {
    return this.patient(id)?.name ?? id;
  }
  staffName(id: string): string {
    return this.staffMap().get(id)?.name ?? id;
  }
  canOpenPatient(id: string): boolean {
    return this.role() !== 'Accountant' && this.patients().some((p) => p.id === id);
  }

  async mutate(update: (current: ClinicData) => ClinicData, action?: RemoteAction): Promise<void> {
    const checked = (current: ClinicData) => {
      const next = update(current);
      if (next.removed?.patients?.length) {
        const deleted = new Set(next.removed.patients.map((p) => p.id));
        const linked = [
          'appointments',
          'plans',
          'invoices',
          'labOrders',
          'notes',
          'findings',
          'waiting',
          'policies',
        ] as const;
        if (
          linked.some(
            (key) => next[key] !== current[key] && next[key].some((r) => deleted.has(r.patientId)),
          )
        )
          throw new Error('Restore the patient first.');
      }
      return next;
    };
    if (this.demo) return this.demo.mutate(checked);
    if (!action) throw new Error('Missing API operation.');
    // Each local command uses the revision acknowledged for the preceding command.
    const pending = this.writes.then(() => this.saveRemote(checked, action));
    this.writes = pending.catch(() => {});
    return pending;
  }

  private async saveRemote(
    update: (current: ClinicData) => ClinicData,
    action: RemoteAction,
  ): Promise<void> {
    if (!this.api || !this.workspace || this.storageNotice()) throw new Error(reloadWorkspace);
    const next = update(this.workspace.data);
    try {
      this.workspace = await this.api.save(this.workspace, next, action);
      this.serverRevision.set(this.workspace.revision);
      this.state.set(this.workspace.data);
    } catch (error) {
      // A lost response may follow a successful commit. Require a fresh read before another write.
      if (!(error instanceof HttpErrorResponse) || ![400, 403, 422].includes(error.status)) {
        this.storageNotice.set(reloadWorkspace);
      }
      throw apiError(error);
    }
  }
  async savePatient(patient: Patient): Promise<string> {
    let id = patient.id;
    await this.mutate(
      (s) => {
        if (id && !s.patients.some((p) => p.id === id))
          throw new Error('This record changed. Reopen it before editing.');
        id ||= nextId('P-', [...s.patients, ...(s.removed?.patients ?? [])], 1042);
        const saved = { ...patient, id };
        return {
          ...s,
          patients: patient.id
            ? s.patients.map((p) => (p.id === id ? saved : p))
            : [saved, ...s.patients],
        };
      },
      (api, next) =>
        patient.id
          ? api.patients.update(next.patients.find((p) => p.id === id)!)
          : api.patients.create(next.patients[0]),
    );
    return id;
  }
  async saveAppointment(visit: Appointment, waitingId?: string): Promise<void> {
    await this.mutate(
      (s) => {
        if (!s.patients.some((p) => p.id === visit.patientId))
          throw new Error('Choose a registered patient.');
        const error = scheduleError(
          visit,
          s.appointments,
          s.staff.find((p) => p.id === visit.dentistId),
          (start, end) =>
            this.i18n.t('Choose a time within the dentist’s working hours ({hours}).', {
              hours: this.i18n.time(start) + '–' + this.i18n.time(end),
            }),
        );
        if (error) throw new Error(error);
        if (waitingId && !s.waiting.some((w) => w.id === waitingId))
          throw new Error('This waiting-list entry has already been booked.');
        return {
          ...s,
          appointments: [...s.appointments.filter((a) => a.id !== visit.id), visit],
          waiting: waitingId ? s.waiting.filter((w) => w.id !== waitingId) : s.waiting,
        };
      },
      (api, _, before) =>
        api.appointments.save(
          visit,
          before.appointments.some((a) => a.id === visit.id),
          waitingId,
        ),
    );
  }
  async savePlan(plan: Plan): Promise<string> {
    let id = plan.id;
    await this.mutate(
      (s) => {
        id ||= nextId('PL-', s.plans, 100);
        const previous = s.plans.find((p) => p.id === id);
        const identify = (rows: Plan['procedures']) =>
          rows.map((row, index) => ({ ...row, id: row.id ?? procedureRef(id, index) }));
        const procedures = identify(plan.procedures);
        const previousRows = identify(previous?.procedures ?? []);
        const introducingCompletion = procedures.some(
          (row) =>
            row.status === 'Completed' &&
            !previousRows.some(
              (old) =>
                old.id === row.id &&
                (old.status === 'Completed' || previous?.status === 'Completed'),
            ),
        );
        const protectedPlan =
          previous && (previous.status === 'Completed' || s.earnings.some((e) => e.planId === id));
        if (
          introducingCompletion ||
          (plan.status === 'Completed' && previous?.status !== 'Completed') ||
          (protectedPlan &&
            (plan.status !== previous.status ||
              plan.dentistId !== previous.dentistId ||
              plan.patientId !== previous.patientId ||
              JSON.stringify(procedures) !== JSON.stringify(previousRows)))
        ) {
          throw new Error('Review the treatment earnings before changing this plan.');
        }
        return {
          ...s,
          plans: [{ ...plan, procedures, id }, ...s.plans.filter((p) => p.id !== id)],
        };
      },
      (api, next, before) =>
        api.plans.save(
          next.plans[0],
          before.plans.some((p) => p.id === id),
        ),
    );
    return id;
  }
  async issueInvoice(draft: Invoice, expected?: string): Promise<string> {
    const { applyInvoiceCommission } = await import('./invoice-commission');
    let id = '';
    await this.mutate(
      (s) => {
        const existing = draft.requestId && s.invoices.find((i) => i.requestId === draft.requestId);
        if (draft.requestId && s.removed?.invoices?.some((i) => i.requestId === draft.requestId))
          throw new Error('This record changed. Reopen it before editing.');
        if (existing) {
          id = existing.id;
          return s;
        }
        validateInvoiceDraft(s, draft);
        id = nextId('INV-', [...s.invoices, ...(s.removed?.invoices ?? [])], 248);
        const { doctorCommission, ...invoice } = draft;
        if (!doctorCommission)
          throw new Error('Choose the treating doctor and enter an invoice rate from 0 to 100%.');
        return applyInvoiceCommission(
          s,
          { ...invoice, id },
          doctorCommission,
          this.today(),
          '',
          expected,
        );
      },
      (api, next) =>
        api.invoices.save(
          next.invoices.find((i) => i.id === id)!,
          false,
        ),
    );
    return id;
  }
  async updateInvoiceCommission(
    invoiceId: string,
    terms: InvoiceCommission,
    reason: string,
    expected: string,
  ): Promise<void> {
    const { applyInvoiceCommission } = await import('./invoice-commission');
    await this.mutate(
      (s) => {
        const invoice = s.invoices.find((i) => i.id === invoiceId);
        if (!invoice) throw new Error('Invoice could not be found.');
        return applyInvoiceCommission(s, invoice, terms, this.today(), reason, expected);
      },
      (api) => api.invoices.commission(invoiceId, terms, reason),
    );
  }
  async recordPayment(
    invoiceId: string,
    payment: Omit<Payment, 'id' | 'requestId'>,
    requestId = newId(),
  ): Promise<void> {
    await this.mutate(
      (s) => {
        const invoice = s.invoices.find((item) => item.id === invoiceId);
        if (!invoice) throw new Error('Invoice could not be found.');
        if (invoice.payments.some((previous) => previous.requestId === requestId)) return s;
        const claim = s.claims.find((c) => c.invoiceId === invoiceId);
        if (
          !Number.isSafeInteger(payment.amount) ||
          payment.amount <= 0 ||
          payment.amount > paymentLimit(invoice, payment.payer, claim)
        )
          throw new Error('Enter an amount within the available balance for this payer.');
        const saved = {
          ...invoice,
          payments: [
            ...invoice.payments,
            {
              ...payment,
              requestId,
              id: nextId(
                'RC-',
                s.invoices.flatMap((record) => record.payments),
                650,
              ),
            },
          ],
        };
        const paid =
          payment.payer === 'Insurer' && claim && balances(saved).insurerPaid === claim.approved;
        return {
          ...s,
          invoices: s.invoices.map((i) => (i.id === invoice.id ? saved : i)),
          claims: paid
            ? s.claims.map((c) => (c.id === claim.id ? { ...c, status: 'Paid' } : c))
            : s.claims,
        };
      },
      (api) => api.invoices.payment(invoiceId, { ...payment, requestId }),
    );
  }
  async saveClaim(draft: Claim): Promise<void> {
    await this.mutate(
      (s) => {
        const invoice = s.invoices.find((i) => i.id === draft.invoiceId);
        if (!invoice) throw new Error('Select an invoice.');
        const existing = s.claims.find((claim) => claim.id === draft.id);
        if (existing && existing.invoiceId !== draft.invoiceId)
          throw new Error('An existing claim must stay linked to its original invoice.');
        if (s.claims.some((c) => c.invoiceId === draft.invoiceId && c.id !== draft.id))
          throw new Error('A claim already exists for this invoice.');
        const received = balances(invoice).insurerPaid;
        if (
          !Number.isSafeInteger(draft.requested) ||
          !Number.isSafeInteger(draft.approved) ||
          draft.requested <= 0 ||
          draft.requested > invoice.insurerShare ||
          draft.approved > draft.requested ||
          draft.approved < received
        )
          throw new Error(
            'Check the requested and approved amounts against the insurer share and actual receipts.',
          );
        const reviewed = ['Approved', 'Partially Approved', 'Paid'].includes(draft.status);
        if (
          (reviewed && draft.approved <= 0) ||
          (!reviewed && draft.approved !== 0) ||
          (draft.status === 'Approved' && draft.approved !== draft.requested) ||
          (draft.status === 'Partially Approved' && draft.approved >= draft.requested) ||
          (draft.status === 'Paid' && received !== draft.approved)
        )
          throw new Error(
            'The approval amount must match the claim status. Paid claims need a matching insurer receipt.',
          );
        const saved = { ...draft, id: draft.id || nextId('CL-', s.claims, 320) };
        return { ...s, claims: [saved, ...s.claims.filter((c) => c.id !== saved.id)] };
      },
      (api, next, before) =>
        api.insurance.saveClaim(
          next.claims[0],
          before.claims.some((c) => c.id === draft.id),
        ),
    );
  }
}
export const errorText = (reason: unknown): string =>
  reason instanceof Error ? reason.message : 'The change could not be saved.';
