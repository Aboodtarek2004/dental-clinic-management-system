import {
  PlanStatus,
  type ClinicData,
  type Invoice,
  type InvoiceCommission,
  type Patient,
} from './models';
import { inject, Injectable } from '@angular/core';
import type { ClinicResources } from './api/clinic-resources';
import { verifyPolicy } from './policies';
import { type Allocation, linkLegacyPayments, validateSplit } from './insurance-shares';
import { ClinicStore } from './clinic-store';
import { balances, validateInvoiceDraft } from './finance';
import {
  applyInvoiceCommission,
  invoiceCommissionPreview,
  invoiceLines,
} from './invoice-commission';
import { LabOrder, visibleLabOrders } from './laboratory';

export type RecordKind = 'patients' | 'invoices' | 'labOrders';
export type ClinicRecord = Patient | Invoice | LabOrder;
const stale = 'This record changed. Reopen it before editing.';
function lockedReason(s: ClinicData) {
  return s.doctorCommissions === false
    ? 'This invoice has linked financial records.'
    : 'This invoice has posted doctor earnings.';
}

export function hasPostedEarnings(s: ClinicData, invoice: Invoice): boolean {
  const plan = s.plans.find((p) => p.id === invoice.planId);
  const sourceIds = new Set(invoiceLines(invoice, plan).map((line) => line.source?.id));
  return s.earnings.some((e) => e.invoiceId === invoice.id || sourceIds.has(e.procedureId));
}
function validateCoverage(s: ClinicData, invoice: Invoice, share: number) {
  const { total, patientPaid, insurerPaid } = balances(invoice);
  const requested = s.claims
    .filter((c) => c.invoiceId === invoice.id)
    .reduce((n, c) => n + c.requested, 0);
  if (
    !Number.isSafeInteger(share) ||
    share < Math.max(insurerPaid, requested) ||
    share > total - patientPaid
  )
    throw new Error(
      'The insurer share must cover the claim and insurer receipts and leave room for patient payments.',
    );
}

@Injectable({ providedIn: 'root' })
export class RecordCorrections {
  private readonly store = inject(ClinicStore);

