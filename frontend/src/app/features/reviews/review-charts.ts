import { Component, computed, inject, input, output } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { PlotCard } from '../../ui/charts/plot-card';
import { colors, ring, series, type Plot } from '../../ui/charts/plot';
import { Icon } from '../../ui/icon';
import { questionLabel, scoreText, type ReviewStats } from './review-models';

@Component({
  selector: 'review-charts',
  imports: [PlotCard, Icon],
  templateUrl: './review-charts.html',
  styleUrl: './review-charts.css',
})
export class ReviewCharts {
  readonly stats = input.required<ReviewStats>();
  readonly doctor = output<string>();
  readonly i = inject(LanguageService);
  readonly label = questionLabel;
  readonly score = scoreText;
  readonly palette = colors;
  readonly comparable = computed(
    () => !this.stats().mixedForms && this.stats().dentists.filter((d) => d.count >= 2).length >= 2,
  );
  readonly mix = computed(() =>
    ring(
      this.i.t('Stars per answer'),
      'count',
      this.stats().distribution.map((count, index) => ({
        text: this.i.t('{n} out of 5', { n: index + 1 }),
        values: [count],
        color: colors[4 - index],
      })),
      this.i.t('Skipped questions are excluded.'),
    ),
  );
  readonly trend = computed<Plot>(() => ({
    title: this.i.t('Satisfaction over time'),
    kind: 'trend',
    unit: '★',
    series: series(this.i.t('Average rating')),
    note: this.i.t('Session dates with reviews only. Each point is the mean of session scores.'),
    points: this.stats().trend.map((p) => ({
      text: this.i.date(p.date) + ' · ' + this.i.t('{n} reviews', { n: p.count }),
      short: this.i.date(p.date, 'dayMonth'),
      values: [Number(p.average.toFixed(2))],
    })),
  }));
}
