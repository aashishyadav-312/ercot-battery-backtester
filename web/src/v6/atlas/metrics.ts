// The Atlas metric menu: what each option measures, how a node's value is read, and how it is written. Pure functions, so the
// tests can rebuild every figure on the map from the same files the page loads.
import { pct, usd } from '../../data/format';
import { TERMS } from '../../copy/terms';
import { project, type MapDot, type Tier } from '../../data/home';
import type { NodeRec } from '../../data/types';
import type { NodeSummary, RangeValues } from '../../v7/nodes/summary';

export type AtlasMetric = 'rev' | 'premium' | 'p50' | 'topYears' | 'capture';
/** Dot colour family: Revenue and the range are amber, premium, ranks and rates mint, the rest bone. */
export type Tone = 'amber' | 'mint' | 'bone';

export interface MetricDef {
  id: AtlasMetric;
  label: string;
  /** One line under the menu: what the number is. */
  long: string;
  /** Unit in the card and the list. */
  unit: string;
  tone: Tone;
  /** Field of the node file that holds this metric by month ($/kW), for the month slider. */
  monthly?: 'monthly' | 'monthly_da';
  /** Needs the summary computed from every year on file (premium, years in the top quarter) or the ranges (a second or two more). */
  needs?: 'summary' | 'ranges';
  /** Added in V7 (the menu marks it). */
  isNew?: boolean;
}

export const METRIC_DEFS: MetricDef[] = [
  { id: 'rev', label: 'Revenue', long: `Perfect-foresight revenue, ${TERMS.revenueUnit.label}`, unit: TERMS.revenueUnit.label, tone: 'amber', monthly: 'monthly' },
  {
    id: 'premium', label: 'Premium over hub', needs: 'summary', isNew: true, tone: 'mint', unit: '$/kW-month over its hub, last 12 complete months',
    long: "How much more the node earned than its own trading hub, per month, over the last 12 complete months. Same prices, same battery, so 0 is the hub's level.",
  },
  {
    id: 'p50', label: 'P50 range (plan)', needs: 'ranges', isNew: true, tone: 'amber', unit: `${TERMS.revenueUnit.label}, median of resampled years`,
    long: `The middle case of a range built by resampling months from past years, for the ${TERMS.dayAheadPlan.label.toLowerCase()}. P90 (downside) and P10 (upside) are in the table.`,
  },
  {
    id: 'topYears', label: 'Years in top 25%', needs: 'summary', isNew: true, tone: 'mint', unit: 'years in the top 25% of nodes',
    long: 'In how many of the years on file the node ranked in the top quarter of nodes by perfect-foresight revenue. A node that holds its rank is a safer bet than one that had one good year.',
  },
  { id: 'capture', label: TERMS.captureRate.label, long: TERMS.captureRate.definition, unit: `of ${TERMS.perfectForesight.label.toLowerCase()} kept by the ${TERMS.dayAheadPlan.label.toLowerCase()}`, tone: 'mint' },
];

export const metricDef = (id: AtlasMetric): MetricDef => METRIC_DEFS.find((m) => m.id === id)!;

/** The menu. Every metric is offered; the ones that need the other years or the ranges show a wait note until those are ready. */
export const availableMetrics = (): MetricDef[] => METRIC_DEFS;

export interface MetricCtx {
  /** Premium and years in the top quarter, by node (see v7/nodes/summary.ts). Null until every year on file for this duration has loaded. */
  summary: ReadonlyMap<string, NodeSummary> | null;
  /** Plan range by node; a node with too little history maps to null. Null until computed. */
  ranges: ReadonlyMap<string, RangeValues | null> | null;
}
export const NO_METRIC_CTX: MetricCtx = { summary: null, ranges: null };

/** A node's value for a metric; null when it is not known (the node is then left off the map and the ranking). */
export function valueOf(n: NodeRec, id: AtlasMetric, ctx: MetricCtx): number | null {
  switch (id) {
    case 'rev': return n.rev;
    case 'capture': return n.capture;
    case 'premium': return ctx.summary?.get(n.code)?.premium ?? null;
    case 'topYears': return ctx.summary?.get(n.code)?.topYears ?? null;
    case 'p50': return ctx.ranges?.get(n.code)?.p50 ?? null;
  }
}

/** A node's value in one month ($/kW): only Revenue has months in the file. */
export function monthValue(n: NodeRec, id: AtlasMetric, month: number): number | null {
  const f = metricDef(id).monthly;
  return f ? n[f][month] ?? null : null;
}

/** "+$2.91" or "−$0.40" (a real minus sign, so the sign survives a narrow column). */
export const fmtSigned = (v: number | null | undefined, digits = 2): string =>
  v == null || Number.isNaN(v) ? '–' : `${v < 0 ? '−' : '+'}${usd(Math.abs(v), digits)}`;

export function fmtValue(id: AtlasMetric, v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '–';
  switch (id) {
    case 'rev': case 'p50': return usd(v, 1);
    case 'capture': return pct(v);
    case 'premium': return fmtSigned(v);
    case 'topYears': return String(v);
  }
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

