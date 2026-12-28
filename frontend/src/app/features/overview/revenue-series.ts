import { monthStart, shiftDay, startOfWeek } from '../../core/date';
import type { Invoice, Payment } from '../../core/models';

export interface DailyReceipts {
  amount: number;
  payments: Payment[];
}
export type RevenuePeriod = 'day' | 'week' | 'month';

export function receiptsByDay(invoices: readonly Invoice[]): Map<string, DailyReceipts> {
  const totals = new Map<string, DailyReceipts>();
  for (const invoice of invoices) {
    for (const payment of invoice.payments) {
      const day = totals.get(payment.date) ?? { amount: 0, payments: [] };
      day.amount += payment.amount;
      day.payments.push(payment);
      totals.set(payment.date, day);
    }
  }
  return totals;
}

interface Bucket {
  key: string;
  amount: number;
}
const receiptOrder = new Intl.Collator('en', { numeric: true });

export function revenueSeries(
  end: string,
  period: RevenuePeriod,
  receipts: ReadonlyMap<string, DailyReceipts>,
) {
  let start = end;
  let buckets: Bucket[] = [];
  if (period === 'day') {
    buckets = (receipts.get(end)?.payments ?? [])
      .map((payment) => ({ key: payment.id, amount: payment.amount }))
      .sort((a, b) => receiptOrder.compare(a.key, b.key));
  } else {
    start = period === 'week' ? startOfWeek(end) : monthStart(end);
    for (let date = start; date <= end; date = shiftDay(date, 1)) {
      buckets.push({ key: date, amount: receipts.get(date)?.amount ?? 0 });
    }
  }
  const total = buckets.reduce((sum, b) => sum + b.amount, 0);
  let collected = 0;
  const points = buckets.map((bucket, index) => {
    collected += bucket.amount;
    return {
      key: bucket.key,
      received: bucket.amount,
      total: collected,
      x: buckets.length === 1 ? 50 : (100 * index) / (buckets.length - 1),
    };
  });
  return { start, total, points };
}
