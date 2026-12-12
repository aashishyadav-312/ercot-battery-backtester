// The range: month-block resampling, exactly as docs/PLAN_V7.md defines it. Python (model/ranges.py) reproduces the same bytes.
import { COMPLETE_SHARE, DRAWS, MIN_MULTI_MONTHS, SEED } from './config';

/** mulberry32, as written in the plan. */
export function mulberry32(a: number): () => number {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Monthly $/kW by year (key = year as text), 12 entries each, null for a month that is not complete. */
export type YearValues = Record<string, (number | null)[]>;

export interface RangeResult {
  /** P90 (downside), P50 and P10 (upside), $/kW-yr, rounded to 2 decimals. */
  p90: number;
  p50: number;
  p10: number;
  /** Every resampled year, ascending. */
  totals: Float64Array;
  /** Years that had at least one complete month, ascending. */
  years: number[];
  /** Month-years that entered the range (complete months). */
  months: number;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Years with a complete value for each calendar month (index 0 is January), ascending. */
export function yearsByMonth(values: YearValues): number[][] {
  const years = Object.keys(values).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  return Array.from({ length: 12 }, (_, m) => years.filter((y) => typeof values[String(y)]?.[m] === 'number' && Number.isFinite(values[String(y)][m] as number)));
}

/**
 * Month-block resampling: for each of `n` synthetic years, every calendar month is taken from a random year that has that month
 * complete, and the twelve months are added. Null (not enough history) when a month has no year at all, or when fewer than six
 * months have two or more years.
 */
export function monthBlockRange(values: YearValues, n = DRAWS, seed = SEED): RangeResult | null {
  const by = yearsByMonth(values);
  if (by.some((y) => y.length === 0)) return null;
  if (by.filter((y) => y.length >= 2).length < MIN_MULTI_MONTHS) return null;
  const rand = mulberry32(seed);
  const totals = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let m = 0; m < 12; m++) {
      const pool = by[m];
      sum += values[String(pool[Math.floor(rand() * pool.length)])][m] as number;
    }
    totals[i] = sum;
  }
  totals.sort();
  const q = (p: number) => totals[Math.ceil(p * n) - 1];
  const used = new Set<number>();
  let months = 0;
  by.forEach((y) => { months += y.length; y.forEach((v) => used.add(v)); });
  return { p90: round2(q(0.1)), p50: round2(q(0.5)), p10: round2(q(0.9)), totals, years: [...used].sort((a, b) => a - b), months };
}

/** The value of dot `i` of `dots`: the middle of the i-th 100th of the sorted resampled years. */
export function dotValues(totals: Float64Array, dots: number): number[] {
  const n = totals.length;
  return Array.from({ length: dots }, (_, i) => totals[Math.min(n - 1, Math.floor(((i + 0.5) * n) / dots))]);
}

/** Share of a calendar month's days that were solved, as one rule for every strategy. */
export const isComplete = (solved: number, daysInMonth: number) => daysInMonth > 0 && solved / daysInMonth >= COMPLETE_SHARE;
