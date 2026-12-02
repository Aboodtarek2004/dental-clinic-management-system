import { inject, Injectable } from '@angular/core';
import { ClinicStore } from './clinic-store';
import { dateKey, localDay, newId } from './date';
import {
  CashPayment,
  DoctorCommissionSettings,
  Expense,
  PurchaseInvoice,
  ReceiptLine,
  Supplier,
  doctorAccount,
  expenseAccount,
  expenseCategories,
  invoiceTotal,
  paymentMethods,
  purchaseAccount,
  received,
} from './accounts';
import { applyMovement } from './inventory-accounting';
import { ClinicData } from './models';

export function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(localDay(value)) === value;
}
export function postedDate(value: string, today: string) {
  if (!validDate(value) || value > today)
    throw new Error('Choose a valid posting date on or before today.');
}
export function setRate(s: ClinicData, rate: DoctorCommissionSettings): ClinicData {
  if (
    !s.staff.some((p) => p.id === rate.doctorId && p.role === 'Dentist') ||
    !validDate(rate.effectiveFrom) ||
    !Number.isFinite(rate.percent) ||
    rate.percent < 0 ||
    rate.percent > 100 ||
    Math.abs(rate.percent * 100 - Math.round(rate.percent * 100)) > 0.000001
  )
    throw new Error('Enter a valid effective date and a rate from 0 to 100%.');
  return { ...s, rates: [rate, ...s.rates] };
}
export type PaymentTarget =
  | { kind: 'supplier'; supplierId: string; purchaseId: string }
  | { kind: 'expense'; expenseId: string }
  | { kind: 'doctor'; doctorId: string };

