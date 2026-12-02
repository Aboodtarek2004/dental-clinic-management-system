import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { apiBaseUrl } from '../../environments/data-source';
import { roles, type ClinicData } from './models';

export const API_BASE = new InjectionToken<string | null>('Clinic API base', {
  providedIn: 'root',
  factory: () => apiBaseUrl,
});

export function emptyClinic(): ClinicData {
  return {
    patients: [],
    staff: [],
    appointments: [],
    waiting: [],
    findings: [],
    notes: [],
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

interface RowChanges {
  upsert: { id: string }[];
  deleteIds: string[];
}

function changedRows(before: { id: string }[], after: { id: string }[]): RowChanges {
  const oldRows = new Map(before.map((row) => [row.id, row]));
  const newIds = new Set(after.map((row) => row.id));
  return {
    upsert: after.filter((row) => oldRows.get(row.id) !== row),
    deleteIds: before.filter((row) => !newIds.has(row.id)).map((row) => row.id),
  };
}

function changesBetween(before: ClinicData, after: ClinicData) {
  const changes: Record<string, RowChanges | ClinicData['rates']> = {};
  for (const key of Object.keys(emptyClinic()) as Exclude<keyof ClinicData, 'removed'>[]) {
    if (before[key] === after[key]) continue;
    // Rate history is ordered, and several entries may share a doctor and effective date.
    changes[key] = key === 'rates' ? after.rates : changedRows(before[key], after[key]);
  }
  for (const key of ['patients', 'invoices', 'labOrders'] as const) {
    if (before.removed?.[key] !== after.removed?.[key]) {
      changes['removed.' + key] = changedRows(
        before.removed?.[key] ?? [],
        after.removed?.[key] ?? [],
      );
    }
  }
  return changes;
}

function requireWorkspace(value: Workspace | null): Workspace {
  if (
    !value ||
    typeof value.revision !== 'string' ||
    !value.revision ||
    typeof value.profileId !== 'string' ||
    !value.profileId ||
    !value.data ||
    !(Object.keys(emptyClinic()) as (keyof ClinicData)[]).every((key) =>
      Array.isArray(value.data[key]),
    ) ||
    !value.data.staff.some(
      (s) => s?.id === value.profileId && s.active === true && roles.includes(s.role),
    )
  ) {
    throw new Error('The server returned an invalid clinic workspace.');
  }
  return value;
}

export const reloadWorkspace = 'Reload the workspace to check the latest records before saving.';
export function apiError(reason: unknown): Error {
  if (!(reason instanceof HttpErrorResponse))
    return reason instanceof Error ? reason : new Error('The request failed.');
  if (reason.status === 401) return new Error('Sign in to the clinic and reload the workspace.');
  if (reason.status === 403) return new Error('This action is unavailable in your workspace.');
  if (reason.status === 409 || reason.status === 412) return new Error(reloadWorkspace);
  if (reason.status === 0) return new Error('Could not reach the clinic server.');
  if (reason.status >= 400 && reason.status < 500 && typeof reason.error?.detail === 'string') {
    return new Error(reason.error.detail);
  }
  return new Error('The clinic server could not complete the request.');
}

@Injectable({ providedIn: 'root' })
export class WorkspaceApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_BASE) + '/workspace';

  async load(): Promise<Workspace> {
    try {
      return requireWorkspace(
        await firstValueFrom(this.http.get<Workspace>(this.url, { timeout: 30000 })),
      );
    } catch (error) {
      throw apiError(error);
    }
  }

  async save(workspace: Workspace, next: ClinicData): Promise<Workspace> {
    const changes = changesBetween(workspace.data, next);
    if (!Object.keys(changes).length) return workspace;
    const saved = requireWorkspace(
      await firstValueFrom(
        this.http.patch<Workspace>(
          this.url,
          { revision: workspace.revision, changes },
          { timeout: 30000 },
        ),
      ),
    );
    if (saved.profileId !== workspace.profileId) throw new Error(reloadWorkspace);
    return saved;
  }
}
