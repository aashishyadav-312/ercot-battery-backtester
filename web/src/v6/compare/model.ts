// Compare (v6 Step 8): up to three other scenarios beside the main one, as `cmp` in the address. Pure functions: the entries,
// the run each one asks for, the table rows and the lines of the two overlay charts. The page (CompareSection.tsx) draws them.
import { fmtDate, num, pct, usd } from '../../data/format';
import { locName } from '../../data/site';
import { monthlyBars } from '../../data/studio';
import type { Run } from '../../data/types';
import { TERMS } from '../../copy/terms';
import { fitRange, toParams, type Coverage, type CustomForm } from '../../custom/params';
import type { CustomParams } from '../../custom/runner';
import { MAX_COMPARE, type CompareEntry } from '../scenario/scenario';
import { OWN_CODE, OWN_LABEL } from '../prices/own';

export { MAX_COMPARE, type CompareEntry };

export const entryKey = (e: CompareEntry) => `${e.location}:${e.year}:${e.durationH}`;
export const mainEntry = (f: CustomForm): CompareEntry => ({ location: f.location, year: Number(f.startDate.slice(0, 4)), durationH: f.durationH });
export const entryLabel = (e: CompareEntry) => `${e.location === OWN_CODE ? OWN_LABEL : locName(e.location)} · ${e.year} · ${num(e.durationH, e.durationH % 1 ? 1 : 0)} h`;

/** Why the current scenario cannot be added, or null when it can. */
export function cannotAdd(list: CompareEntry[], f: CustomForm): string | null {
  if (f.location === OWN_CODE) return 'My prices stay in this tab, so they cannot be kept in a link to compare.';
  if (list.length >= MAX_COMPARE) return `Compare holds ${MAX_COMPARE} other scenarios. Remove one first.`;
  const k = entryKey(mainEntry(f));
  if (list.some((e) => entryKey(e) === k)) return 'This scenario is already in the comparison.';
  return null;
}

export const addEntry = (list: CompareEntry[], f: CustomForm): CompareEntry[] => (cannotAdd(list, f) ? list : [...list, mainEntry(f)]);
export const removeEntry = (list: CompareEntry[], i: number): CompareEntry[] => list.filter((_, n) => n !== i);

/** Make entry `i` the main scenario: the old main takes its place in the list, so nothing is lost. */
export function swapMain(list: CompareEntry[], i: number, f: CustomForm): { list: CompareEntry[]; main: CompareEntry } {
  const main = list[i];
  const next = list.map((e, n) => (n === i ? mainEntry(f) : e));
  return { list: next, main };
}

/** The inputs of the main scenario with this entry's place, year and duration. Every other input is shared. */
export function entryForm(f: CustomForm, e: CompareEntry, coverage: Coverage[]): CustomForm | null {
  const c = coverage.find((x) => x.location === e.location && x.year === e.year);
  if (!c) return null;
  // The same year as the main scenario follows its dates (a summer run compares with a summer run); another year is whole.
  const range = e.year === Number(f.startDate.slice(0, 4)) ? fitRange(e.location, f.startDate, f.endDate, coverage) : { startDate: c.first, endDate: c.last };
  return { ...f, location: e.location, durationH: e.durationH, ...range };
}

export function entryParams(f: CustomForm, e: CompareEntry, coverage: Coverage[], power: number): CustomParams | null {
  const ef = entryForm(f, e, coverage);
  return ef ? toParams({ ...ef, powerMw: power }) : null;
}

/* ------------------------------------------------------------------ table */

export interface CompareRow {
  id: 'pf' | 'da' | 'kept' | 'cycles' | 'top10' | 'spread';
  label: string;
  value: (run: Run) => string;
  /** The same figure as a number, for the CSV. */
  raw: (run: Run) => number | null;
}

export const COMPARE_ROWS: CompareRow[] = [
  { id: 'pf', label: `${TERMS.perfectForesight.label}, ${TERMS.revenueUnit.label}`, value: (r) => usd(r.metrics.revenue_per_kw_year, 1), raw: (r) => r.metrics.revenue_per_kw_year },
  { id: 'da', label: `${TERMS.dayAheadPlan.label}, ${TERMS.revenueUnit.label}`, value: (r) => usd(r.metrics.da_rt_revenue_per_kw_year, 1), raw: (r) => r.metrics.da_rt_revenue_per_kw_year ?? null },
  { id: 'kept', label: TERMS.captureRate.label, value: (r) => pct(r.metrics.capture_rate), raw: (r) => r.metrics.capture_rate ?? null },
  { id: 'cycles', label: 'Cycles a year', value: (r) => num(r.metrics.cycles_per_year, 0), raw: (r) => r.metrics.cycles_per_year },
  { id: 'top10', label: TERMS.top10DayShare.label, value: (r) => pct(r.metrics.top10_day_share), raw: (r) => r.metrics.top10_day_share },
  { id: 'spread', label: 'Spread captured, $/MWh', value: (r) => usd(r.metrics.avg_spread_captured, 0), raw: (r) => r.metrics.avg_spread_captured },
];

/** The days a column covers; a part year says its $/kW-yr figures are scaled up to 365 days. */
export const periodText = (run: Run) => `${fmtDate(run.meta.first_day)} to ${fmtDate(run.meta.last_day)}${run.metrics.annualized ? ', annualized' : ''}`;

/* ------------------------------------------------------------------ overlay charts */

/** Day of the year axis shared by every line: month and day of a leap year, so 29 February has a place. */
export const DAY_AXIS: string[] = (() => {
  const out: string[] = [];
  for (let d = 0; d < 366; d++) out.push(new Date(Date.UTC(2024, 0, 1 + d)).toISOString().slice(5, 10));
  return out;
})();

/** Cumulative $/kW by day of the year (null before the run starts, flat after it ends). */
export function cumulativeLine(run: Run): (number | null)[] {
  const at = new Map(run.daily.date.map((d, i) => [d.slice(5), run.daily.revenue[i] / (run.meta.power_mw * 1000)]));
  let c = 0;
  let started = false;
  return DAY_AXIS.map((md) => {
    const v = at.get(md);
    if (v != null) { c += v; started = true; }
    return started ? c : null;
  });
}

/** Perfect-foresight $/kW for each of the 12 months (null where the run has no days). */
export function monthlyLine(run: Run): (number | null)[] {
  const by = new Map(monthlyBars(run, 'pf').map((b) => [b.month, b.value]));
  return Array.from({ length: 12 }, (_, i) => by.get(i + 1) ?? null);
}
