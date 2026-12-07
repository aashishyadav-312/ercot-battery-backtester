// Price statistics for Markets > Prices. Pure functions of a price series, so each can be checked by hand on a small series.
// Everything reads US/Central local time (operating days), like the solver does. NaN marks a missing price and is skipped.
import { centralHour, type PriceFile, type Series } from '../../custom/prices';
import { CLIP_PERCENTILE, CURVE_EXACT_POINTS, CURVE_THINNED_POINTS, HIGH_PERCENTILE, HIGH_PRICE_LEVELS, LOW_PERCENTILE } from './config';

/** A price series with the local month, hour and day of each interval worked out once. */
export interface Grid {
  startMs: number;
  stepMs: number;
  price: Float64Array;
  /** 0 to 11. */
  month: Uint8Array;
  /** 0 to 23. */
  hour: Uint8Array;
  /** Index into `dates`. */
  day: Uint16Array;
  /** Local dates, YYYY-MM-DD, in order. */
  dates: string[];
  /** The intervals inside the scenario's date range: lo (included) to hi (excluded). */
  lo: number;
  hi: number;
}

/** Work out the local calendar for each interval. `from` and `to` (local dates, both included) keep only that range. */
export function gridOf(s: Series, from?: string, to?: string): Grid {
  const n = s.price.length;
  const month = new Uint8Array(n);
  const hour = new Uint8Array(n);
  const day = new Uint16Array(n);
  const dates: string[] = [];
  let lo = n;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    const c = centralHour(s.startMs + i * s.stepMs);
    if (dates[dates.length - 1] !== c.date) dates.push(c.date);
    month[i] = c.month - 1;
    hour[i] = c.hour;
    day[i] = dates.length - 1;
    if ((!from || c.date >= from) && (!to || c.date <= to)) {
      if (i < lo) lo = i;
      hi = i + 1;
    }
  }
  if (lo > hi) lo = hi;
  return { startMs: s.startMs, stepMs: s.stepMs, price: s.price, month, hour, day, dates, lo, hi };
}

/** The real-time and day-ahead grids of a price file, limited to a date range. */
export function gridsOf(f: PriceFile, from?: string, to?: string) {
  return { rt: gridOf(f.rt, from, to), da: gridOf(f.da, from, to) };
}

/** Prices inside the range, without the missing ones. */
export function valuesOf(g: Grid): number[] {
  const out: number[] = [];
  for (let i = g.lo; i < g.hi; i++) if (!Number.isNaN(g.price[i])) out.push(g.price[i]);
  return out;
}

export const mean = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return xs.length ? s / xs.length : NaN;
};

/** The p-th percentile (0 to 100) of an ascending list, by linear interpolation between ranks (numpy's default). */
export function percentileSorted(sorted: ArrayLike<number>, p: number): number {
  const n = sorted.length;
  if (!n) return NaN;
  const r = (p / 100) * (n - 1);
  const i = Math.floor(r);
  const j = Math.min(n - 1, i + 1);
  return sorted[i] + (sorted[j] - sorted[i]) * (r - i);
}

const ascending = (xs: number[]) => Float64Array.from(xs).sort();

// ------------------------------------------------------------ 1. KPI row

export interface Kpis {
  mean: number;
  median: number;
  p5: number;
  p95: number;
  /** Share of intervals below $0, 0 to 1. */
  negShare: number;
  /** Mean over days of (mean of the highest N hours minus mean of the lowest N hours), $/MWh. */
  meanSpread: number;
  intervals: number;
  days: number;
}

export function kpis(rt: Grid, durationH: number): Kpis {
  const v = ascending(valuesOf(rt));
  const spreads = dailySpreads(rt, durationH);
  let neg = 0;
  for (const x of v) if (x < 0) neg++;
  return {
    mean: mean(v),
    median: percentileSorted(v, 50),
    p5: percentileSorted(v, LOW_PERCENTILE),
    p95: percentileSorted(v, HIGH_PERCENTILE),
    negShare: v.length ? neg / v.length : NaN,
    meanSpread: mean(spreads.map((s) => s.spread)),
    intervals: v.length,
    days: spreads.length,
  };
}

