// What the Nodes map, the screener and Home say about each node, computed in the browser from the all-node files already loaded
// (no new data file). Definitions are the ones in docs/PLAN_V7.md: premium over hub, percentile, "Top X%", the P90 / P50 / P10 range.
// The range itself comes from the month-block resampler in `v7/range/ranges.ts`, passed in as `RangeFn`, so this file is plain arithmetic.
import type { NodeRec, NodesFile } from '../../data/types';
import { inTopQuarter, percentiles } from './rank';

export interface YearFile { year: number; file: NodesFile }

/** Months with every day solved (from the file; a file written without the list is a full year). */
export const monthsComplete = (f: NodesFile): boolean[] => {
  const m = f.meta.monthsComplete;
  return Array.isArray(m) && m.length === 12 ? m.map(Boolean) : Array.from({ length: 12 }, () => true);
};

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

// ------------------------------------------------------------ premium over hub

export interface PremiumPoint { year: number; month: number; value: number }

/**
 * A node's premium over its hub by month, $/kW: node perfect-foresight revenue minus its hub's in the same file and month.
 * Only months that are complete in the file and present for both. Oldest first. Empty for a node with no hub in the file.
 */
export function premiumSeries(files: readonly YearFile[], code: string): PremiumPoint[] {
  const out: PremiumPoint[] = [];
  for (const { year, file } of [...files].sort((a, b) => a.year - b.year)) {
    const node = file.nodes.find((n) => n.code === code);
    const hub = node?.hub ? file.hubs.find((h) => h.code === node.hub) : undefined;
    if (!node || !hub) continue;
    const ok = monthsComplete(file);
    for (let m = 0; m < 12; m++) {
      if (ok[m] && finite(node.monthly[m]) && finite(hub.monthly[m])) out.push({ year, month: m, value: node.monthly[m] - hub.monthly[m] });
    }
  }
  return out;
}

/** Mean premium of the last `n` months of a series (`months` says how many there were; fewer than `n` is allowed). Null for an empty series. */
export function trailingPremium(series: readonly PremiumPoint[], n = 12): { mean: number; months: number } | null {
  const last = series.slice(-n);
  if (!last.length) return null;
  return { mean: last.reduce((s, p) => s + p.value, 0) / last.length, months: last.length };
}

// ------------------------------------------------------------ range

export interface RangeValues { p90: number; p50: number; p10: number }
/** Month-block resampler: values by year (12 months, null where not complete), the three quantiles, or null when there is not enough history. */
export type RangeFn = (byYear: Record<number, (number | null)[]>) => RangeValues | null;

/** Day-ahead plan revenue by month for one node, by year; a month that is not complete is null. */
export function planByYear(files: readonly YearFile[], code: string): Record<number, (number | null)[]> {
  const out: Record<number, (number | null)[]> = {};
  for (const { year, file } of files) {
    const node = file.nodes.find((n) => n.code === code);
    if (!node) continue;
    const ok = monthsComplete(file);
    out[year] = node.monthly_da.map((v, m) => (ok[m] && finite(v) ? v : null));
  }
  return out;
}

// ------------------------------------------------------------ everything about each node of one year

export interface NodeSummary {
  code: string;
  /** Percentile of perfect-foresight revenue among the year's nodes (best = 100). */
  percentile: number;
  /** Years (of those on file for this duration) in which the node was in the top quarter, and how many years it has a value for. */
  topYears: number;
  yearsOn: number;
  /** Mean monthly premium over the hub, last 12 complete months ending with this year, $/kW-month; `premiumMonths` says how many months. */
  premium: number | null;
  premiumMonths: number;
}

/** Cheap part: percentile, years in the top quarter and premium for every node of `year`. `files` holds every year on file for the duration. */
export function summarize(files: readonly YearFile[], year: number): Map<string, NodeSummary> {
  const target = files.find((f) => f.year === year);
  const out = new Map<string, NodeSummary>();
  if (!target) return out;
  const pctByYear = new Map(files.map((f) => [f.year, percentiles(f.file.nodes)]));
  const upTo = files.filter((f) => f.year <= year);
  for (const n of target.file.nodes) {
    let topYears = 0, yearsOn = 0;
    for (const f of files) {
      const p = pctByYear.get(f.year)!.get(n.code);
      if (p == null) continue;
      yearsOn++;
      if (inTopQuarter(p)) topYears++;
    }
    const prem = trailingPremium(premiumSeries(upTo, n.code));
    out.set(n.code, {
      code: n.code,
      percentile: pctByYear.get(year)!.get(n.code)!,
      topYears, yearsOn,
      premium: prem ? prem.mean : null,
      premiumMonths: prem ? prem.months : 0,
    });
  }
  return out;
}

/**
 * The plan range of every node of `year`, in slices so the page stays responsive (about 640 nodes at 10,000 draws is a second or two).
 * `onSlice` is called after each slice with how many nodes are done. Stops when `isCancelled()` turns true.
 */
export async function computeRanges(
  files: readonly YearFile[], year: number, range: RangeFn,
  opts: { slice?: number; isCancelled?: () => boolean; onSlice?: (done: number, total: number) => void } = {},
): Promise<Map<string, RangeValues | null>> {
  const target = files.find((f) => f.year === year);
  const out = new Map<string, RangeValues | null>();
  if (!target) return out;
  const sliceSize = opts.slice ?? 20;
  const nodes = target.file.nodes;
  // index nodes by code per file once, so a slice does not search arrays
  const idx = files.map((f) => ({ year: f.year, ok: monthsComplete(f.file), by: new Map<string, NodeRec>(f.file.nodes.map((n) => [n.code, n])) }));
  for (let i = 0; i < nodes.length; i += sliceSize) {
    if (opts.isCancelled?.()) return out;
    for (const n of nodes.slice(i, i + sliceSize)) {
      const byYear: Record<number, (number | null)[]> = {};
      for (const f of idx) {
        const r = f.by.get(n.code);
        if (r) byYear[f.year] = r.monthly_da.map((v, m) => (f.ok[m] && finite(v) ? v : null));
      }
      out.set(n.code, range(byYear));
    }
    opts.onSlice?.(Math.min(i + sliceSize, nodes.length), nodes.length);
    await new Promise<void>((r) => setTimeout(r, 0));
  }
  return out;
}
