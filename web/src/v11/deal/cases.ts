// Deal maths, part 1: yearly revenue for each case, the share of resampled years that beat a toll, and the starting toll.
// Pure functions in $ per kW of power, real dollars, year-end flows. Index 0 of every series is year 1.
// Conventions (haircut scope, toll tail, augmentation) are listed in finance.json under `model`. Plan: docs/PLAN_V11.md.
import { capacityFactor, revenueInYear, sanitize, type Assumptions } from '../../data/economics';
import { FIN_FIELDS } from '../config/finance';

export type MerchantKey = 'p90' | 'p50' | 'p10';

/** Merchant revenue for years 1..life from a year-one figure: revenue decline and capacity fade applied, no haircut. */
export function merchantSeries(input: Assumptions, yearOne: number): number[] {
  const a = { ...sanitize(input), haircut: 0 };
  return Array.from({ length: a.lifeYears }, (_, i) => revenueInYear(a, yearOne, i + 1) * capacityFactor(a, i + 1));
}

/** The same series with a lender haircut taken off (the P50 case that sizes merchant debt). `haircut` is a fraction. */
export function haircutSeries(series: number[], haircut: number): number[] {
  const keep = 1 - Math.min(1, Math.max(0, haircut));
  return series.map((v) => v * keep);
}

/**
 * Revenue under a toll: the toll, flat, for `termYears`, then `tail` for the rest of the life. `toll` is $ per kW-month.
 * The toll does not fade or decline: it is a fixed payment for the capacity.
 */
export function tolledSeries(tollPerKwMonth: number, termYears: number, tail: number[]): number[] {
  const term = Math.max(0, Math.round(termYears));
  return tail.map((v, i) => (i + 1 <= term ? tollPerKwMonth * 12 : v));
}

/**
 * Share of the resampled years (sorted, $ per kW-yr, the v7 range totals) whose revenue is greater than a year of the toll.
 * A share of resampled past years, not a probability. Null when there are no resampled years.
 */
export function beatShare(totals: ArrayLike<number>, tollPerKwMonth: number): number | null {
  const n = totals.length;
  if (n === 0) return null;
  const limit = tollPerKwMonth * 12;
  let lo = 0;
  let hi = n; // first index with totals[i] > limit
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (totals[mid] > limit) hi = mid;
    else lo = mid + 1;
  }
  return (n - lo) / n;
}

/**
 * The toll the form starts with: the node's P90 (downside) year-one revenue over 12, cut down to the field's step so it never
 * sits above the downside year. A placeholder, not a market price (finance.json toll.price).
 */
export function startingToll(p90YearOne: number): number {
  const { step, min, max } = FIN_FIELDS.tollPrice;
  const v = Math.floor((p90YearOne / 12 + 1e-9) / step) * step;
  return Math.round(Math.min(max, Math.max(min, v)) * 1e6) / 1e6;
}