// ------------------------------------------------------------ 2. hour by month heatmap

/** Twelve rows (January first) of 24 hourly means. `null` where no interval exists. */
export type HourMonth = (number | null)[][];

interface Accum { sum: number[][]; n: number[][] }
const accum = (): Accum => ({ sum: Array.from({ length: 12 }, () => new Array<number>(24).fill(0)), n: Array.from({ length: 12 }, () => new Array<number>(24).fill(0)) });
const finish = ({ sum, n }: Accum): HourMonth => sum.map((row, m) => row.map((s, h) => (n[m][h] ? s / n[m][h] : null)));

/** Average price by local month and hour of day. */
export function hourByMonth(g: Grid): HourMonth {
  const a = accum();
  for (let i = g.lo; i < g.hi; i++) {
    const p = g.price[i];
    if (Number.isNaN(p)) continue;
    a.sum[g.month[i]][g.hour[i]] += p;
    a.n[g.month[i]][g.hour[i]]++;
  }
  return finish(a);
}

/** Index in `b` of the interval that holds time `t`: the same index for equal grids, the containing interval for a coarser one. */
export function indexIn(b: Grid, t: number): number {
  return Math.floor((t - b.startMs) / b.stepMs);
}

/** Calls `fn` for every interval of `a` in range that has a price in both series. */
function forEachPair(a: Grid, b: Grid, fn: (diff: number, i: number, pa: number, pb: number) => void) {
  for (let i = a.lo; i < a.hi; i++) {
    const j = indexIn(b, a.startMs + i * a.stepMs);
    if (j < 0 || j >= b.price.length) continue;
    const pa = a.price[i];
    const pb = b.price[j];
    if (Number.isNaN(pa) || Number.isNaN(pb)) continue;
    fn(pa - pb, i, pa, pb);
  }
}

/** Each interval of `a` minus `b` at the same moment, averaged by month and hour. Intervals with no match or a gap are skipped. */
export function differenceByMonth(a: Grid, b: Grid): HourMonth {
  const m = accum();
  forEachPair(a, b, (d, i) => {
    m.sum[a.month[i]][a.hour[i]] += d;
    m.n[a.month[i]][a.hour[i]]++;
  });
  return finish(m);
}

export type HeatMode = 'rt' | 'da' | 'diff';

/** The heatmap for a switch: real-time, day-ahead, or real-time minus day-ahead. */
export function heatmap(rt: Grid, da: Grid, mode: HeatMode): HourMonth {
  return mode === 'rt' ? hourByMonth(rt) : mode === 'da' ? hourByMonth(da) : differenceByMonth(rt, da);
}

// ------------------------------------------------------------ 3. duration curve

export interface DurationCurve {
  /** [share of intervals at or above this price (0 to 100), price]. Highest price first. */
  points: [number, number][];
  max: number;
  /** The price at the clip percentile: the top of the clipped view. */
  clip: number;
  /** For each level in HIGH_PRICE_LEVELS: the share of intervals above it, 0 to 1. */
  above: { level: number; share: number; intervals: number }[];
  intervals: number;
}

export function durationCurve(rt: Grid): DurationCurve {
  const v = ascending(valuesOf(rt));
  const n = v.length;
  const at = (rank: number): [number, number] => [(rank / Math.max(1, n - 1)) * 100, v[n - 1 - rank]];
  const ranks = new Set<number>();
  for (let r = 0; r < Math.min(n, CURVE_EXACT_POINTS); r++) ranks.add(r);
  const stride = Math.max(1, Math.floor(n / CURVE_THINNED_POINTS));
  for (let r = 0; r < n; r += stride) ranks.add(r);
  if (n) ranks.add(n - 1);
  return {
    points: [...ranks].sort((a, b) => a - b).map(at),
    max: n ? v[n - 1] : NaN,
    clip: percentileSorted(v, CLIP_PERCENTILE),
    above: HIGH_PRICE_LEVELS.map((level) => {
      let k = 0;
      for (let i = n - 1; i >= 0 && v[i] > level; i--) k++;
      return { level, share: n ? k / n : NaN, intervals: k };
    }),
    intervals: n,
  };
}

