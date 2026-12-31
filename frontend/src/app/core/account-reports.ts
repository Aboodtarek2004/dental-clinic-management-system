import { ClinicData } from './models';
import { categoryNames } from './categories';
import {
  consumption,
  expensePaymentsFor,
  invoiceTotal,
  sumAmount,
  supplierAccount,
} from './accounts';

export const accountReportOptions = [
  { key: 'purchases', title: 'Purchases' },
  { key: 'expenses', title: 'Expenses' },
  { key: 'suppliers', title: 'Supplier accounts' },
  { key: 'earnings', title: 'Doctor earnings' },
  { key: 'payments', title: 'Doctor payments' },
  { key: 'consumption', title: 'Inventory consumption' },
] as const;
export type AccountReportKind = (typeof accountReportOptions)[number]['key'];

export interface ReportSection {
  title: string;
  columns: string[];
  rows: (string | number)[][];
}
export function accountReport(
  kind: AccountReportKind,
  s: ClinicData,
  start: string,
  end: string,
  label: (key: string) => string,
  formatDate: (day: string) => string,
): ReportSection {
  const within = (p: { date: string }) => p.date >= start && p.date <= end;
  const supplier = (id: string) => s.suppliers.find((p) => p.id === id)?.name ?? id;
  const doctor = (id: string) => s.staff.find((p) => p.id === id)?.name ?? id;
  switch (kind) {
    case 'purchases':
      return {
        title: 'Purchases',
        columns: [
          'Invoice',
          'Supplier',
          'Date',
          'Invoice total (JOD)',
          'Paid by period end (JOD)',
          'Closing balance (JOD)',
        ],
        rows: s.purchases.filter(within).map((p) => {
          const total = invoiceTotal(p),
            paid = sumAmount(
              s.supplierPayments.filter((x) => x.purchaseId === p.id && x.date <= end),
            );
          return [
            p.number,
            supplier(p.supplierId),
            formatDate(p.date),
            total / 1000,
            paid / 1000,
            (total - paid) / 1000,
          ];
        }),
      };
    case 'expenses':
      return {
        title: 'Expenses',
        columns: [
          'Expense',
          'Category',
          'Date',
          'Due date',
          'Settlement date',
          'Cost (JOD)',
          'Paid by period end (JOD)',
          'Closing balance (JOD)',
        ],
        rows: s.expenses.filter(within).map((e) => {
          const { paid, lastPayment } = expensePaymentsFor(s, e.id, end);
          return [
            label(e.description),
            Object.hasOwn(categoryNames.expenses, e.category) ? label(e.category) : e.category,
            formatDate(e.date),
            formatDate(e.due),
            paid === e.amount && lastPayment ? formatDate(lastPayment) : '—',
            e.amount / 1000,
            paid / 1000,
            (e.amount - paid) / 1000,
          ];
        }),
      };
    case 'suppliers':
      return {
        title: 'Supplier accounts',
        columns: [
          'Supplier',
          'Invoiced in period (JOD)',
          'Paid in period (JOD)',
          'Closing balance (JOD)',
        ],
        rows: s.suppliers.map((p) => [
          p.name,
          s.purchases
            .filter((x) => x.supplierId === p.id && within(x))
            .reduce((n, i) => n + invoiceTotal(i), 0) / 1000,
          sumAmount(s.supplierPayments.filter((x) => x.supplierId === p.id && within(x))) / 1000,
          supplierAccount(s, p.id, end).balance / 1000,
        ]),
      };
    case 'earnings':
      return {
        title: 'Doctor earnings',
        columns: [
          'Treatment reference',
          'Invoice',
          'Dentist',
          'Date',
          'Entry type',
          'Finalized value (JOD)',
          'Commission percentage',
          'Earning (JOD)',
          'Reason',
        ],
        rows: s.earnings
          .filter(within)
          .map((e) => [
            e.procedureId,
            e.invoiceId ?? '',
            doctor(e.doctorId),
            formatDate(e.date),
            label(e.kind),
            e.value / 1000,
            e.rate,
            e.amount / 1000,
            label(e.reason),
          ]),
      };
    case 'payments':
      return {
        title: 'Doctor payments',
        columns: ['Dentist', 'Date', 'Payment method', 'Reference number', 'Paid in period (JOD)'],
        rows: s.doctorPayments
          .filter(within)
          .map((p) => [
            doctor(p.doctorId),
            formatDate(p.date),
            label(p.method),
            p.reference || p.id,
            p.amount / 1000,
          ]),
      };
    case 'consumption':
      return {
        title: 'Inventory consumption',
        columns: ['Material', 'Units used', 'Cost (JOD)'],
        rows: s.inventory
          .map((i) => ({ name: i.name, ...consumption(i, start, end) }))
          .filter((i) => i.units > 0)
          .map((i) => [i.name, i.units, i.cost / 1000]),
      };
  }
}
