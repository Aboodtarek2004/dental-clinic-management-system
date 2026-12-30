import type { Staff } from '../../core/models';
import { personPayload, readPerson } from '../../core/person-name';
import type { DoctorCommissionSettings } from '../../core/accounts';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const staff = '/staff';
const rates = '/doctor-rates';

@Injectable({ providedIn: 'root' })
export class StaffApi {
  private readonly client = inject(ApiClient);
  async listStaff(etag: string) {
    const people = await this.client.list<Omit<Staff, 'name'>>(staff, etag);
    return people.map(readPerson);
  }
  listRates(etag: string) {
    return this.client.list<DoctorCommissionSettings>(rates, etag);
  }

  save(employee: Staff, existing: boolean, rate?: DoctorCommissionSettings) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(staff, employee.id) : staff,
      rate ? { ...personPayload(employee), rate } : personPayload(employee),
    );
  }
}
