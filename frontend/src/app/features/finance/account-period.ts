import { computed, signal, type Signal } from '@angular/core';
import { monthStart, shiftDay, shiftMonth, startOfWeek } from '../../core/date';

const periods = [
  'All dates',
  'Today',
  'Yesterday',
  'Last 7 days',
  'This week',
  'This month',
  'Last month',
  'Custom range',
] as const;
type AccountPeriod = (typeof periods)[number];

function datesFor(period: AccountPeriod, today: string) {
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

/** Each screen keeps its own selection. Presets follow the clinic's current day. */
export class AccountDateFilter {
  readonly options = periods;
  readonly period = signal<AccountPeriod>('All dates');
  private readonly custom = signal({ from: '', to: '' });
  readonly range = computed(() =>
    this.period() === 'Custom range' ? this.custom() : datesFor(this.period(), this.today()),
  );
  readonly invalid = computed(() => {
    const { from, to } = this.range();
    return !!(from && to && from > to);
  });
  readonly hasBounds = computed(() => !!(this.range().from || this.range().to));

  constructor(private readonly today: Signal<string>) {}

  includes(day: string) {
    const { from, to } = this.range();
    return (!from || day >= from) && (!to || day <= to);
  }

  changeDate(key: 'from' | 'to', value: string) {
    // Keep the opposite boundary when switching from a preset.
    this.custom.set({ ...this.range(), [key]: value });
    this.period.set('Custom range');
  }

  clear() {
    this.period.set('All dates');
    this.custom.set({ from: '', to: '' });
  }
}
