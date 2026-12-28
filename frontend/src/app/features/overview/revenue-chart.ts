import { Component, computed, inject, input, signal } from '@angular/core';
import { Plot, series } from '../../ui/charts/plot';
import { TrendPlot } from '../../ui/charts/trend-plot';
import { LanguageService } from '../../core/i18n/language';
import { DailyReceipts, RevenuePeriod, revenueSeries } from './revenue-series';

@Component({
  selector: 'app-revenue-chart',
  imports: [TrendPlot],
  templateUrl: './revenue-chart.html',
  styleUrl: './revenue-chart.css',
})
export class RevenueChart {
  readonly i18n = inject(LanguageService);
  readonly date = input.required<string>();
  readonly receipts = input.required<ReadonlyMap<string, DailyReceipts>>();
  private readonly selection = signal<RevenuePeriod | null>(null);
  readonly period = computed<RevenuePeriod>(() => {
    const choice = this.selection();
    if (choice) return choice;
    // Give quiet days a useful series, keeping the selected interval explicit in the picker.
    return this.receipts().get(this.date())?.amount ? 'day' : 'month';
  });
  readonly series = computed(() => revenueSeries(this.date(), this.period(), this.receipts()));
  setPeriod(value: string): void {
    if (value === 'day' || value === 'week' || value === 'month') this.selection.set(value);
  }
  readonly running = signal(true);
  readonly amountLabel = computed(() =>
    this.i18n.t(this.period() === 'day' ? 'Per receipt' : 'Daily amounts'),
  );
  readonly plot = computed<Plot>(() => {
    const daily = this.period() === 'day';
    return {
      kind: 'trend',
      unit: 'JOD',
      title: this.i18n.label('Collections overview'),
      series: series(this.running() ? this.i18n.t('Running total') : this.amountLabel()),
      points: this.series().points.map((p, j) => ({
        text: daily ? p.key : this.i18n.date(p.key),
        short: daily ? '#' + (j + 1) : p.key.slice(-2),
        values: [(this.running() ? p.total : p.received) / 1000],
      })),
    };
  });
}
