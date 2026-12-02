import type { Appointment, WaitEntry } from '../../core/models';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const appointments = '/appointments';
const waiting = '/waiting-list';

@Injectable({ providedIn: 'root' })
export class AppointmentsApi {
  private readonly client = inject(ApiClient);
  listAppointments(etag: string) {
    return this.client.list<Appointment>(appointments, etag);
  }
  listWaiting(etag: string) {
    return this.client.list<WaitEntry>(waiting, etag);
  }

  save(row: Appointment, existing: boolean, waitingId?: string) {
    const path = existing ? itemPath(appointments, row.id) : appointments;
    const query = waitingId ? '?waitingId=' + encodeURIComponent(waitingId) : '';
    return this.client.write(existing ? 'PUT' : 'POST', path + query, row);
  }
  addToWaitingList(row: WaitEntry) {
    return this.client.write('POST', waiting, row);
  }
}
