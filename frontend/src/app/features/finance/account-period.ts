import { monthStart, shiftDay, shiftMonth, startOfWeek } from '../../core/date';

export const periods = [
  'All dates',
  'Today',
  'Yesterday',
  'Last 7 days',
  'This week',
  'This month',
  'Last month',
  'Custom range',
] as const;
export type AccountPeriod = (typeof periods)[number];

export function datesFor(period: AccountPeriod, today: string) {
  switch (period) {
    case 'Today':
      return { from: today, to: today };
    case 'Yesterday':
      return { from: shiftDay(today, -1), to: shiftDay(today, -1) };
    case 'Last 7 days':
      return { from: shiftDay(today, -6), to: today };
    case 'This week':
      return { from: startOfWeek(today), to: shiftDay(startOfWeek(today), 6) };
    case 'This month':
      return { from: monthStart(today), to: shiftDay(shiftMonth(today, 1), -1) };
    case 'Last month':
      return { from: shiftMonth(today, -1), to: shiftDay(monthStart(today), -1) };
    default:
      return { from: '', to: '' };
  }
}