@Injectable({ providedIn: 'root' })
export class AccountStore {
  readonly clinic = inject(ClinicStore);
  saveSupplier(row: Supplier) {
    return this.clinic.mutate(
      (s) => {
        if (
          !row.name.trim() ||
          !row.contact.trim() ||
          !row.phone.trim() ||
          (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email))
        )
          throw new Error('Check the supplier name and contact details.');
        if (
          s.suppliers.some(
            (p) => p.id !== row.id && p.name.toLowerCase() === row.name.trim().toLowerCase(),
          )
        )
          throw new Error('This supplier already exists.');
        return {
          ...s,
          suppliers: [
            { ...row, name: row.name.trim() },
            ...s.suppliers.filter((p) => p.id !== row.id),
          ],
        };
      },
      (api, next, before) =>
        api.suppliers.saveSupplier(
          next.suppliers[0],
          before.suppliers.some((p) => p.id === row.id),
        ),
    );
  }
  purchase(row: PurchaseInvoice) {
    return this.clinic.mutate(
      (s) => {
        if (s.purchases.some((p) => p.id === row.id)) return s;
        postedDate(row.date, this.clinic.today());
        if (
          !s.suppliers.some((p) => p.id === row.supplierId) ||
          !row.number.trim() ||
          !row.lines.length
        )
          throw new Error('Choose a supplier, invoice number and materials.');
        if (
          s.purchases.some(
            (p) =>
              p.supplierId === row.supplierId &&
              p.number.toLowerCase() === row.number.trim().toLowerCase(),
          )
        )
          throw new Error('This supplier invoice number already exists.');
        if (new Set(row.lines.map((l) => l.materialId)).size !== row.lines.length)
          throw new Error('Use one line per material.');
        if (
          row.lines.some(
            (l) =>
              !s.inventory.some((i) => i.id === l.materialId) ||
              !Number.isSafeInteger(l.quantity) ||
              l.quantity <= 0 ||
              !Number.isSafeInteger(l.unitCost) ||
              l.unitCost < 0,
          ) ||
          !Number.isSafeInteger(invoiceTotal(row))
        )
          throw new Error('Check the quantities and costs.');
        return { ...s, purchases: [{ ...row, number: row.number.trim() }, ...s.purchases] };
      },
      (api, next) => api.purchases.purchase(next.purchases[0]),
    );
  }
  receive(
    id: string,
    purchaseId: string,
    date: string,
    lines: (ReceiptLine & { previous: number })[],
  ) {
    return this.clinic.mutate(
      (s) => {
        if (s.receipts.some((r) => r.id === id)) return s;
        postedDate(date, this.clinic.today());
        const p = s.purchases.find((p) => p.id === purchaseId);
        if (
          !p ||
          date < p.date ||
          !lines.length ||
          new Set(lines.map((l) => l.materialId)).size !== lines.length
        )
          throw new Error('Check the receipt date and quantities.');
        const inventory = [...s.inventory];
        for (const l of lines) {
          const order = p.lines.find((x) => x.materialId === l.materialId);
          const prior = received(s, p.id, l.materialId);
          if (
            !order ||
            prior !== l.previous ||
            !Number.isSafeInteger(l.quantity) ||
            l.quantity <= 0 ||
            l.quantity > order.quantity - prior
          )
            throw new Error('Receipt exceeds the remaining quantity or the invoice has changed.');
          if (!l.batch.trim() || !validDate(l.expiry))
            throw new Error('Enter a batch and expiry for each received material.');
          const index = inventory.findIndex((i) => i.id === l.materialId);
          if (index < 0) throw new Error('Item unavailable.');
          inventory[index] = applyMovement(
            inventory[index],
            { id: newId(), date, delta: l.quantity, note: p.number, receiptId: id },
            order.unitCost,
            l.batch.trim(),
            l.expiry,
          );
        }
        return {
          ...s,
          inventory,
          receipts: [
            {
              id,
              purchaseId,
              date,
              lines: lines.map(({ previous, ...l }) => ({ ...l, batch: l.batch.trim() })),
            },
            ...s.receipts,
          ],
        };
      },
      (api, next) => api.purchases.receive(next.receipts[0]),
    );
  }
  expense(row: Expense) {
    return this.clinic.mutate(
      (s) => {
        if (s.expenses.some((e) => e.id === row.id)) return s;
        postedDate(row.date, this.clinic.today());
        if (
          !expenseCategories.includes(row.category) ||
          !row.description.trim() ||
          !Number.isSafeInteger(row.amount) ||
          row.amount <= 0 ||
          !validDate(row.due) ||
          row.due < row.date
        )
          throw new Error('Check the expense amount, description and due date.');
        return { ...s, expenses: [row, ...s.expenses] };
      },
      (api) => api.expenses.expense(row),
    );
  }
  pay(target: PaymentTarget, p: CashPayment) {
    return this.clinic.mutate(
      (s) => {
        if (
          [...s.doctorPayments, ...s.supplierPayments, ...s.expensePayments].some(
            (row) => row.id === p.id,
          )
        )
          return s;
        postedDate(p.date, this.clinic.today());
        if (!paymentMethods.includes(p.method) || !Number.isSafeInteger(p.amount) || p.amount <= 0)
          throw new Error('Enter a positive payment and select a method.');
        const check = (balance: number, from: string) => {
          if (p.amount > balance || p.date < from)
            throw new Error('Check the payment date and outstanding balance.');
        };
        switch (target.kind) {
          case 'supplier': {
            const row = s.purchases.find(
              (r) => r.id === target.purchaseId && r.supplierId === target.supplierId,
            );
            if (!row) throw new Error('Choose a related invoice.');
            check(purchaseAccount(s, row).balance, row.date);
            return {
              ...s,
              supplierPayments: [
                { ...p, supplierId: row.supplierId, purchaseId: row.id },
                ...s.supplierPayments,
              ],
            };
          }
          case 'expense': {
            const row = s.expenses.find((r) => r.id === target.expenseId);
            if (!row) throw new Error('Choose an expense.');
            check(expenseAccount(s, row).balance, row.date);
            return { ...s, expensePayments: [{ ...p, expenseId: row.id }, ...s.expensePayments] };
          }
          case 'doctor': {
            const id = target.doctorId;
            check(Math.min(doctorAccount(s, id).balance, doctorAccount(s, id, p.date).balance), '');
            return { ...s, doctorPayments: [{ ...p, doctorId: id }, ...s.doctorPayments] };
          }
        }
      },
      (api) => {
        switch (target.kind) {
          case 'supplier':
            return api.purchases.recordPayment(target.purchaseId, p);
          case 'expense':
            return api.expenses.recordPayment(target.expenseId, p);
          case 'doctor':
            return api.doctors.recordPayment(target.doctorId, p);
        }
      },
    );
  }
}
