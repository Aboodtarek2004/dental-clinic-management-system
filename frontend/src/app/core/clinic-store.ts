import {
  Appointment,
  Claim,
  ClinicData,
  Invoice,
  Patient,
  type HistoryDraft,
  type MedicalHistoryEntry,
  Payment,
  Plan,
  type BookingStatus,
  type InvoiceCommission,
} from './models';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { dateKey, newId } from './date';
import { HttpErrorResponse } from '@angular/common/http';
import { sampleMode, profileKey } from './demo-mode';
import { DemoWorkspace } from './demo-workspace';
import { API_BASE, apiError, reloadWorkspace, type Write } from './api/api-client';
import {
  ClinicResources,
  emptyClinic,
  type Workspace,
  type RemoteAction,
} from './api/clinic-resources';
import { applyInvoiceCommission } from './invoice-commission';
import { patientHistory } from './medical-history';
import { changeVisitClock, isRunning, undoVisitStart } from './visit-timing';
import { saveSessionOutcome, type SessionOutcome } from './session-outcome';
import { saveAppointment, saveRoom } from './records/appointments';
import { issueInvoice, recordPayment } from './records/billing';
import { saveClaim } from './records/claims';
import { unavailable, validateChanges } from './records/guards';
import { savePatient, saveMedicalHistory, saveAllergies } from './records/patients';
import { savePlan, recordSession } from './records/plans';
import { LanguageService } from './i18n/language';
import { visibleLabOrders } from './laboratory';

