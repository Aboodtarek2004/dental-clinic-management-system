import { PlanStatus, type ClinicData } from './models';
import { inject, Injectable } from '@angular/core';
import { ClinicStore } from './clinic-store';
import { dateKey, localDay, newId, nextId } from './date';
import { isFdiTooth } from './dentition';
import {
  LabAttachment,
  LabEvent,
  Laboratory,
  LabOrder,
  LabOrderSpecs,
  LabPayment,
  LabStatus,
  labCorrectionTargets,
  labPaid,
  labStatusVersion,
  labWorkTypes,
  nextLabStatuses,
  openLabOrder,
  visibleLabOrders,
} from './laboratory';

function validDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(localDay(value)) === value;
}
function replaceOrder(data: ClinicData, order: LabOrder): ClinicData {
  return { ...data, labOrders: data.labOrders.map((o) => (o.id === order.id ? order : o)) };
}
function lastSpecEdit(order: LabOrder): string | undefined {
  return order.history
    .filter((e) => e.action === 'Specifications updated' || e.action === 'Delivery rescheduled')
    .at(-1)?.id;
}
export const canReassignLab = (o: LabOrder) =>
  o.status === 'Draft' && !o.history.some((event) => event.costChange);
export const canCorrectLabPatient = (order: LabOrder) =>
  order.status === 'Draft' && order.payments.length === 0;

