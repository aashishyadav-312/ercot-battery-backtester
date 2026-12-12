// Monthly $/kW values: read from a report file, or built from a year the browser just solved.
import type { DayRow } from '../../custom/runner';
import { isComplete, type YearValues } from './ranges';

export type Dur = 1 | 2 | 4;
export type Strategy = 'plan' | 'pf';

/** The part of `reports/nodes/<CODE>.json` this folder reads (docs/PLAN_V7.md, "Data files Step 2 publishes"). */
export interface RangeReport {
  code: string;
  kind?: 'node' | 'hub' | 'zone' | string;
  hub?: string;
  through?: string;
  years: Record<string, Partial<Record<'1' | '2' | '4', { pf: (number | null)[]; plan: (number | null)[] }>>>;
  /** The range as the file computed it, per duration. */
  range?: Partial<Record<'1' | '2' | '4', { pf: number[] | null; plan: number[] | null; years: number[]; months: number } | null>>;
}

/** Monthly values for one duration and strategy, one entry per year on file that has them. */
export function valuesFromReport(report: RangeReport, dur: Dur, strategy: Strategy): YearValues {
  const out: YearValues = {};
  for (const [year, byDur] of Object.entries(report.years ?? {})) {
    const m = byDur?.[String(dur) as '1' | '2' | '4']?.[strategy];
    if (Array.isArray(m) && m.length === 12 && m.some((v) => typeof v === 'number')) out[year] = m;
  }
  return out;
}

/** Years on file for this duration (any strategy), ascending. */
export function reportYears(report: RangeReport, dur: Dur): number[] {
  const a = Object.keys(valuesFromReport(report, dur, 'pf'));
  const b = Object.keys(valuesFromReport(report, dur, 'plan'));
  return [...new Set([...a, ...b])].map(Number).sort((x, y) => x - y);
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * $/kW per calendar month from solved days. A month is null unless 90% of its days were solved (for the plan: days the plan did
 * not skip). Revenue is net of the degradation cost, as in the report files.
 */
export function monthlyFromDays(days: DayRow[], year: number, strategy: Strategy, powerMw: number): (number | null)[] {
  const kw = powerMw * 1000;
  const sum = new Array<number>(12).fill(0);
  const n = new Array<number>(12).fill(0);
  for (const d of days) {
    if (Number(d.date.slice(0, 4)) !== year) continue;
    const m = Number(d.date.slice(5, 7)) - 1;
    const v = strategy === 'pf' ? d.revenue : d.daRtRevenue;
    if (v === null) continue;
    sum[m] += v;
    n[m] += 1;
  }
  return sum.map((s, m) => (isComplete(n[m], daysIn(year, m + 1)) ? s / kw : null));
}
