import type {
  Laboratory,
  LabOrder,
  LabOrderSpecs,
  LabAttachment,
  LabStatus,
  LabPayment,
} from '../../core/laboratory';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const laboratories = '/laboratories';
const labOrders = '/lab-orders';

@Injectable({ providedIn: 'root' })
export class LaboratoriesApi {
  private readonly client = inject(ApiClient);
  listLaboratories(etag: string) {
    return this.client.list<Laboratory>(laboratories, etag);
  }
  listLabOrders(etag: string) {
    return this.client.list<LabOrder>(labOrders, etag);
  }
  listDeleted(etag: string) {
    return this.client.list<LabOrder>(labOrders + '?deleted=true', etag);
  }
  remove(id: string) {
    return this.client.write('DELETE', itemPath(labOrders, id));
  }
  restore(id: string) {
    return this.client.write('POST', itemPath(labOrders, id) + '/restore');
  }

  saveLab(row: Laboratory, existing: boolean) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(laboratories, row.id) : laboratories,
      row,
    );
  }
  saveOrder(
    id: string,
    specs: LabOrderSpecs,
    attachments: LabAttachment[],
    initialCost: number,
    existing: boolean,
  ) {
    return this.client.write(
      existing ? 'PUT' : 'POST',
      existing ? itemPath(labOrders, id) : labOrders,
      { ...specs, id, attachments, initialCost },
    );
  }
  status(
    id: string,
    from: LabStatus,
    to: LabStatus,
    note: string,
    deliveryDate: string,
    correction?: { expectedEventId: string; restoreEventId: string },
  ) {
    return this.client.write(
      'PUT',
      itemPath(labOrders, id) + '/status',
      { from, to, note, deliveryDate, ...(correction ? { correction } : {}) },
      ['plans'],
    );
  }
  reschedule(id: string, dueDate: string) {
    return this.client.write('PUT', itemPath(labOrders, id) + '/due-date', { dueDate });
  }
  addNote(id: string, note: string, files: LabAttachment[]) {
    return this.client.write('POST', itemPath(labOrders, id) + '/notes', { note, files });
  }
  cost(id: string, cost: number) {
    return this.client.write('PUT', itemPath(labOrders, id) + '/cost', { cost });
  }
  payment(id: string, payment: Omit<LabPayment, 'author'>) {
    return this.client.write('POST', itemPath(labOrders, id) + '/payments', payment);
  }
  uploadFile(file: File) {
    return this.client.upload<{ id: string }>('/lab-files', file);
  }
  downloadFile(id: string) {
    return this.client.download(itemPath('/lab-files', id));
  }
}