@Injectable({ providedIn: 'root' })
export class LaboratoryStore {
  private readonly clinic = inject(ClinicStore);
  private require(allowed: boolean): void {
    if (!allowed) throw new Error('This action is unavailable in your workspace.');
  }
  private order(data: ClinicData, id: string): LabOrder {
    const order = visibleLabOrders(
      data.labOrders,
      data.plans,
      this.clinic.role(),
      this.clinic.profile().id,
    ).find((o) => o.id === id);
    if (!order) throw new Error('Laboratory order unavailable.');
    return order;
  }
  private event(action: LabEvent['action'], note = ''): LabEvent {
    return {
      id: newId(),
      at: new Date().toISOString(),
      author: this.clinic.profile().name,
      action,
      note: note.trim(),
    };
  }
  async saveLaboratory(
    lab: Laboratory,
    attachments: LabAttachment[],
    previous?: Laboratory,
  ): Promise<string> {
    let id = lab.id;
    await this.clinic.mutate(
      (data) => {
        this.require(this.clinic.intake());
        const current = data.laboratories.find((l) => l.id === id);
        if (previous && JSON.stringify(current) !== JSON.stringify(previous))
          throw new Error('This record changed. Reopen it before editing.');
        if (!lab.name.trim() || !(lab.phone.trim() || lab.email.trim()) || !lab.services.length)
          throw new Error('Enter a laboratory name, a contact method and at least one service.');
        if (lab.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lab.email.trim()))
          throw new Error('Enter a valid email address.');
        id ||= nextId('LAB-', data.laboratories);
        const saved = {
          ...lab,
          id,
          name: lab.name.trim(),
          attachments: [...(current?.attachments ?? []), ...attachments],
        };
        return { ...data, laboratories: [saved, ...data.laboratories.filter((l) => l.id !== id)] };
      },
      (api, next, before) =>
        api.laboratories.saveLab(
          next.laboratories[0],
          before.laboratories.some((l) => l.id === id),
        ),
    );
    return id;
  }
  async saveOrder(
    specs: LabOrderSpecs,
    initialCost: number,
    attachments: LabAttachment[],
    previous?: LabOrder,
  ): Promise<string> {
    let id = previous?.id ?? '';
    await this.clinic.mutate(
      (data) => {
        this.require(this.clinic.clinical());
        const existing = previous ? this.order(data, previous.id) : undefined;
        if (existing && previous) {
          if (
            !openLabOrder(existing) ||
            existing.status !== previous.status ||
            lastSpecEdit(existing) !== lastSpecEdit(previous)
          )
            throw new Error('This record changed. Reopen it before editing.');
          this.require(
            (canCorrectLabPatient(existing) ||
              (specs.patientId === existing.patientId && specs.planId === existing.planId)) &&
              (specs.laboratoryId === existing.laboratoryId || canReassignLab(existing)),
          );
        }
        const plan = data.plans.find(
          (p) => p.id === specs.planId && p.patientId === specs.patientId,
        );
        if (
          !plan ||
          (existing?.planId !== plan.id && plan.status === PlanStatus.Cancelled) ||
          !data.patients.some((p) => p.id === specs.patientId) ||
          (this.clinic.role() === 'Dentist' && plan.dentistId !== this.clinic.profile().id)
        )
          throw new Error('Select an active treatment plan belonging to this patient.');
        const lab = data.laboratories.find((l) => l.id === specs.laboratoryId);
        const keptService =
          existing?.laboratoryId === specs.laboratoryId && existing.workType === specs.workType;
        if (
          !lab ||
          !labWorkTypes.includes(specs.workType) ||
          (!lab.services.includes(specs.workType) && !keptService)
        )
          throw new Error('Select a laboratory that offers this service.');
        if (
          !Number.isSafeInteger(specs.quantity) ||
          specs.quantity < 1 ||
          specs.teeth.some((t) => !isFdiTooth(t))
        )
          throw new Error('Check the quantity and the selected teeth.');
        if (
          !specs.teeth.length &&
          ['Dental crown', 'Dental bridge', 'Implant crown', 'Custom abutment', 'Veneer'].includes(
            specs.workType,
          )
        )
          throw new Error('Select the teeth for this restoration on the chart.');
        if (
          !validDay(specs.dueDate) ||
          specs.dueDate < (existing?.createdDate ?? this.clinic.today())
        )
          throw new Error('The expected delivery must be on or after the order date.');
        const details = { ...specs, teeth: [...new Set(specs.teeth)].sort((a, b) => a - b) };
        if (existing) {
          const event = this.event('Specifications updated');
          if (existing.dueDate !== specs.dueDate) event.dueDate = specs.dueDate;
          return replaceOrder(data, {
            ...existing,
            ...details,
            attachments: [...existing.attachments, ...attachments],
            history: [...existing.history, event],
          });
        }
        if (!Number.isSafeInteger(initialCost) || initialCost < 0)
          throw new Error('Enter a valid laboratory cost.');
        this.require(initialCost === 0 || this.clinic.finance());
        id = nextId('LO-', [...data.labOrders, ...(data.removed?.labOrders ?? [])], 100);
        const order: LabOrder = {
          ...details,
          id,
          createdDate: this.clinic.today(),
          deliveredDate: '',
          status: 'Draft',
          cost: initialCost,
          attachments,
          payments: [],
          history: [{ ...this.event('Draft'), costChange: initialCost, dueDate: specs.dueDate }],
        };
        return { ...data, labOrders: [order, ...data.labOrders] };
      },
      (api) => api.laboratories.saveOrder(id, specs, attachments, initialCost, !!previous),
    );
    return id;
  }
  async changeStatus(
    id: string,
    from: LabStatus,
    to: LabStatus,
    note: string,
    deliveryDate: string,
    expectedEventId?: string,
  ): Promise<void> {
    await this.clinic.mutate(
      (data) => {
        const order = this.order(data, id);
        if (
          order.status !== from ||
          (expectedEventId !== undefined && labStatusVersion(order) !== expectedEventId) ||
          !nextLabStatuses(order.status, this.clinic.role()).includes(to)
        )
          throw new Error('This status change is no longer available.');
        if (to === 'Revision required' && !note.trim())
          throw new Error('Describe the revision or remake.');
        const event = this.event(to, note);
        let deliveredDate = order.deliveredDate;
        if (to === 'Delivered to clinic') {
          if (
            !validDay(deliveryDate) ||
            deliveryDate < order.createdDate ||
            deliveryDate > this.clinic.today()
          )
            throw new Error('Choose an actual delivery date between the order date and today.');
          deliveredDate = event.deliveryDate = deliveryDate;
        } else if (to === 'Revision required') {
          deliveredDate = '';
        }
        const updated = replaceOrder(data, {
          ...order,
          status: to,
          deliveredDate,
          history: [...order.history, event],
        });
        if (to !== 'Fitted / completed') return updated;
        const fitting = {
          id: event.id,
          labOrderId: order.id,
          at: event.at,
          author: event.author,
          note: event.note,
        };
        return {
          ...updated,
          plans: updated.plans.map((plan) =>
            plan.id === order.planId ? { ...plan, sessions: [fitting, ...plan.sessions] } : plan,
          ),
        };
      },
      (api) => api.laboratories.status(id, from, to, note, deliveryDate),
    );
  }
  async correctStatus(original: LabOrder, restoreEventId: string, note = ''): Promise<void> {
    const expectedEventId = labStatusVersion(original);
    await this.clinic.mutate(
      (data) => {
        const order = this.order(data, original.id);
        if (order.status !== original.status || labStatusVersion(order) !== expectedEventId)
          throw new Error('This record changed. Reopen it before editing.');
        const target = labCorrectionTargets(order, this.clinic.role()).find(
          (event) => event.id === restoreEventId,
        );
        if (!target) throw new Error('This status change is no longer available.');
        const deliveredDate = target.action === 'Delivered to clinic' ? target.deliveryDate : '';
        if (
          deliveredDate === undefined ||
          (target.action === 'Delivered to clinic' && !validDay(deliveredDate))
        )
          throw new Error('The original delivery date is missing or invalid.');

        const event = this.event('Status corrected', note);
        event.correction = { from: order.status, to: target.action, restoreEventId };
        const updated = replaceOrder(data, {
          ...order,
          status: target.action,
          deliveredDate,
          history: [...order.history, event],
        });
        if (order.status !== 'Fitted / completed') return updated;

        // Fitting creates exactly one session with the same ID as its status event.
        const plan = data.plans.find((p) => p.id === order.planId);
        const fitting = plan?.sessions.find(
          (s) => s.id === expectedEventId && s.labOrderId === order.id,
        );
        if (
          !plan ||
          !fitting ||
          fitting.appointmentId ||
          fitting.procedureIds?.length ||
          plan.procedures.some((p) => p.completedSessionId === fitting.id)
        )
          throw new Error('Check the linked fitting session before correcting this order.');
        return {
          ...updated,
          plans: updated.plans.map((p) =>
            p === plan ? { ...p, sessions: p.sessions.filter((s) => s !== fitting) } : p,
          ),
        };
      },
      (api, next) => {
        const order = next.labOrders.find((o) => o.id === original.id)!;
        return api.laboratories.status(
          original.id,
          original.status,
          order.status,
          note.trim(),
          order.deliveredDate,
          { expectedEventId, restoreEventId },
        );
      },
    );
  }
  async reschedule(id: string, previous: string, dueDate: string): Promise<void> {
    await this.clinic.mutate(
      (data) => {
        const order = this.order(data, id);
        this.require(
          this.clinic.role() !== 'Accountant' && openLabOrder(order) && !order.deliveredDate,
        );
        if (order.dueDate !== previous)
          throw new Error('This record changed. Reopen it before editing.');
        if (!validDay(dueDate) || dueDate < order.createdDate)
          throw new Error('The expected delivery must be on or after the order date.');
        return replaceOrder(data, {
          ...order,
          dueDate,
          history: [...order.history, { ...this.event('Delivery rescheduled'), dueDate }],
        });
      },
      (api) => api.laboratories.reschedule(id, dueDate),
    );
  }
  async addNote(id: string, note: string, files: LabAttachment[]): Promise<void> {
    await this.clinic.mutate(
      (data) => {
        this.require(this.clinic.clinical());
        const order = this.order(data, id);
        if (!note.trim() && !files.length) throw new Error('Enter a note or attach a file.');
        return replaceOrder(data, {
          ...order,
          attachments: [...order.attachments, ...files],
          history: [...order.history, this.event('Order note', note)],
        });
      },
      (api) => api.laboratories.addNote(id, note, files),
    );
  }
  async changeCost(id: string, previous: number, cost: number): Promise<void> {
    await this.clinic.mutate(
      (data) => {
        this.require(this.clinic.finance());
        const order = this.order(data, id);
        if (order.cost !== previous)
          throw new Error('This record changed. Reopen it before editing.');
        if (!Number.isSafeInteger(cost) || cost < labPaid(order))
          throw new Error('The cost must cover payments already recorded.');
        return replaceOrder(data, {
          ...order,
          cost,
          history: [
            ...order.history,
            { ...this.event('Lab cost updated'), costChange: cost - order.cost },
          ],
        });
      },
      (api) => api.laboratories.cost(id, cost),
    );
  }
  async recordPayment(id: string, payment: Omit<LabPayment, 'author'>): Promise<void> {
    await this.clinic.mutate(
      (data) => {
        this.require(this.clinic.finance());
        const order = this.order(data, id);
        if (order.payments.some((p) => p.id === payment.id)) return data;
        if (
          !Number.isSafeInteger(payment.amount) ||
          payment.amount <= 0 ||
          payment.amount > order.cost - labPaid(order)
        )
          throw new Error('Enter a payment within the outstanding laboratory balance.');
        if (
          !validDay(payment.date) ||
          payment.date < order.createdDate ||
          payment.date > this.clinic.today()
        )
          throw new Error('Choose a payment date between the order date and today.');
        if (!payment.method.trim()) throw new Error('Select a payment method.');
        return replaceOrder(data, {
          ...order,
          payments: [...order.payments, { ...payment, author: this.clinic.profile().name }],
        });
      },
      (api) => api.laboratories.payment(id, payment),
    );
  }
}
