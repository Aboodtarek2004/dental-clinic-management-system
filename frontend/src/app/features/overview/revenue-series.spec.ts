import { createDemo } from '../../core/seed';
import { shiftDay } from '../../core/date';
import { DailyReceipts, receiptsByDay, revenueSeries } from './revenue-series';

describe('dashboard revenue', () => {
  const day = '2026-11-21';
  const invoices = createDemo(day).invoices;
  it('orders receipts and totals actual payments including multiple payments on an invoice', () => {
    const invoice = invoices[0];
    const previous = { ...invoice.payments[0], id: 'RC-9', amount: 1250 };
    const later = { ...previous, id: 'RC-101', amount: 3000 };
    const data = receiptsByDay([{ ...invoice, payments: [later, previous] }]);
    expect(data.get(day)?.amount).toBe(4250);
    const series = revenueSeries(day, 'day', data);
    expect(series.points.map((point) => [point.key, point.total])).toEqual([
      ['RC-9', 1250],
      ['RC-101', 4250],
    ]);
    expect(series.total).toBe(4250);
  });
  it('includes only the chosen period through the selected day and carries receipts across empty dates', () => {
    const totals = new Map<string, DailyReceipts>([
      ['2026-10-31', { amount: 100, payments: [] }],
      ['2026-11-01', { amount: 200, payments: [] }],
      ['2026-11-20', { amount: 350, payments: [] }],
      [shiftDay(day, 1), { amount: 9999, payments: [] }],
    ]);
    const month = revenueSeries(day, 'month', totals);
    expect(month.total).toBe(550);
    expect(month.points[1].total).toBe(200);
    expect(revenueSeries(day, 'week', totals).total).toBe(350);
  });
  it('handles a single receipt and an empty day without inventing a trend', () => {
    const receipts = receiptsByDay([invoices[0]]);
    expect(revenueSeries(day, 'day', receipts).points[0].x).toBe(50);
    expect(revenueSeries(shiftDay(day, 1), 'day', receipts).points).toEqual([]);
    expect(revenueSeries(day, 'week', new Map()).total).toBe(0);
  });
});
