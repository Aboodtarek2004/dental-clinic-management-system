import { signal } from '@angular/core';
import { AccountDateFilter } from './account-period';

describe('Account date filters', () => {
  it('follows the clinic day across leap days and year boundaries', () => {
    const today = signal('2028-02-29');
    const dates = new AccountDateFilter(today);
    dates.period.set('This month');
    expect(dates.range()).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    today.set('2029-01-02');
    dates.period.set('Last month');
    expect(dates.range()).toEqual({ from: '2028-12-01', to: '2028-12-31' });
    dates.period.set('Last 7 days');
    expect(dates.range()).toEqual({ from: '2028-12-27', to: '2029-01-02' });
  });

  it('keeps the other boundary when editing a preset without affecting other screens', () => {
    const today = signal('2026-12-30');
    const expenses = new AccountDateFilter(today);
    const claims = new AccountDateFilter(today);
    expenses.period.set('This month');
    expenses.changeDate('from', '2026-12-15');
    today.set('2027-01-01');
    expect(expenses.period()).toBe('Custom range');
    expect(expenses.includes('2026-12-14')).toBe(false);
    expect(expenses.includes('2026-12-15')).toBe(true);
    expect(expenses.includes('2026-12-31')).toBe(true);
    expect(expenses.includes('2027-01-01')).toBe(false);
    expect(claims.hasBounds()).toBe(false);
    expenses.changeDate('to', '2026-12-14');
    expect(expenses.invalid()).toBe(true);
    expenses.clear();
    expect(expenses.invalid()).toBe(false);
    expect(expenses.range()).toEqual({ from: '', to: '' });
  });
});
