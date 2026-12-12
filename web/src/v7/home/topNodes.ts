// The "Top nodes now" list on Home: the first ten of `reports/top.json` (V7 Step 2), each with a sparkline of its monthly premium over
// the hub from its report file. Until Step 2's files are published, the same list is built from the all-node file Home already holds.
import type { NodesFile } from '../../data/types';
import { percentiles } from '../nodes/rank';

/** How many nodes the list shows. */
export const TOP_COUNT = 10;
/** Months of premium in a sparkline. */
export const SPARK_MONTHS = 12;
/** Report durations: the list is for the standard 2-hour battery. */
export const TOP_DURATION_H = 2;

export interface TopRow {
  code: string;
  hub: string | null;
  county: string | null;
  /** P50 of the day-ahead plan range, $/kW-yr (from top.json), or the plan revenue of the year (fallback). */
  value: number;
  /** Percentile among the year's nodes (best = 100). Null when the file does not give one. */
  percentile: number | null;
  /** Monthly premium over the hub, oldest first. Null until its report file is read. */
  spark: number[] | null;
}
export type TopSource = 'range' | 'year';

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** `reports/top.json`: `[ { code, hub, county, p50, pct } ]`, best first. A row that is not usable is skipped. */
export function parseTop(raw: unknown, k = TOP_COUNT): TopRow[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { nodes?: unknown }).nodes) ? (raw as { nodes: unknown[] }).nodes : [];
  const rows: TopRow[] = [];
  for (const e of list) {
    const o = e as { code?: unknown; hub?: unknown; county?: unknown; p50?: unknown; pct?: unknown } | null;
    if (!o || typeof o.code !== 'string' || !num(o.p50)) continue;
    rows.push({ code: o.code, hub: typeof o.hub === 'string' ? o.hub : null, county: typeof o.county === 'string' ? o.county : null, value: o.p50, percentile: num(o.pct) ? o.pct : null, spark: null });
    if (rows.length === k) break;
  }
  return rows;
}

/** The last `n` monthly premiums of a report file (`premium["2"]`, `[ ["2026-01", 1.2], ... ]`), or null when it has none. */
export function sparkFromReport(raw: unknown, durationH = TOP_DURATION_H, n = SPARK_MONTHS): number[] | null {
  const prem = raw && typeof raw === 'object' ? (raw as { premium?: Record<string, unknown> }).premium?.[String(durationH)] : null;
  if (!Array.isArray(prem)) return null;
  const v = prem.map((p) => (Array.isArray(p) ? p[1] : null)).filter(num);
  return v.length ? v.slice(-n) : null;
}

/** Fallback list from one all-node file: the ten nodes with the highest day-ahead plan revenue, and the year's monthly premium over their hub. */
export function fallbackRows(file: NodesFile, k = TOP_COUNT): TopRow[] {
  const pct = percentiles(file.nodes);
  return [...file.nodes].sort((a, b) => b.da_rev - a.da_rev || a.rank - b.rank).slice(0, k).map((n) => {
    const hub = n.hub ? file.hubs.find((h) => h.code === n.hub) : undefined;
    return {
      code: n.code, hub: n.hub, county: n.county, value: n.da_rev, percentile: pct.get(n.code) ?? null,
      spark: hub ? n.monthly.map((v, m) => v - hub.monthly[m]) : null,
    };
  });
}

/** Points of a sparkline in a `w` by `h` box. Zero sits on a dashed line; the line is scaled to the larger of the two extremes, so the sign is honest. */
export function sparkPoints(values: readonly number[], w: number, h: number, pad = 4): { points: string; zeroY: number } {
  const lo = Math.min(0, ...values), hi = Math.max(0, ...values);
  const span = hi - lo || 1;
  const y = (v: number) => pad + (h - 2 * pad) * (1 - (v - lo) / span);
  const step = values.length > 1 ? (w - 2 * pad) / (values.length - 1) : 0;
  return { points: values.map((v, i) => `${(pad + i * step).toFixed(1)},${y(v).toFixed(1)}`).join(' '), zeroY: y(0) };
}