// ------------------------------------------------------------ 4. daily spread

export interface DaySpread { date: string; spread: number }

/**
 * For each local day: the mean of the highest N hours of prices minus the mean of the lowest N hours, $/MWh. N is the battery's
 * duration. It is the most an N-hour battery could capture that day before losses. A day with fewer than 2N hours of prices is skipped.
 */
export function dailySpreads(rt: Grid, durationH: number): DaySpread[] {
  const k = Math.max(1, Math.round((durationH * 3_600_000) / rt.stepMs));
  const out: DaySpread[] = [];
  let i = rt.lo;
  while (i < rt.hi) {
    let j = i;
    while (j < rt.hi && rt.day[j] === rt.day[i]) j++;
    const p: number[] = [];
    for (let x = i; x < j; x++) if (!Number.isNaN(rt.price[x])) p.push(rt.price[x]);
    if (p.length >= 2 * k) {
      const s = ascending(p);
      out.push({ date: rt.dates[rt.day[i]], spread: mean(s.subarray(s.length - k)) - mean(s.subarray(0, k)) });
    }
    i = j;
  }
  return out;
}

export interface Histogram { edges: number[]; counts: number[] }

/** Equal-width bins from the smallest to the largest value; the last bin includes its upper edge. */
export function histogram(values: number[], bins: number): Histogram {
  if (!values.length) return { edges: [], counts: [] };
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const w = (hi - lo) / bins || 1;
  const counts = new Array<number>(bins).fill(0);
  for (const v of values) counts[Math.min(bins - 1, Math.floor((v - lo) / w))]++;
  return { edges: Array.from({ length: bins + 1 }, (_, i) => lo + i * w), counts };
}

// ------------------------------------------------------------ 5. negative prices

/** Hours below $0 in each month, January first. An interval counts for its length. */
export function negativeHoursByMonth(rt: Grid): number[] {
  const out = new Array<number>(12).fill(0);
  const hours = rt.stepMs / 3_600_000;
  for (let i = rt.lo; i < rt.hi; i++) if (rt.price[i] < 0) out[rt.month[i]] += hours;
  return out;
}

// ------------------------------------------------------------ 6. basis

export interface Basis {
  /** Location minus the second location, by month and hour. */
  matrix: HourMonth;
  /** Mean difference in each month, null for a month with no pairs. */
  monthly: (number | null)[];
  /** Pearson correlation of the two series over the intervals both have, or null with fewer than two pairs. */
  correlation: number | null;
  pairs: number;
}

export function basis(a: Grid, b: Grid): Basis {
  const sum = new Array<number>(12).fill(0);
  const n = new Array<number>(12).fill(0);
  let c = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  forEachPair(a, b, (d, i, pa, pb) => {
    sum[a.month[i]] += d;
    n[a.month[i]]++;
    c++;
    sa += pa;
    sb += pb;
    saa += pa * pa;
    sbb += pb * pb;
    sab += pa * pb;
  });
  const cov = sab - (sa * sb) / c;
  const va = saa - (sa * sa) / c;
  const vb = sbb - (sb * sb) / c;
  return {
    matrix: differenceByMonth(a, b),
    monthly: sum.map((s, m) => (n[m] ? s / n[m] : null)),
    correlation: c >= 2 && va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : null,
    pairs: c,
  };
}

/** Smallest and largest filled cell of a matrix, for a colour scale. */
export function matrixRange(m: HourMonth): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const row of m) for (const v of row) if (v != null) { if (v < min) min = v; if (v > max) max = v; }
  return Number.isFinite(min) ? { min, max } : { min: 0, max: 0 };
}
