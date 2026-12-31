import type { DoctorEarning, DoctorPayment, CashPayment } from '../../core/accounts';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const earnings = '/doctor-earnings';
const doctorPayments = '/doctor-payments';

@Injectable({ providedIn: 'root' })
export class DoctorsApi {
  private readonly client = inject(ApiClient);
  listEarnings() {
    return this.client.list<DoctorEarning>(earnings);
  }
  listDoctorPayments() {
    return this.client.list<DoctorPayment>(doctorPayments);
  }
  recordPayment(id: string, payment: CashPayment) {
    return this.client.write('POST', itemPath('/doctors', id) + '/payments', payment);
  }
}
