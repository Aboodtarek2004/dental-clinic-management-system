export type PlotUnit = 'JOD' | 'min' | 'count' | '★';
export interface Datum {
  text: string;
  short?: string;
  values: number[];
  color?: string;
}
export interface Series {
  label: string;
  color: string;
}
export interface Plot {
  title: string;
  unit: PlotUnit;
  kind: 'ring' | 'rank' | 'trend';
  points: Datum[];
  series: Series[];
  note?: string;
  /** A single series with an additive total, displayed on the accent surface. */
  spotlight?: boolean;
}
// CSS references keep the chart mounted, including keyboard focus, when the palette changes.
export const colors = Array.from({ length: 6 }, (_, j) => 'var(--chart-' + (j + 1) + ')');
export const series = (...labels: string[]): Series[] =>
  labels.map((label, i) => ({ label, color: colors[i % colors.length] }));
export function ring(title: string, unit: PlotUnit, points: Datum[], note?: string): Plot {
  // A ring only describes non-negative parts of a whole.
  if (points.some((p) => p.values[0] < 0))
    return { title, unit, points, series: series(title), kind: 'rank', note };
  return {
    title,
    unit,
    kind: 'ring',
    points: points.filter((p) => p.values[0] > 0),
    series: [],
    note,
  };
}
export function axis(points: Datum[], unit: PlotUnit) {
  if (unit === '★') return { top: 5, ticks: [5, 4, 3, 2, 1, 0] };
  const high = points.reduce((v, p) => Math.max(v, ...p.values), 0);
  const target = Math.max(unit === 'JOD' ? 0.001 : 1, high / 4);
  const power = 10 ** Math.floor(Math.log10(target));
  const step =
    ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(
      (f) => f * power >= target && (power > 1 || unit === 'JOD' || Number.isInteger(f)),
    ) ?? 10) * power;
  const interval = unit === 'JOD' ? Math.ceil(step * 1000 - 1e-9) / 1000 : step;
  return { top: interval * 4, ticks: [4, 3, 2, 1, 0].map((n) => interval * n) };
}
export function shares(points: Datum[]) {
  const total = points.reduce((n, p) => n + p.values[0], 0);
  let offset = 0;
  const parts = points.map((p, i) => {
    const fraction = total ? (100 * p.values[0]) / total : 0;
    const gap = points.length > 1 ? Math.min(fraction / 10, 0.7) : 0;
    const part = {
      ...p,
      color: p.color ?? colors[i % colors.length],
      fraction,
      start: offset + gap / 2,
      length: fraction - gap,
    };
    offset += fraction;
    return part;
  });
  return { total, parts };
}

// Zoom only the axis. Never hide a non-zero value or skip a gap inside the active interval.
export function activityRange(points: Datum[]) {
  if (points.length < 12) return points;
  const hasActivity = (p: Datum) => p.values.some((v) => v !== 0);
  const first = points.findIndex(hasActivity);
  if (first < 0) return points;
  let last = points.length - 1;
  while (!hasActivity(points[last])) last--;
  const count = last - first + 1;
  if (count * 2 > points.length) return points;
  const size = Math.max(7, count);
  const start = Math.min(points.length - size, Math.max(0, first - Math.floor((size - count) / 2)));
  return points.slice(start, start + size);
}
