// Data helpers for Markets > Trends. Pure functions of the result files (results/index.json, rtcb.json, context.json), so a test can
// rebuild every figure. They sit beside the Research helpers (data/research.ts) and reuse its row lookup.
import { HUBS } from '../../data/loader';
import { findRow, yearsOf } from '../../data/research';
import type { IndexRun, Rtcb, RtcbRun } from '../../data/types';

export type Basis = 'pf' | 'da';

/** The value in `options` closest to `want` (the first one on a tie). Undefined for an empty list. */
export function nearest(options: number[], want: number): number | undefined {
  let best: number | undefined;
  for (const o of options) if (best === undefined || Math.abs(o - want) < Math.abs(best - want)) best = o;
  return best;
}

/** Battery lengths and degradation costs the result index has rows for, ascending. */
export const durationsIn = (index: IndexRun[]): number[] => [...new Set(index.map((r) => r.duration_h))].sort((a, b) => a - b);
export const degsIn = (index: IndexRun[]): number[] => [...new Set(index.map((r) => r.deg_cost_per_mwh))].sort((a, b) => a - b);

/** Places a chart can be pointed at: the five hubs, then the scenario's own location when it is not one of them. */
export function trendPlaces(location: string): string[] {
  return HUBS.includes(location) ? [...HUBS] : [...HUBS, location];
}

export interface YearSeries {
  years: number[];
  series: { code: string; values: (number | null)[] }[];
  /** Years whose figures are year to date, scaled to a full year. */
  partial: number[];
}

type Pick = (r: IndexRun) => number | null | undefined;

function byYear(index: IndexRun[], codes: string[], durationH: number, deg: number, pick: Pick): YearSeries {
  const years = yearsOf(index);
  const partial = new Set<number>();
  const series = codes.map((code) => ({
    code,
    values: years.map((y) => {
      const row = findRow(index, code, y, durationH, deg);
      if (!row) return null;
      const v = pick(row);
      if (v == null) return null;
      if (row.annualized) partial.add(y);
      return v;
    }),
  }));
  return { years, series, partial: [...partial].sort((a, b) => a - b) };
}

/** Revenue by year for each hub, $/kW-yr, for perfect foresight or the day-ahead plan settled in real time. */
export function revenueByYear(index: IndexRun[], o: { durationH: number; deg: number; basis: Basis; codes?: string[] }): YearSeries {
  return byYear(index, o.codes ?? HUBS, o.durationH, o.deg, (r) => (o.basis === 'pf' ? r.revenue_per_kw_year : r.da_rt_revenue_per_kw_year));
}

export interface RtcbPair {
  days: number;
  pf: { before: number; after: number };
  da: { before: number; after: number };
  /** Day-ahead plan revenue as a share of perfect foresight (0 to 1), before and after. Null when the file has none. */
  capture: { before: number | null; after: number | null };
  /** Change in the capture rate, in percentage points. */
  capturePts: number;
}

/** Before and after RTC+B on matched days for one place and battery. Null when rtcb.json has no such run. */
export function rtcbPair(rtcb: Rtcb, code: string, durationH: number, deg: number): RtcbPair | null {
  const run: RtcbRun | undefined = rtcb.locations[code]?.runs.find((r) => r.duration_h === durationH && r.deg_cost_per_mwh === deg);
  if (!run) return null;
  return {
    days: run.days,
    pf: { before: run.before.pf_revenue_per_kw, after: run.after.pf_revenue_per_kw },
    da: { before: run.before.da_rt_revenue_per_kw, after: run.after.da_rt_revenue_per_kw },
    capture: { before: run.before.capture_rate, after: run.after.capture_rate },
    capturePts: run.change.capture_rate_pts,
  };
}

