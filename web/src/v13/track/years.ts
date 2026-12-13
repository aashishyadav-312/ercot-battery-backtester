// Data helper for "How past years compare" on Market > Track record (moved from Market > Trends in v13). A pure function of the result
// index (results/index.json), so a test can rebuild every figure. It reuses the Research row lookup (data/research.ts).
import { HUBS } from '../../data/loader';
import { findRow, yearsOf } from '../../data/research';
import type { IndexRun } from '../../data/types';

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

export interface YearSeries {
  years: number[];
  series: { code: string; values: (number | null)[] }[];
  /** Years whose figures are year to date, scaled to a full year. */
  partial: number[];
  /** For each partial year, the last day its runs reach (the latest across the series), so the chart can say where the year stops. */
  through: Record<number, string>;
}

type Pick = (r: IndexRun) => number | null | undefined;

function byYear(index: IndexRun[], codes: string[], durationH: number, deg: number, pick: Pick): YearSeries {
  const years = yearsOf(index);
  const partial = new Set<number>();
  const through: Record<number, string> = {};
  const series = codes.map((code) => ({
    code,
    values: years.map((y) => {
      const row = findRow(index, code, y, durationH, deg);
      if (!row) return null;
      const v = pick(row);
      if (v == null) return null;
      if (row.annualized) {
        partial.add(y);
        if (row.last_day && !(through[y] >= row.last_day)) through[y] = row.last_day;
      }
      return v;
    }),
  }));
  return { years, series, partial: [...partial].sort((a, b) => a - b), through };
}

/** Revenue by year for each hub, $/kW-yr, for perfect foresight or the day-ahead plan settled in real time. */
export function revenueByYear(index: IndexRun[], o: { durationH: number; deg: number; basis: Basis; codes?: string[] }): YearSeries {
  return byYear(index, o.codes ?? HUBS, o.durationH, o.deg, (r) => (o.basis === 'pf' ? r.revenue_per_kw_year : r.da_rt_revenue_per_kw_year));
}
