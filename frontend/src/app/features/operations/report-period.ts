import { monthStart, shiftDay, shiftMonth, startOfWeek } from '../../core/date';
import { ReportRange } from '../../core/clinic-reports';

export const periods = ['Day', 'Week', 'Month', 'Year'] as const;
export type Period = (typeof periods)[number];

export function reportRange(day: string, period: Period): ReportRange {
  switch (period) {
    case 'Day':
      return { start: day, end: day };
    case 'Week': {
      const start = startOfWeek(day);
      return { start, end: shiftDay(start, 6) };
    }
    case 'Month':
      return { start: monthStart(day), end: shiftDay(shiftMonth(day, 1), -1) };
    case 'Year':
      return { start: day.slice(0, 4) + '-01-01', end: day.slice(0, 4) + '-12-31' };
  }
}
export function movePeriod(day: string, period: Period, step: number) {
  return period === 'Day' || period === 'Week'
    ? shiftDay(day, (period === 'Day' ? 1 : 7) * step)
    : shiftMonth(day, (period === 'Month' ? 1 : 12) * step);
}
// Compare logged activity through the same calendar day, capping at shorter months.
export function comparableRange(previous: ReportRange, period: Period, today: string): ReportRange {
  let end = previous.end;
  if (period === 'Week') end = shiftDay(today, -7);
  if (period === 'Month') end = previous.start.slice(0, 8) + today.slice(-2);
  if (period === 'Year') {
    end = previous.start.slice(0, 4) + today.slice(4);
    if (end.endsWith('02-29')) end = shiftDay(previous.start, 58);
  }
  return { start: previous.start, end: end > previous.end ? previous.end : end };
}
export function timeKeys({ start, end }: ReportRange, period: Period) {
  const dates: string[] = [];
  if (period === 'Year') return Array.from({ length: 12 }, (_, n) => shiftMonth(start, n));
  for (let day = start; day <= end && dates.length < 31; day = shiftDay(day, 1)) dates.push(day);
  return dates;
}
