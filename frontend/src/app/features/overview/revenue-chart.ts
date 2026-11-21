import { Component, computed, inject, input, signal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { DailyReceipts, RevenuePeriod, revenueSeries } from './revenue-series';

@Component({
  selector: 'app-revenue-chart',
  templateUrl: './revenue-chart.html',
  styleUrl: './revenue-chart.css',
})
export class RevenueChart {
  readonly i18n = inject(LanguageService);
  readonly date = input.required<string>();
  readonly receipts = input.required<ReadonlyMap<string, DailyReceipts>>();
  readonly period = signal<RevenuePeriod>('day');
  readonly series = computed(() => revenueSeries(this.date(), this.period(), this.receipts()));
  setPeriod(value: string): void {
    if (value === 'day' || value === 'week' || value === 'month') this.period.set(value);
  }
  pointLabel(key: string): string {
    return this.period() === 'day' ? key : this.i18n.date(key, 'dayMonth');
  }
}
