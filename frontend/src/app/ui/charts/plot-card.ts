import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../icon';
import { Plot, shares, activityRange } from './plot';
import { TrendPlot } from './trend-plot';

@Component({
  selector: 'plot-card',
  imports: [Icon, TrendPlot],
  templateUrl: './plot-card.html',
  styleUrl: './plot-card.css',
})
export class PlotCard {
  readonly i = inject(LanguageService);
  readonly plot = input.required<Plot>();
  readonly line = linkedSignal(
    () => this.plot().kind === 'trend' && this.plot().series.length === 1,
  );
  readonly range = computed(() => {
    const c = this.plot();
    if (c.kind !== 'trend') return null;
    const points = activityRange(c.points);
    return points === c.points ? null : { ...c, points };
  });
  readonly zoom = linkedSignal({ source: this.plot, computation: (): boolean => true });
  readonly total = computed(() => this.plot().points.reduce((sum, p) => sum + p.values[0], 0));
  readonly chosen = linkedSignal({ source: this.plot, computation: (): number => -1 });
  readonly ring = computed(() => shares(this.plot().points));
  readonly domain = computed(() => {
    let min = 0,
      max = 0;
    for (const p of this.plot().points) {
      min = Math.min(min, ...p.values);
      max = Math.max(max, ...p.values);
    }
    return { length: max - min, zero: (100 * -min) / (max - min || 1) };
  });
  readonly abs = Math.abs;
  readonly max = Math.max;
  readonly min = Math.min;
}
