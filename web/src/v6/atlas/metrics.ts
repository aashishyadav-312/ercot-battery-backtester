// The Atlas metric menu: what each option measures, how a node's value is read, and how it is written. Pure functions, so the
// tests can rebuild every figure on the map from the same files the page loads.
import { MONTHS, pct, usd } from '../../data/format';
import { TERMS } from '../../copy/terms';
import { project, type MapDot, type Tier } from '../../data/home';
import { ratioOf } from '../../data/atlas';
import type { NodeRec } from '../../data/types';
import type { NodeStats } from './stats';

export type AtlasMetric = 'rev' | 'da' | 'capture' | 'vsHub' | 'top10' | 'mean' | 'vol' | 'neg';
/** Dot colour family: Revenue and the day-ahead plan are amber, ratios and rates mint, the rest bone. */
export type Tone = 'amber' | 'mint' | 'bone';

export interface MetricDef {
  id: AtlasMetric;
  label: string;
  /** One line under the menu: what the number is. */
  long: string;
  /** Unit in the card and the list. */
  unit: string;
  tone: Tone;
  /** Needs `stats_<year>.json`. */
  stats?: boolean;
  /** Field of the node file that holds this metric by month ($/kW), for the month slider. */
  monthly?: 'monthly' | 'monthly_da';
}

export const METRIC_DEFS: MetricDef[] = [
  { id: 'rev', label: 'Revenue', long: `Perfect-foresight revenue, ${TERMS.revenueUnit.label}`, unit: TERMS.revenueUnit.label, tone: 'amber', monthly: 'monthly' },
  { id: 'da', label: TERMS.dayAheadPlan.label, long: `${TERMS.dayAheadPlan.label} revenue, ${TERMS.revenueUnit.label}. ${TERMS.dayAheadPlan.definition}`, unit: TERMS.revenueUnit.label, tone: 'amber', monthly: 'monthly_da' },
  { id: 'capture', label: TERMS.captureRate.label, long: TERMS.captureRate.definition, unit: `of ${TERMS.perfectForesight.label.toLowerCase()} kept by the ${TERMS.dayAheadPlan.label.toLowerCase()}`, tone: 'mint' },
  { id: 'vsHub', label: 'Versus hub', long: "Node revenue divided by the revenue of its own trading hub in the same run. 1.00x is the hub's level.", unit: 'times its hub', tone: 'mint' },
  { id: 'top10', label: TERMS.top10DayShare.label, long: TERMS.top10DayShare.definition, unit: 'of revenue from the 10 best days', tone: 'bone' },
  { id: 'mean', label: 'Mean price', long: 'Average real-time price over the year, $/MWh.', unit: '$/MWh, real-time average', tone: 'bone' },
  { id: 'vol', label: 'Volatility', long: 'Standard deviation of 15-minute real-time prices, $/MWh.', unit: '$/MWh, standard deviation', tone: 'bone', stats: true },
  { id: 'neg', label: 'Negative-price share', long: 'Share of 15-minute intervals with a real-time price below $0.', unit: 'of intervals below $0', tone: 'bone', stats: true },
];

export const metricDef = (id: AtlasMetric): MetricDef => METRIC_DEFS.find((m) => m.id === id)!;

/** The menu: the two statistics options appear only when the stats file for the year is there. */
export const availableMetrics = (hasStats: boolean): MetricDef[] => METRIC_DEFS.filter((m) => !m.stats || hasStats);

export interface MetricCtx {
  hubs: Map<string, number>;
  stats: NodeStats | null;
}

/** A node's value for a metric; null when the file has none for it (the node is then left off the map and the ranking). */
export function valueOf(n: NodeRec, id: AtlasMetric, ctx: MetricCtx): number | null {
  switch (id) {
    case 'rev': return n.rev;
    case 'da': return n.da_rev;
    case 'capture': return n.capture;
    case 'vsHub': return ratioOf(n, ctx.hubs);
    case 'top10': return n.top10;
    case 'mean': return n.mean_price;
    case 'vol': return ctx.stats?.get(n.code)?.std ?? null;
    case 'neg': return ctx.stats?.get(n.code)?.negShare ?? null;
  }
}