  allowed(kind: RecordKind): boolean {
    if (kind === 'patients') return this.store.intake();
    if (kind === 'invoices') return this.store.finance();
    return this.store.clinical();
  }
  removalBlock(kind: RecordKind, row: ClinicRecord, s = this.store.data()): string {
    if (kind === 'invoices') {
      const invoice = row as Invoice;
      if (invoice.payments.length) return 'This invoice has recorded payments.';
      if (s.claims.some((c) => c.invoiceId === invoice.id))
        return 'This invoice has an insurance claim.';
      return hasPostedEarnings(s, invoice) ? lockedReason(s) : '';
    }
    if (kind === 'patients') {
      const linked = [
        s.appointments,
        s.plans,
        s.invoices,
        s.labOrders,
        s.notes,
        s.medicalHistory,
        s.findings,
        s.waiting,
        s.policies,
      ];
      return linked.some((rows) => rows.some((r) => r.patientId === row.id))
        ? 'This patient has linked records. Edit the patient details instead.'
        : '';
    }
    const order = row as LabOrder;
    if (order.cost > 0 && !this.store.finance())
      return 'Finance access is required to remove an order with a laboratory cost.';
    return order.status !== 'Draft' || order.payments.length
      ? 'Only unpaid draft orders can be deleted. Use the order status to cancel an active order.'
      : '';
  }
  private apiFor(kind: RecordKind, api: ClinicResources) {
    switch (kind) {
      case 'patients':
        return api.patients;
      case 'invoices':
        return api.invoices;
      case 'labOrders':
        return api.laboratories;
    }
  }
  private requireAccess(kind: RecordKind) {
    if (!this.allowed(kind)) throw new Error('This action is unavailable in your workspace.');
  }
  removed(kind: RecordKind, s = this.store.data()): readonly ClinicRecord[] {
    if (!this.allowed(kind)) return [];
    if (kind === 'labOrders')
      return visibleLabOrders(
        s.removed?.labOrders ?? [],
        s.plans,
        this.store.role(),
        this.store.profile().id,
      ).filter((o) => !o.cost || this.store.finance());
    return s.removed?.[kind] ?? [];
  }
  async restore(kind: RecordKind, id: string) {
    await this.store.mutate(
      (s) => {
        this.requireAccess(kind);
        const row = this.removed(kind, s).find((r) => r.id === id);
        if (!row || s[kind].some((r) => r.id === id)) throw new Error(stale);
        if ('patientId' in row && !s.patients.some((p) => p.id === row.patientId))
          throw new Error('Restore the patient first.');
        if (
          'planId' in row &&
          row.planId &&
          !s.plans.some(
            (p) =>
              p.id === row.planId &&
              p.patientId === row.patientId &&
              p.status !== PlanStatus.Cancelled,
          )
        )
          throw new Error('The original treatment plan is unavailable.');
        if (kind === 'invoices') {
          const invoice = row as Invoice;
          if (invoice.planId && s.invoices.some((i) => i.planId === invoice.planId))
            throw new Error('This treatment plan already has an invoice.');
          if (
            invoice.doctorCommission &&
            invoiceCommissionPreview(s, invoice, invoice.doctorCommission).rows.some(
              (r) => r.needsPosting,
            )
          )
            throw new Error(
              s.doctorCommissions === false
                ? stale
                : 'The treatment changed. Create an invoice to review the current earnings.',
            );
        }
        return {
          ...s,
          [kind]: [row, ...s[kind]],
          removed: { ...s.removed, [kind]: s.removed![kind]!.filter((r) => r.id !== id) },
        };
      },
      (api) => this.apiFor(kind, api).restore(id),
    );
  }
  private currentInvoice(s: ClinicData, original: Invoice) {
    this.requireAccess('invoices');
    const current = s.invoices.find((i) => i.id === original.id);
    if (!current || JSON.stringify(current) !== JSON.stringify(original)) throw new Error(stale);
    return current;
  }
  async insurance(original: Invoice, value: number | Allocation, policyId = original.policyId) {
    const shares: Allocation =
      typeof value === 'number'
        ? {
            insurerShare: value,
            policyId: value > 0 ? policyId || undefined : undefined,
            coverage: undefined,
          }
        : { insurerShare: value.insurerShare, policyId: value.policyId, coverage: value.coverage };
    await this.store.mutate(
      (s) => {
        const invoice = this.currentInvoice(s, original);
        const updated = { ...invoice, ...shares, payments: linkLegacyPayments(invoice, s.claims) };
        validateSplit(updated, balances(updated).total);
        validateCoverage(s, updated, updated.insurerShare);
        verifyPolicy(s, updated, invoice);
        return { ...s, invoices: s.invoices.map((i) => (i.id === invoice.id ? updated : i)) };
      },
      (api) => api.invoices.coverage(original.id, shares),
    );
  }
  async editInvoice(
    original: Invoice,
    draft: Invoice,
    terms?: InvoiceCommission,
    expected?: string,
  ) {
    await this.store.mutate(
      (s) => {
        const current = this.currentInvoice(s, original);
        if (hasPostedEarnings(s, current)) throw new Error(lockedReason(s));
        if (
          (current.payments.length || s.claims.some((c) => c.invoiceId === current.id)) &&
          (current.patientId !== draft.patientId || current.planId !== draft.planId)
        )
          throw new Error('The patient and plan must match the recorded payments or claim.');
        validateInvoiceDraft(s, draft, current);
        const updated = {
          ...current,
          patientId: draft.patientId,
          planId: draft.planId,
          items: draft.items,
          discount: draft.discount,
          insurerShare: draft.insurerShare,
          policyId: draft.policyId,
          coverage: draft.coverage,
          payments: linkLegacyPayments(current, s.claims),
        };
        validateCoverage(s, updated, updated.insurerShare);
        if (s.doctorCommissions === false) {
          if (terms) throw new Error(stale);
          // Never transfer an unposted agreement to a different patient or set of services.
          if (
            current.patientId !== draft.patientId ||
            current.planId !== draft.planId ||
            current.discount !== draft.discount ||
            JSON.stringify(current.items) !== JSON.stringify(draft.items)
          )
            delete updated.doctorCommission;
          return {
            ...s,
            invoices: s.invoices.map((row) => (row.id === current.id ? updated : row)),
          };
        }
        if (!terms || expected === undefined) throw new Error(stale);
        return applyInvoiceCommission(
          s,
          { ...updated, doctorCommission: draft.doctorCommission },
          terms,
          this.store.today(),
          'Invoice corrected',
          expected,
        );
      },
      (api, next) =>
        api.invoices.save(
          next.invoices.find((i) => i.id === original.id)!,
          true,
        ),
    );
  }
  async remove(kind: RecordKind, original: ClinicRecord) {
    await this.store.mutate(
      (s) => {
        this.requireAccess(kind);
        const id = original.id;
        const current = s[kind].find((row) => row.id === id);
        if (!current || JSON.stringify(current) !== JSON.stringify(original))
          throw new Error(stale);
        const block = this.removalBlock(kind, current, s);
        if (block) throw new Error(block);
        if (kind === 'labOrders') {
          const order = current as LabOrder;
          if (
            this.store.role() === 'Dentist' &&
            !s.plans.some((p) => p.id === order.planId && p.dentistId === this.store.profile().id)
          )
            throw new Error('This action is unavailable in your workspace.');
        }
        return {
          ...s,
          [kind]: s[kind].filter((row) => row.id !== id),
          removed: { ...s.removed, [kind]: [...(s.removed?.[kind] ?? []), current] },
        };
      },
      (api) => this.apiFor(kind, api).remove(original.id),
    );
  }
}
