import type { Staff } from '../../core/models';
import type { DoctorCommissionSettings } from '../../core/accounts';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const staff = '/staff';
const rates = '/doctor-rates';

@Injectable({ providedIn: 'root' })
export class StaffApi {
  private readonly client = inject(ApiClient);
  listStaff(etag: string) {
    return this.client.list<Staff>(staff, etag);
  }
  listRates(etag: string) {
    return this.client.list<DoctorCommissionSettings>(rates, etag);
  }

  save(employee: Staff, existing: boolean, rate?: DoctorCommissionSettings) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(staff, employee.id) : staff,
      { ...employee, rate },
    );
  }
}
