import { upgradeCodes } from './legacy-contracts';
import { upgradeMedicalHistory } from './medical-history';
import type { WritableSignal } from '@angular/core';
import { dateKey } from './date';
import type { ClinicData } from './models';
import { createDemo } from './seed';
import { linkPreviousSessions } from './plan-sessions';
import { readPerson } from './person-name';

const original = { key: 'dental-clinic-os.v2', create: createDemo };
interface Snapshot {
  version?: number;
  anchor: string;
  changes: Partial<ClinicData>;
}
const emptySnapshot = (): Snapshot => ({ anchor: dateKey(), changes: {} });
function readSnapshot(raw: string | null): Snapshot {
  if (!raw) return emptySnapshot();
  const value = JSON.parse(raw) as Snapshot;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value.anchor) ||
    !value.changes ||
    typeof value.changes !== 'object'
  )
    throw new Error('Invalid workspace data.');
  // Existing workspaces start with an empty supplier ledger. Only a fresh demo includes a sample order.
  if (!value.version && !value.changes.labOrders) value.changes.labOrders = [];
  if ((value.version ?? 1) < 3) {
    // Historical workspaces have no evidence of these demo purchases, payouts or commissions.
    value.changes = {
      purchases: [],
      supplierPayments: [],
      expenses: [],
      expensePayments: [],
      earnings: [],
      doctorPayments: [],
      receipts: [],
      ...value.changes,
    };
  }
  if ((value.version ?? 1) < 5) value.changes = upgradeCodes(value.changes);
  if ((value.version ?? 1) < 6)
    upgradeMedicalHistory(value.changes, () => createDemo(value.anchor));
  if ((value.version ?? 1) < 4 && (value.changes.plans || value.changes.appointments)) {
    const linked = linkPreviousSessions({ ...createDemo(value.anchor), ...value.changes });
    if (value.changes.plans) value.changes.plans = linked.plans;
    if (value.changes.appointments) value.changes.appointments = linked.appointments;
  }
  const { changes } = value;
  if (changes.patients) changes.patients = changes.patients.map(readPerson);
  if (changes.removed?.patients)
    changes.removed.patients = changes.removed.patients.map(readPerson);
  if (changes.staff) changes.staff = changes.staff.map(readPerson);
  return value;
}

export class DemoWorkspace {
  private lastStored: string | null = null;
  private snapshot: Snapshot;
  private base: ClinicData;

  constructor(
    private readonly notice: WritableSignal<string>,
    private readonly onChange: (data: ClinicData) => void,
    private readonly source = original,
  ) {
    this.snapshot = this.initialSnapshot();
    this.base = this.source.create(this.snapshot.anchor);
    this.onChange({ ...this.base, ...this.snapshot.changes });
    window.addEventListener('storage', this.reload);
  }
  private readonly reload = (event: StorageEvent) => {
    if (event.key !== this.source.key && event.key !== null) return;
    this.snapshot = this.initialSnapshot();
    this.base = this.source.create(this.snapshot.anchor);
    this.onChange({ ...this.base, ...this.snapshot.changes });
  };
  destroy(): void {
    window.removeEventListener('storage', this.reload);
  }
  private initialSnapshot(): Snapshot {
    try {
      this.lastStored = localStorage.getItem(this.source.key);
      return readSnapshot(this.lastStored);
    } catch {
      this.notice.set(
        'Browser storage is unavailable or could not be read. Changes may be limited to this session.',
      );
      return emptySnapshot();
    }
  }
  // Persist only changed collections. Financial records that change together share one localStorage write.
  async mutate(update: (current: ClinicData) => ClinicData): Promise<void> {
    if (navigator.locks) {
      await navigator.locks.request(this.source.key, () => this.commit(update));
    } else {
      this.commit(update);
    }
  }
  private commit(update: (current: ClinicData) => ClinicData): void {
    let latest = this.snapshot;
    if (!this.notice()) {
      try {
        const raw = localStorage.getItem(this.source.key);
        if (raw !== this.lastStored) latest = readSnapshot(raw);
      } catch {
        throw new Error('The workspace could not be read. Please reload before saving.');
      }
    }
    if (latest.anchor !== this.snapshot.anchor) this.base = this.source.create(latest.anchor);
    const current = { ...this.base, ...latest.changes };
    const next = update(current);
    const changes: Partial<ClinicData> = { ...latest.changes };
    for (const key of Object.keys(next) as (keyof ClinicData)[]) {
      if (next[key] !== current[key]) Object.assign(changes, { [key]: next[key] });
    }
    const snapshot = { version: 6, anchor: latest.anchor, changes };
    try {
      const serialized = JSON.stringify(snapshot);
      localStorage.setItem(this.source.key, serialized);
      this.lastStored = serialized;
    } catch {
      this.notice.set(
        'Browser storage is full or unavailable. New changes last for this session only.',
      );
    }
    this.snapshot = snapshot;
    this.onChange(next);
  }
}
