import type { ClinicData, StockItem } from './models';
import { netInvoiceTotal } from './finance';
import { labTotals } from './laboratory';

export interface Supplier {
  id: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
}
export interface PurchaseLine {
  materialId: string;
  quantity: number;
  unitCost: number;
}
export interface PurchaseInvoice {
  id: string;
  supplierId: string;
  number: string;
  date: string;
  lines: PurchaseLine[];
}
export interface ReceiptLine {
  materialId: string;
  quantity: number;
  batch: string;
  expiry: string;
}
export interface StockReceipt {
  id: string;
  purchaseId: string;
  date: string;
  lines: ReceiptLine[];
}
export const expenseCategories = [
  'Rent',
  'Electricity',
  'Water',
  'Internet',
  'Maintenance',
  'Salaries',
  'Other',
] as const;
export interface Expense {
  id: string;
  category: (typeof expenseCategories)[number];
  description: string;
  amount: number;
  date: string;
  due: string;
}
export const paymentMethods = ['Cash', 'Bank transfer'] as const;
export interface CashPayment {
  id: string;
  date: string;
  amount: number;
  method: (typeof paymentMethods)[number];
  reference: string;
  notes: string;
}
export interface SupplierPayment extends CashPayment {
  supplierId: string;
  purchaseId: string;
}
export interface ExpensePayment extends CashPayment {
  expenseId: string;
  voided?: { date: string; reason: string };
}
export interface DoctorPayment extends CashPayment {
  doctorId: string;
}
export interface DoctorCommissionSettings {
  doctorId: string;
  percent: number;
  effectiveFrom: string;
}
export interface DoctorEarning {
  invoiceId?: string;
  id: string;
  procedureId: string;
  planId: string;
  doctorId: string;
  label: string;
  date: string;
  value: number;
  valueChange?: number;
  rate: number;
  amount: number;
  kind: 'Completion' | 'Adjustment';
  reason: string;
}
export interface Accounts {
  suppliers: Supplier[];
  purchases: PurchaseInvoice[];
  receipts: StockReceipt[];
  supplierPayments: SupplierPayment[];
  expenses: Expense[];
  expensePayments: ExpensePayment[];
  rates: DoctorCommissionSettings[];
  earnings: DoctorEarning[];
  doctorPayments: DoctorPayment[];
}
export const sumAmount = (rows: readonly { amount: number }[]) =>
  rows.reduce((sum, row) => sum + row.amount, 0);
export const lineTotal = (row: PurchaseLine) => row.quantity * row.unitCost;
export const invoiceTotal = (invoice: PurchaseInvoice) =>
  invoice.lines.reduce((n, row) => n + lineTotal(row), 0);
export const commission = (value: number, rate: number) =>
  Math.round((value * Math.round(rate * 100)) / 10000);
export const rateOn = (s: Accounts, id: string, day: string) =>
  s.rates
    .filter((r) => r.doctorId === id && r.effectiveFrom <= day)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
export function totals(total: number, paid: number) {
  return {
    total,
    paid,
    balance: total - paid,
    status: paid === total ? 'Paid' : paid ? 'Partially paid' : 'Unpaid',
  };
}
export function received(s: Accounts, purchaseId: string, materialId: string) {
  return s.receipts
    .filter((r) => r.purchaseId === purchaseId)
    .flatMap((r) => r.lines)
    .filter((l) => l.materialId === materialId)
    .reduce((n, l) => n + l.quantity, 0);
}
export function purchaseAccount(s: Accounts, p: PurchaseInvoice) {
  const quantities = p.lines.map((l) => received(s, p.id, l.materialId));
  const receiptStatus = quantities.every((q, i) => q === p.lines[i].quantity)
    ? 'Received'
    : quantities.some((q) => q > 0)
      ? 'Partially received'
      : 'Not received';
  return {
    ...totals(invoiceTotal(p), sumAmount(s.supplierPayments.filter((x) => x.purchaseId === p.id))),
    receiptStatus,
  };
}
export function supplierAccount(s: Accounts, id: string, through = '9999-12-31') {
  return totals(
    s.purchases
      .filter((p) => p.supplierId === id && p.date <= through)
      .reduce((n, p) => n + invoiceTotal(p), 0),
    sumAmount(s.supplierPayments.filter((p) => p.supplierId === id && p.date <= through)),
  );
}
export function paymentSummary(payments: readonly ExpensePayment[]) {
  let paid = 0,
    firstPayment = '',
    lastPayment = '';
  for (const payment of payments) {
    if (payment.voided) continue;
    paid += payment.amount;
    if (!firstPayment || payment.date < firstPayment) firstPayment = payment.date;
    if (payment.date > lastPayment) lastPayment = payment.date;
  }
  return { paid, firstPayment, lastPayment };
}
export function expensePaymentsFor(s: Accounts, id: string, through = '9999-12-31') {
  return paymentSummary(s.expensePayments.filter((p) => p.expenseId === id && p.date <= through));
}
export const expenseAccount = (s: Accounts, e: Expense) =>
  totals(e.amount, expensePaymentsFor(s, e.id).paid);
export const doctorAccount = (s: Accounts, id: string, through = '9999-12-31') =>
  totals(
    sumAmount(s.earnings.filter((p) => p.doctorId === id && p.date <= through)),
    sumAmount(s.doctorPayments.filter((p) => p.doctorId === id && p.date <= through)),
  );
export const outstandingDoctorBalance = (s: ClinicData) =>
  s.staff.reduce((n, d) => n + Math.max(0, doctorAccount(s, d.id).balance), 0);
export const procedureRef = (planId: string, index: number) =>
  planId + '-' + String(index + 1).padStart(2, '0');
export const stockValue = (item: StockItem) => item.valueFils ?? item.onHand * item.unitCost;
export function consumption(item: StockItem, start = '', end = '9999-12-31') {
  const rows = item.movements.filter((m) => m.delta < 0 && m.date >= start && m.date <= end);
  return {
    units: rows.reduce((n, m) => n - m.delta, 0),
    cost: rows.reduce((n, m) => n + (m.cost ?? -m.delta * item.unitCost), 0),
  };
}
export function financialSummary(s: ClinicData) {
  const collections = s.invoices.flatMap((i) => i.payments);
  const patient = sumAmount(collections.filter((p) => p.payer === 'Patient')),
    insurer = sumAmount(collections.filter((p) => p.payer === 'Insurer'));
  const supplierPaid = sumAmount(s.supplierPayments),
    doctorPaid = sumAmount(s.doctorPayments),
    expensesPaid = paymentSummary(s.expensePayments).paid;
  const operating = sumAmount(s.expenses),
    earned = sumAmount(s.earnings),
    lab = labTotals(s.labOrders);
  const consumed = s.inventory.reduce((n, i) => n + consumption(i).cost, 0);
  const revenue = s.invoices.reduce((n, i) => n + netInvoiceTotal(i), 0);
  return {
    patient,
    insurer,
    revenue,
    operating,
    consumed,
    earned,
    lab,
    supplierPaid,
    doctorPaid,
    expensesPaid,
    suppliers: s.purchases.reduce((n, p) => n + invoiceTotal(p), 0) - supplierPaid,
    doctors: outstandingDoctorBalance(s),
    unpaidExpenses: operating - expensesPaid,
    inflows: patient + insurer,
    outflows: supplierPaid + doctorPaid + expensesPaid + lab.paid,
    result: revenue - operating - consumed - earned - lab.cost,
  };
}
