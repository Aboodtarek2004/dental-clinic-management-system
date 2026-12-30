import {
  AppointmentStatus,
  PlanStatus,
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
import { appointmentStatuses, visitTypes, planStatuses } from './contracts';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { dateKey, nextId, newId } from './date';
import { HttpErrorResponse } from '@angular/common/http';
import { sampleMode, profileKey } from './demo-mode';
import { DemoWorkspace } from './demo-workspace';
import { API_BASE, apiError, reloadWorkspace } from './api/api-client';
import {
  ClinicResources,
  emptyClinic,
  type Workspace,
  type RemoteAction,
} from './api/clinic-resources';
import { paymentLimit, validateInvoiceDraft } from './finance';
import { applyInvoiceCommission } from './invoice-commission';
import { claimShare, invoiceShares, matchesShare, receivedFor } from './insurance-shares';
import { validateAllergies } from './allergies';
import { historyRecord, nextHistoryId, patientHistory } from './medical-history';
import { changeVisitClock, isRunning, undoVisitStart } from './visit-timing';
import { saveSessionOutcome, type SessionOutcome } from './session-outcome';
import { validSessionLinks, validEstimate } from './plan-sessions';
import { scheduleError } from './scheduling';
import { LanguageService } from './i18n/language';
import { visibleLabOrders } from './laboratory';
import { isFdiTooth } from './dentition';
import { procedureRef } from './accounts';
import { savePerson } from './person-name';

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
          throw new Error('This action is unavailable in your workspace.');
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
      if (
        next.plans !== current.plans &&
        next.appointments.some(
          (v) =>
            v.planId &&
            isRunning(v) &&
            !next.plans.some(
              (p) =>
                p.id === v.planId &&
                p.patientId === v.patientId &&
                p.dentistId === v.dentistId &&
                p.status !== PlanStatus.Completed &&
                p.status !== PlanStatus.Cancelled,
            ),
        )
      )
        throw new Error('End the active session before closing or reassigning this plan.');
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
          // A restored V5 workspace can already contain history for archived patients.
          (next.medicalHistory !== current.medicalHistory &&
            next.medicalHistory.some(
              (row) => deleted.has(row.patientId) && !current.medicalHistory.includes(row),
            )) ||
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
  async savePatient(patient: Omit<Patient, 'name'>, history: HistoryDraft[] = []): Promise<string> {
    let id = patient.id;
    await this.mutate(
      (s) => {
        if (id && !s.patients.some((p) => p.id === id))
          throw new Error('This record changed. Reopen it before editing.');
        id ||= nextId('P-', [...s.patients, ...(s.removed?.patients ?? [])], 1042);
        const prior = s.patients.find((p) => p.id === id);
        if (history.length && (prior || !this.clinical()))
          throw new Error('This action is unavailable in your workspace.');
        const saved = {
          ...savePerson(patient, prior?.name),
          id,
          allergies: prior?.allergies ?? (this.clinical() ? patient.allergies : []),
        };
        validateAllergies(saved.allergies);
        if (prior) {
          saved.medications = prior.medications;
          saved.history = prior.history;
        }
        const firstId = nextHistoryId(s.medicalHistory);
        const entries = history.map((draft, index) => historyRecord(id, draft, firstId + index));
        return {
          ...s,
          medicalHistory: entries.length ? [...entries, ...s.medicalHistory] : s.medicalHistory,
          patients: patient.id
            ? s.patients.map((p) => (p.id === id ? saved : p))
            : [saved, ...s.patients],
        };
      },
      (api, next) =>
        patient.id
          ? api.patients.update(next.patients.find((p) => p.id === id)!)
          : api.patients.create(
              next.patients[0],
              next.medicalHistory.filter((row) => row.patientId === id),
            ),
    );
    return id;
  }
  medicalHistoryFor(patientId: string): MedicalHistoryEntry[] {
    if (!this.clinical() || !this.canOpenPatient(patientId)) return [];
    return patientHistory(this.data().medicalHistory, patientId);
  }

  async saveMedicalHistory(
    patientId: string,
    draft: HistoryDraft,
    previous?: MedicalHistoryEntry,
  ): Promise<void> {
    await this.mutate(
      (data) => {
        if (
          !this.clinical() ||
          !this.canOpenPatient(patientId) ||
          !data.patients.some((p) => p.id === patientId)
        )
          throw new Error('This action is unavailable in your workspace.');
        const current =
          previous &&
          data.medicalHistory.find(
            (row) => row.historyId === previous.historyId && row.patientId === patientId,
          );
        if (previous && (!current || JSON.stringify(previous) !== JSON.stringify(current)))
          throw new Error('This record changed. Reopen it before editing.');
        const entry = historyRecord(
          patientId,
          draft,
          current?.historyId ?? nextHistoryId(data.medicalHistory),
          current,
        );
        return {
          ...data,
          medicalHistory: [entry, ...data.medicalHistory.filter((row) => row !== current)],
        };
      },
      (api, next) => api.patients.saveMedicalHistory(next.medicalHistory[0], !!previous),
    );
  }
  async saveAllergies(
    id: string,
    rows: Patient['allergies'],
    expected: Patient['allergies'],
  ): Promise<void> {
    await this.mutate(
      (s) => {
        const patient = s.patients.find((p) => p.id === id);
        if (!this.clinical() || !this.canOpenPatient(id))
          throw new Error('This action is unavailable in your workspace.');
        if (!patient || JSON.stringify(patient.allergies) !== JSON.stringify(expected))
          throw new Error('This record changed. Reopen it before editing.');
        validateAllergies(rows);
        return {
          ...s,
          patients: s.patients.map((p) => (p.id === id ? { ...p, allergies: rows } : p)),
        };
      },
      (api, next) => api.patients.update(next.patients.find((p) => p.id === id)!),
    );
  }

  async saveRoom(name: string, id = '', active = true): Promise<void> {
    const label = name.trim();
    await this.mutate((s) => {
      if (this.role() !== 'Clinic administrator')
        throw new Error('This action is unavailable in your workspace.');
      if (
        !label ||
        s.rooms.some((r) => r.id !== id && r.name.toLowerCase() === label.toLowerCase())
      )
        throw new Error('Enter a unique room name.');
      if (
        !active &&
        (!s.rooms.some((r) => r.active && r.id !== id) ||
          s.appointments.some(
            (v) =>
              v.roomId === id &&
              (isRunning(v) ||
                (v.date >= this.today() &&
                  [AppointmentStatus.Confirmed, AppointmentStatus.Pending].includes(v.status))),
          ))
      )
        throw new Error('Keep one room open and reschedule its visits before closing a room.');
      const rooms = id
        ? s.rooms.map((r) => (r.id === id ? { ...r, name: label, active } : r))
        : [...s.rooms, { id: newId(), name: label, active }];
      return { ...s, rooms };
    });
  }

  async visitClock(
    id: string,
    action: 'start' | 'end',
    note = '',
    expectedEntry?: string,
  ): Promise<void> {
    await this.mutate((s) =>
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

  async undoVisitStart(visit: Appointment, legacyStatus?: BookingStatus): Promise<void> {
    const staffId = this.profile().id;
    await this.mutate((data) => undoVisitStart(data, visit, staffId, legacyStatus));
  }

  async finishSession(outcome: SessionOutcome): Promise<void> {
    const staffId = this.profile().id;
    await this.mutate((data) => saveSessionOutcome(data, staffId, outcome, new Date()));
  }

  async saveAppointment(visit: Appointment, waitingId?: string): Promise<void> {
    await this.mutate(
      (s) => {
        if (!s.patients.some((p) => p.id === visit.patientId))
          throw new Error('Choose a registered patient.');
        if (!appointmentStatuses.includes(visit.status) || !visitTypes.includes(visit.type))
          throw new Error('Select a patient and complete the appointment details.');
        const old = s.appointments.find((a) => a.id === visit.id);
        if (
          old?.actualStart ||
          visit.activeEntry ||
          visit.actualStart ||
          visit.actualEnd ||
          visit.status === AppointmentStatus.Completed
        )
          throw new Error('Use the session controls to record entry and exit.');
        if ((old && old.date < this.today()) || visit.date < this.today())
          throw new Error('Past appointments are read-only.');
        if (!s.rooms.some((r) => r.id === visit.roomId && r.active))
          throw new Error('Choose an active dentist and room.');
        if (
          this.role() === 'Accountant' ||
          (this.role() === 'Dentist' &&
            (visit.dentistId !== this.profile().id || (old && old.dentistId !== this.profile().id)))
        )
          throw new Error('This action is unavailable in your workspace.');
        if (
          visit.planId &&
          ![AppointmentStatus.Cancelled, AppointmentStatus.NoShow].includes(visit.status) &&
          !s.plans.some(
            (p) =>
              p.id === visit.planId &&
              p.patientId === visit.patientId &&
              p.dentistId === visit.dentistId &&
              p.status === PlanStatus.InProgress,
          )
        )
          throw new Error('Choose an open plan for this patient and dentist.');
        const linked = s.plans.find((p) => p.id === visit.planId);
        const cancelling =
          old &&
          (visit.status === AppointmentStatus.Cancelled ||
            visit.status === AppointmentStatus.NoShow) &&
          old.patientId === visit.patientId &&
          old.planId === visit.planId &&
          JSON.stringify(old.procedureIds) === JSON.stringify(visit.procedureIds);
        if (
          !cancelling &&
          visit.procedureIds?.length &&
          (!linked || !validSessionLinks(linked, visit.procedureIds))
        )
          throw new Error('Select a procedure in the linked plan.');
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
        if (
          waitingId &&
          !s.waiting.some((w) => w.id === waitingId && w.patientId === visit.patientId)
        )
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
        if (
          !planStatuses.includes(plan.status) ||
          !plan.title.trim() ||
          !s.patients.some((p) => p.id === plan.patientId) ||
          !s.staff.some((d) => d.role === 'Dentist' && d.active && d.id === plan.dentistId) ||
          !plan.procedures.length ||
          plan.procedures.some(
            (p) =>
              !p.label.trim() ||
              (p.tooth !== null && !isFdiTooth(p.tooth)) ||
              !Number.isSafeInteger(p.fee) ||
              p.fee < 0,
          )
        )
          throw new Error(
            'Select a patient and dentist, name the plan, and enter a procedure. Use a valid FDI number when a tooth is specified.',
          );
        if (
          plan.procedures.some(
            (row) => row.expectedSessions !== undefined && !validEstimate(row.expectedSessions),
          )
        )
          throw new Error('Enter a whole number of sessions from 1 to 999.');
        const procedures = identify(plan.procedures);
        if (
          new Set(procedures.map((row) => row.id)).size !== procedures.length ||
          procedures.some((row) => !row.id) ||
          JSON.stringify(plan.sessions) !== JSON.stringify(previous?.sessions ?? []) ||
          previous?.sessions.some((s) =>
            s.procedureIds?.some((id) => !procedures.some((row) => row.id === id)),
          ) ||
          s.appointments.some(
            (v) =>
              v.planId === id &&
              v.procedureIds?.some((pid) => !procedures.some((row) => row.id === pid)),
          )
        )
          throw new Error('Select a procedure in the linked plan.');
        const previousRows = identify(previous?.procedures ?? []);
        const introducingCompletion = procedures.some(
          (row) =>
            row.status === 'Completed' &&
            !previousRows.some(
              (old) =>
                old.id === row.id &&
                (old.status === 'Completed' || previous?.status === PlanStatus.Completed),
            ),
        );
        const protectedPlan =
          previous &&
          (previous.status === PlanStatus.Completed || s.earnings.some((e) => e.planId === id));
        if (
          introducingCompletion ||
          (plan.status === PlanStatus.Completed && previous?.status !== PlanStatus.Completed) ||
          (protectedPlan &&
            (plan.status !== previous.status ||
              plan.dentistId !== previous.dentistId ||
              plan.patientId !== previous.patientId ||
              JSON.stringify(procedures) !== JSON.stringify(previousRows)))
        ) {
          throw new Error(
            s.doctorCommissions === false
              ? 'Review the completed procedures before changing this plan.'
              : 'Review the treatment earnings before changing this plan.',
          );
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
  async recordSession(
    planId: string,
    procedureIds: string[],
    day: string,
    note: string,
  ): Promise<void> {
    await this.mutate(
      (data) => {
        const plan = data.plans.find((p) => p.id === planId);
        if (
          !plan ||
          !this.clinical() ||
          (this.role() === 'Dentist' && this.profile().id !== plan.dentistId)
        )
          throw new Error('This action is unavailable in your workspace.');
        if (!validSessionLinks(plan, procedureIds))
          throw new Error('Select a procedure in the linked plan.');
        if (!day || day > this.today()) throw new Error('Choose today or an earlier date.');
        if (!note.trim()) throw new Error('Enter a session note.');
        const entry = {
          id: newId(),
          procedureIds: [...procedureIds],
          at: day === this.today() ? new Date().toISOString() : day,
          note: note.trim(),
          author: this.profile().name,
        };
        const updated: Plan = {
          ...plan,
          status: PlanStatus.InProgress,
          sessions: [entry, ...plan.sessions],
        };
        return { ...data, plans: data.plans.map((p) => (p.id === planId ? updated : p)) };
      },
      (api, next) =>
        api.plans.addSession(planId, next.plans.find((p) => p.id === planId)!.sessions[0]),
    );
  }
  async issueInvoice(draft: Invoice, expected?: string): Promise<string> {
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
        if (s.doctorCommissions === false) {
          if (doctorCommission) throw new Error('This record changed. Reopen it before editing.');
          return { ...s, invoices: [{ ...invoice, id }, ...s.invoices] };
        }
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
        const claims = s.claims.filter((c) => c.invoiceId === invoiceId);
        const claim =
          payment.payer === 'Insurer'
            ? payment.claimId
              ? claims.find((c) => c.id === payment.claimId)
              : claims.length === 1 && invoiceShares(invoice).length === 1
                ? claims[0]
                : undefined
            : undefined;
        if (
          (payment.payer === 'Patient' && payment.claimId) ||
          (payment.payer === 'Insurer' &&
            !claim &&
            (payment.claimId || invoiceShares(invoice).length > 1))
        )
          throw new Error('Choose the insurance claim for this payment.');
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
              ...(claim ? { claimId: claim.id } : {}),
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
          payment.payer === 'Insurer' && claim && receivedFor(saved, claim) === claim.approved;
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
        if (draft.id && !existing)
          throw new Error('This record changed. Reopen it before editing.');
        if (!draft.member.trim() || !draft.provider.trim())
          throw new Error('Select an invoice and complete the claim details.');
        if (draft.policyId) {
          const policy = s.policies.find(
            (p) =>
              p.id === draft.policyId &&
              p.patientId === invoice.patientId &&
              p.start <= invoice.date &&
              p.end >= invoice.date,
          );
          if (
            !policy ||
            policy.member !== draft.member ||
            (existing?.provider !== draft.provider &&
              !s.providers.some((p) => p.id === policy.providerId && p.name === draft.provider))
          )
            throw new Error('Choose a valid policy for the invoice date.');
        }
        if (
          ((invoice.coverage?.length || invoice.policyId) && !claimShare(invoice, draft)) ||
          (existing?.policyId && existing.policyId !== draft.policyId)
        )
          throw new Error('Keep the policy used on this invoice.');
        if (existing && existing.invoiceId !== draft.invoiceId)
          throw new Error('An existing claim must stay linked to its original invoice.');
        const row = invoiceShares(invoice).find((r) => matchesShare(invoice, r, draft));
        if (existing && row && !matchesShare(invoice, row, existing))
          throw new Error('Keep the policy used on this invoice.');
        if (row && s.claims.some((c) => c.id !== draft.id && matchesShare(invoice, row, c)))
          throw new Error('This policy already has a claim on this invoice.');
        const received = existing ? receivedFor(invoice, existing) : 0;
        if (
          !Number.isSafeInteger(draft.requested) ||
          !Number.isSafeInteger(draft.approved) ||
          draft.requested <= 0 ||
          draft.requested > (row?.amount ?? 0) ||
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
