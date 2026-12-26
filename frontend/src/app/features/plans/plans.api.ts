import { planStatuses } from '../../core/contracts';
import type { Plan, PlanSession, PlanStatus } from '../../core/models';
import type { ProcedureChange } from '../../core/doctor-accounting';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const plans = '/treatment-plans';

@Injectable({ providedIn: 'root' })
export class PlansApi {
  private readonly client = inject(ApiClient);
  listPlans(etag: string) {
    return this.client.list<Plan>(plans, etag, (row) => planStatuses.includes(row?.status));
  }

  save(row: Plan, existing: boolean) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(plans, row.id) : plans,
      row,
    );
  }
  addSession(id: string, session: PlanSession) {
    return this.client.write('POST', itemPath(plans, id) + '/sessions', session);
  }
  postProcedures(
    id: string,
    changes: ProcedureChange[],
    date: string,
    reason: string,
    status?: PlanStatus,
  ) {
    return this.client.write(
      'POST',
      itemPath(plans, id) + '/procedure-postings',
      { changes, date, reason, status },
      ['earnings'],
    );
  }
}
