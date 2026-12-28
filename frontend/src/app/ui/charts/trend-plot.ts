import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { axis, Datum, Plot } from './plot';

let nextGradient = 0;

// Uniform dates. A local extremum has a horizontal tangent, keeping the curve
// inside the range of each pair of observations (especially days with zero activity).
export function trendLine(ys: number[], step: number) {
  const slopes = ys.map((y, j) => {
    if (j === 0) return (ys[1] ?? y) - y;
    const before = y - ys[j - 1];
    if (j === ys.length - 1) return before;
    const after = ys[j + 1] - y;
    return before * after > 0 ? (2 * before * after) / (before + after) : 0;
  });
  return ys
    .map((y, j) => {
      const x = (j + 0.5) * step;
      if (!j) return 'M' + x + ' ' + y;
      const left = [x - (2 * step) / 3, ys[j - 1] + slopes[j - 1] / 3];
      const right = [x - step / 3, y - slopes[j] / 3];
      return 'C' + [...left, ...right, x, y].join(' ');
    })
    .join(' ');
}

@Component({
  selector: 'trend-plot',
  templateUrl: './trend-plot.html',
  styleUrl: './trend-plot.css',
})
export class TrendPlot {
  readonly i = inject(LanguageService);
  readonly gradient = 'plot-fade-' + nextGradient++;
  readonly plot = input.required<Plot>();
  readonly line = input(false);
  readonly active = linkedSignal({ source: this.plot, computation: (): number => -1 });
  readonly scale = computed(() => axis(this.plot().points, this.plot().unit));
  readonly coords = computed(() => {
    const { points, series } = this.plot();
    const step = 100 / Math.max(1, points.length);
    const at = (i: number) => (i + 0.5) * step;
    const paths = series.map((s, k) => ({
      ...s,
      d: trendLine(
        points.map((p) => this.y(p.values[k])),
        step,
      ),
    }));
    const visible =
      points.length <= 7 ||
      (points.length <= 10 && points.every((p) => (p.short ?? p.text).length <= 2))
        ? points.map((_, j) => j)
        : Array.from({ length: 6 }, (_, j) => Math.round((j * (points.length - 1)) / 5));
    return { paths, visible, points: points.map((p, j) => ({ ...p, x: at(j) })) };
  });
  y(value: number) {
    return 100 - (100 * value) / this.scale().top;
  }
  label(p: Datum) {
    return [
      p.text,
      ...this.plot().series.map((s, k) => s.label + ' ' + this.i.number(p.values[k])),
    ].join(' · ');
  }
}
