import { PatientsApi } from '../../features/patients/patients.api';
import { AppointmentsApi } from '../../features/appointments/appointments.api';
import { PlansApi } from '../../features/plans/plans.api';
import { InvoicesApi } from '../../features/billing/invoices.api';
import { InsuranceApi } from '../../features/operations/insurance.api';
import { InventoryApi } from '../../features/operations/inventory.api';
import { StaffApi } from '../../features/operations/staff.api';
import { LaboratoriesApi } from '../../features/laboratories/laboratories.api';
import { SuppliersApi } from '../../features/finance/suppliers.api';
import { PurchasesApi } from '../../features/finance/purchases.api';
import { ExpensesApi } from '../../features/finance/expenses.api';
import { DoctorsApi } from '../../features/finance/doctors.api';
import { inject, Injectable } from '@angular/core';
import { SessionApi } from './session.api';
import { apiError, reloadWorkspace, type Collection, type Write } from './api-client';
import { roles, type ClinicData } from '../models';

export function emptyClinic(): ClinicData {
  return {
    rooms: [],
    patients: [],
    staff: [],
    appointments: [],
    waiting: [],
    findings: [],
    notes: [],
    medicalHistory: [],
    plans: [],
    invoices: [],
    claims: [],
    inventory: [],
    providers: [],
    policies: [],
    laboratories: [],
    labOrders: [],
    suppliers: [],
    purchases: [],
    receipts: [],
    supplierPayments: [],
    expenses: [],
    expensePayments: [],
    rates: [],
    earnings: [],
    doctorPayments: [],
  };
}

export interface Workspace {
  revision: string;
  profileId: string;
  data: ClinicData;
}

export type RemoteAction = (api: ClinicResources, next: ClinicData, current: ClinicData) => Write;
type RemovedKey = keyof NonNullable<ClinicData['removed']>;
type ListKey = Collection | `removed.${RemovedKey}`;
@Injectable({ providedIn: 'root' })
export class ClinicResources {
  readonly session = inject(SessionApi);
  readonly patients = inject(PatientsApi);
  readonly appointments = inject(AppointmentsApi);
  readonly plans = inject(PlansApi);
  readonly invoices = inject(InvoicesApi);
  readonly insurance = inject(InsuranceApi);
  readonly inventory = inject(InventoryApi);
  readonly staff = inject(StaffApi);
  readonly laboratories = inject(LaboratoriesApi);
  readonly suppliers = inject(SuppliersApi);
  readonly purchases = inject(PurchasesApi);
  readonly expenses = inject(ExpensesApi);
  readonly doctors = inject(DoctorsApi);
  private readonly lists = {
    patients: (etag: string) => this.patients.listPatients(etag),
    'removed.patients': (etag: string) => this.patients.listDeleted(etag),
    notes: (etag: string) => this.patients.listNotes(etag),
    medicalHistory: (etag: string) => this.patients.listMedicalHistory(etag),
    findings: (etag: string) => this.patients.listFindings(etag),
    appointments: (etag: string) => this.appointments.listAppointments(etag),
    waiting: (etag: string) => this.appointments.listWaiting(etag),
    plans: (etag: string) => this.plans.listPlans(etag),
    invoices: (etag: string) => this.invoices.listInvoices(etag),
    'removed.invoices': (etag: string) => this.invoices.listDeleted(etag),
    providers: (etag: string) => this.insurance.listProviders(etag),
    policies: (etag: string) => this.insurance.listPolicies(etag),
    claims: (etag: string) => this.insurance.listClaims(etag),
    inventory: (etag: string) => this.inventory.listInventory(etag),
    staff: (etag: string) => this.staff.listStaff(etag),
    rates: (etag: string) => this.staff.listRates(etag),
    laboratories: (etag: string) => this.laboratories.listLaboratories(etag),
    labOrders: (etag: string) => this.laboratories.listLabOrders(etag),
    'removed.labOrders': (etag: string) => this.laboratories.listDeleted(etag),
    suppliers: (etag: string) => this.suppliers.listSuppliers(etag),
    purchases: (etag: string) => this.purchases.listPurchases(etag),
    receipts: (etag: string) => this.purchases.listReceipts(etag),
    supplierPayments: (etag: string) => this.suppliers.listSupplierPayments(etag),
    expenses: (etag: string) => this.expenses.listExpenses(etag),
    expensePayments: (etag: string) => this.expenses.listExpensePayments(etag),
    earnings: (etag: string) => this.doctors.listEarnings(etag),
    doctorPayments: (etag: string) => this.doctors.listDoctorPayments(etag),
  } satisfies Record<ListKey, (etag: string) => Promise<unknown[]>>;

  async load(): Promise<Workspace> {
    try {
      const { doctorCommissions, ...session } = await this.session.current();
      const data = await this.read(
        { ...emptyClinic(), doctorCommissions },
        Object.keys(this.lists) as ListKey[],
        session.revision,
      );
      this.checkProfile(data, session.profileId);
      return { ...session, data };
    } catch (error) {
      throw apiError(error);
    }
  }

  async save(current: Workspace, next: ClinicData, action: RemoteAction): Promise<Workspace> {
    if (next === current.data) return current;
    const request = action(this, next, current.data);
    const keys = new Set<ListKey>(request.refresh);
    for (const key of Object.keys(this.lists) as ListKey[]) {
      if (key.startsWith('removed.')) {
        const kind = key.slice(8) as RemovedKey;
        if (next.removed?.[kind] !== current.data.removed?.[kind]) keys.add(key);
      } else if (next[key as Collection] !== current.data[key as Collection]) keys.add(key);
    }
    const revision = await request.send(current.revision);
    // The write has committed. Any read failure now requires reconciliation before another write.
    try {
      const data = await this.read(current.data, [...keys], revision);
      if (current.data.doctorCommissions !== next.doctorCommissions) {
        const session = await this.session.current();
        if (
          session.revision !== revision ||
          session.profileId !== current.profileId ||
          session.doctorCommissions !== next.doctorCommissions
        )
          throw new Error(reloadWorkspace);
        data.doctorCommissions = session.doctorCommissions;
      }
      this.checkProfile(data, current.profileId);
      return { ...current, revision, data };
    } catch {
      throw new Error(reloadWorkspace);
    }
  }

  private checkProfile(data: ClinicData, id: string) {
    if (
      !data.staff.some(
        (person) => person?.id === id && person.active && roles.includes(person.role),
      )
    )
      throw new Error('The server returned an invalid employee session.');
  }

  private async read(current: ClinicData, keys: ListKey[], etag: string): Promise<ClinicData> {
    const result = { ...current, removed: { ...current.removed } };
    await Promise.all(
      keys.map(async (key) => {
        const rows = await this.lists[key](etag);
        if (key.startsWith('removed.')) Object.assign(result.removed, { [key.slice(8)]: rows });
        else Object.assign(result, { [key]: rows });
      }),
    );
    return result;
  }
}