/** A node's value in one month ($/kW): only Revenue and the day-ahead plan have months in the file. */
export function monthValue(n: NodeRec, id: AtlasMetric, month: number): number | null {
  const f = metricDef(id).monthly;
  return f ? n[f][month] ?? null : null;
}

export function fmtValue(id: AtlasMetric, v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '–';
  switch (id) {
    case 'rev': case 'da': return usd(v, 1);
    case 'capture': case 'top10': return pct(v);
    case 'neg': return pct(v, 1);
    case 'vsHub': return `${v.toFixed(2)}x`;
    case 'mean': case 'vol': return usd(v, 1);
  }
}

export const monthName = (m: number) => MONTHS[m];

/** What the dots are sized and shaded by, in words, for the labels. */
export function describe(id: AtlasMetric, month: number | null, stackOn: boolean): string {
  const d = metricDef(id);
  const base = stackOn ? 'full stack revenue' : d.label.toLowerCase();
  return month != null && d.monthly ? `${base} in ${MONTHS[month]}` : base;
}

// ------------------------------------------------------------ dots

/** Fixed scale for the dots: set for the month slider, so a quiet month shows small dots instead of being stretched to fill the map. */
export interface DotScale { lo: number; hi: number }

/**
 * Placed nodes with a value, as map dots. Same size, opacity, halo and tier rules as `mapDots` (data/home.ts); the value
 * comes from `value` and the scale from the values shown (or `scale`).
 */
export function buildDots(nodes: NodeRec[], value: (n: NodeRec) => number | null, scale?: DotScale): MapDot[] {
  const placed = nodes
    .map((n) => ({ n, v: value(n) }))
    .filter((d): d is { n: NodeRec & { lat: number; lon: number }; v: number } => d.n.lat != null && d.n.lon != null && d.v != null && Number.isFinite(d.v));
  if (!placed.length) return [];
  const vs = placed.map((d) => d.v);
  const lo = scale?.lo ?? Math.min(...vs);
  const span = (scale?.hi ?? Math.max(...vs)) - lo || 1;
  const sorted = [...vs].sort((a, b) => a - b);
  const rankOf = (v: number) => {
    let i = 0;
    while (i < sorted.length && sorted[i] < v) i++;
    return i / sorted.length;
  };
  return placed
    .map(({ n, v }) => {
      const norm = Math.min(1, Math.max(0, (v - lo) / span));
      const [x, y] = project(n.lon, n.lat);
      const q = rankOf(v);
      const r = 2.6 + 8.5 * norm ** 0.75;
      return {
        code: n.code, x, y, value: v, norm, r,
        opacity: 0.45 + 0.55 * norm,
        halo: norm > 0.55,
        haloR: r * 2.4,
        tier: (q >= 0.9 ? 'top' : q >= 0.5 ? 'mid' : 'low') as Tier,
        county: n.prec === 'county',
      };
    })
    .sort((a, b) => a.norm - b.norm);
}

/** The scale shared by all twelve months: from the lowest to the highest monthly value of any placed node. */
export function yearScale(nodes: NodeRec[], id: AtlasMetric): DotScale | null {
  const f = metricDef(id).monthly;
  if (!f) return null;
  let lo = Infinity, hi = -Infinity;
  for (const n of nodes) {
    if (n.lat == null || n.lon == null) continue;
    for (const v of n[f]) { if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  }
  return Number.isFinite(lo) ? { lo: Math.min(lo, 0), hi } : null;
}

/** The ranked list: highest values first within one zone or all of them, `k` rows. */
export function rankBy(nodes: NodeRec[], value: (n: NodeRec) => number | null, zone: string | null, k: number): NodeRec[] {
  return nodes
    .filter((n) => (!zone || n.lz === zone) && value(n) != null)
    .sort((a, b) => value(b)! - value(a)! || a.rank - b.rank)
    .slice(0, k);
}