@Injectable({ providedIn: 'root' })
export class ClinicStore {
  private readonly i18n = inject(LanguageService);
  readonly storageNotice = signal('');
  readonly apiMode = inject(API_BASE) !== null;
  private readonly api = this.apiMode ? inject(ClinicResources) : null;
  private readonly state = signal<ClinicData>(emptyClinic());
  readonly sampleMode = !this.apiMode && sampleMode;
  private readonly loadDemo = (data: ClinicData) => this.state.set(data);
  private demo =
    this.apiMode || this.sampleMode ? null : new DemoWorkspace(this.storageNotice, this.loadDemo);
  private workspace?: Workspace;
  private readonly serverRevision = signal('');
  readonly revision = this.serverRevision.asReadonly();
  private writes = Promise.resolve();
  readonly data = this.state.asReadonly();
  readonly commissions = computed(() => this.data().doctorCommissions !== false);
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
  readonly now = signal(Date.now());
  readonly rooms = computed(() => this.data().rooms.filter((room) => room.active));
  readonly running = computed(() => this.visits().filter(isRunning));
  roomName(id: string): string {
    const room = this.data().rooms.find((r) => r.id === id);
    return room ? this.i18n.label(room.name) : '—';
  }
  private readonly profileId = signal(this.apiMode ? '' : this.initialProfile());
  readonly profile = computed(
    () =>
      this.staffRows().find((person) => person.id === this.profileId() && person.active) ??
      this.staffRows().find((person) => person.active && person.role === 'Clinic administrator')!,
  );
  readonly role = computed(() => this.profile().role);
  readonly canViewPlans = computed(() => this.clinical() || this.role() === 'Receptionist');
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
    for (const entry of this.data().waiting)
      if (entry.dentistId === this.profile().id) assigned.add(entry.patientId);
    return this.data().patients.filter((p) => assigned.has(p.id));
  });
  constructor() {
    const timer = window.setInterval(() => {
      this.now.set(Date.now());
      this.today.set(dateKey());
    }, 30_000);
    inject(DestroyRef).onDestroy(() => {
      window.clearInterval(timer);
      this.demo?.destroy();
    });
  }

  async initialize(): Promise<void> {
    if (this.sampleMode && !this.demo) {
      const { sampleClinic } = await import('./sample-clinic');
      this.demo = new DemoWorkspace(this.storageNotice, this.loadDemo, sampleClinic);
    }
    if (!this.api) return;
    this.workspace = await this.api.load();
    this.profileId.set(this.workspace.profileId);
    this.serverRevision.set(this.workspace.revision);
    this.state.set(this.workspace.data);
  }
  private initialProfile(): string {
    try {
      return sessionStorage.getItem(profileKey) ?? 'salma';
    } catch {
      return 'salma';
    }
  }
  switchProfile(id: string): void {
    if (this.apiMode || !this.data().staff.some((p) => p.id === id && p.active)) return;
    this.profileId.set(id);
    try {
      sessionStorage.setItem(profileKey, id);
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
  setDoctorCommissions(enabled: boolean): Promise<void> {
    return this.mutate(
      (s) => {
        if (this.role() !== 'Clinic administrator' || typeof enabled !== 'boolean')
          throw new Error(unavailable);
        return (s.doctorCommissions !== false) === enabled
          ? s
          : { ...s, doctorCommissions: enabled };
      },
      (api) => api.session.setDoctorCommissions(enabled),
    );
  }
  canOpenPatient(id: string): boolean {
    return this.role() !== 'Accountant' && this.patients().some((p) => p.id === id);
  }

  async mutate(update: (current: ClinicData) => ClinicData, action?: RemoteAction): Promise<void> {
    const checked = (current: ClinicData) => {
      const next = update(current);
      validateChanges(current, next);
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

  // Compute the ID from the latest data inside mutate, then send the exact record that was saved.
  private async saveRecord<T extends { id: string }>(
    prepare: (current: ClinicData) => { data: ClinicData; record: T },
    request: (api: ClinicResources, record: T, before: ClinicData, next: ClinicData) => Write,
  ): Promise<string> {
    let saved: T;
    await this.mutate(
      (current) => {
        const { data, record } = prepare(current);
        saved = record;
        return data;
      },
      (api, next, before) => request(api, saved, before, next),
    );
    return saved!.id;
  }

  savePatient(patient: Omit<Patient, 'name'>, history: HistoryDraft[] = []): Promise<string> {
    return this.saveRecord(
      (data) => savePatient(data, patient, history, this.clinical()),
      (api, saved, _, next) =>
        patient.id
          ? api.patients.update(saved)
          : api.patients.create(
              saved,
              next.medicalHistory.filter((row) => row.patientId === saved.id),
            ),
    );
  }

  medicalHistoryFor(patientId: string): MedicalHistoryEntry[] {
    if (!this.clinical() || !this.canOpenPatient(patientId)) return [];
    return patientHistory(this.data().medicalHistory, patientId);
  }

  private checkPatientAccess(id: string) {
    if (!this.clinical() || !this.canOpenPatient(id)) throw new Error(unavailable);
  }

  saveMedicalHistory(
    patientId: string,
    draft: HistoryDraft,
    previous?: MedicalHistoryEntry,
  ): Promise<void> {
    return this.mutate(
      (data) => {
        this.checkPatientAccess(patientId);
        return saveMedicalHistory(data, patientId, draft, previous);
      },
      (api, next) => api.patients.saveMedicalHistory(next.medicalHistory[0], !!previous),
    );
  }

  saveAllergies(
    id: string,
    rows: Patient['allergies'],
    expected: Patient['allergies'],
  ): Promise<void> {
    return this.mutate(
      (data) => {
        this.checkPatientAccess(id);
        return saveAllergies(data, id, rows, expected);
      },
      (api, next) => api.patients.update(next.patients.find((p) => p.id === id)!),
    );
  }

  saveRoom(name: string, id = '', active = true): Promise<void> {
    return this.mutate((data) => {
      if (this.role() !== 'Clinic administrator') throw new Error(unavailable);
      return saveRoom(data, name, id, active, this.today());
    });
  }

  visitClock(
    id: string,
    action: 'start' | 'end',
    note = '',
    expectedEntry?: string,
  ): Promise<void> {
    return this.mutate((s) =>
      changeVisitClock(
        s,
        id,
        action,
        this.profile().id,
        new Date(),
        this.clinical() ? note : '',
        expectedEntry,
      ),
    );
  }

  undoVisitStart(visit: Appointment, legacyStatus?: BookingStatus): Promise<void> {
    const staffId = this.profile().id;
    return this.mutate((data) => undoVisitStart(data, visit, staffId, legacyStatus));
  }

  finishSession(outcome: SessionOutcome): Promise<void> {
    const staffId = this.profile().id;
    return this.mutate((data) => saveSessionOutcome(data, staffId, outcome, new Date()));
  }

  saveAppointment(visit: Appointment, waitingId?: string): Promise<void> {
    return this.mutate(
      (data) =>
        saveAppointment(data, visit, {
          profile: this.profile(),
          today: this.today(),
          waitingId,
          outsideHours: (start, end) =>
            this.i18n.t('Choose a time within the dentist’s working hours ({hours}).', {
              hours: this.i18n.time(start) + '–' + this.i18n.time(end),
            }),
        }),
      (api, _, before) =>
        api.appointments.save(
          visit,
          before.appointments.some((a) => a.id === visit.id),
          waitingId,
        ),
    );
  }

  savePlan(plan: Plan): Promise<string> {
    if (!this.clinical()) return Promise.reject(new Error(unavailable));
    return this.saveRecord(
      (data) => savePlan(data, plan),
      (api, saved, before) =>
        api.plans.save(
          saved,
          before.plans.some((p) => p.id === saved.id),
        ),
    );
  }

  recordSession(planId: string, procedureIds: string[], day: string, note: string): Promise<void> {
    if (!this.clinical()) return Promise.reject(new Error(unavailable));
    return this.mutate(
      (data) => recordSession(data, planId, procedureIds, day, note, this.profile(), this.today()),
      (api, next) =>
        api.plans.addSession(planId, next.plans.find((p) => p.id === planId)!.sessions[0]),
    );
  }

  issueInvoice(draft: Invoice, expected?: string): Promise<string> {
    return this.saveRecord(
      (data) => issueInvoice(data, draft, this.today(), expected),
      (api, saved) => api.invoices.save(saved, false),
    );
  }

  updateInvoiceCommission(
    invoiceId: string,
    terms: InvoiceCommission,
    reason: string,
    expected: string,
  ): Promise<void> {
    return this.mutate(
      (s) => {
        const invoice = s.invoices.find((i) => i.id === invoiceId);
        if (!invoice) throw new Error('Invoice could not be found.');
        return applyInvoiceCommission(s, invoice, terms, this.today(), reason, expected);
      },
      (api) => api.invoices.commission(invoiceId, terms, reason),
    );
  }

  recordPayment(
    invoiceId: string,
    payment: Omit<Payment, 'id' | 'requestId'>,
    requestId = newId(),
  ): Promise<void> {
    return this.mutate(
      (data) => recordPayment(data, invoiceId, payment, requestId),
      (api) => api.invoices.payment(invoiceId, { ...payment, requestId }),
    );
  }

  saveClaim(draft: Claim): Promise<void> {
    return this.mutate(
      (data) => saveClaim(data, draft),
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
