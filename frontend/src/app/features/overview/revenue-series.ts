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
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(1, total / 4)));
  const step = ([1, 2, 5, 10].find((factor) => factor * magnitude >= total / 4) ?? 10) * magnitude;
  const ceiling = 4 * step;
  let collected = 0;
  const points = buckets.map((bucket, index) => {
    collected += bucket.amount;
    return {
      key: bucket.key,
      received: bucket.amount,
      total: collected,
      x: buckets.length === 1 ? 50 : (100 * index) / (buckets.length - 1),
      y: 100 - (100 * collected) / ceiling,
    };
  });
  const line = points.map((p, index) => (index ? 'L' : 'M') + p.x + ' ' + p.y).join(' ');
  const ticks = [ceiling, step * 3, step * 2, step, 0];
  const last = points.length - 1;
  const labels = points.filter(
    (_, index) =>
      points.length <= 5 ||
      index === 0 ||
      index === Math.round(last / 3) ||
      index === Math.round((2 * last) / 3) ||
      index === last,
  );
  return { start, total, points, line, ticks, labels };
}
