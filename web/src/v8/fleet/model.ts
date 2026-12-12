// Pure helpers for the Fleet page: month labels, summary figures, filters, sorting, the CSV, and the frames of the bubble chart.
// Everything the page shows is computed here from the scorecard files, so the tests can rebuild each figure from the same data.
import { MONTHS } from '../../data/format';
import { BUBBLE, CAPTURE_AXIS, DURATION_BUCKETS, OPPORTUNITY_AXIS, UNKNOWN_ZONE, ZONES, type DurationId } from './config';
import type { FleetAsset, FleetMonth } from './types';

// ------------------------------------------------------------ months

/** "2026-07" gives "Jul 2026". */
export const monthLabel = (m: string): string => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

/** Days in a month, "2026-02" gives 28. */
export const daysIn = (m: string): number => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();

/** The last day of a month as YYYY-MM-DD. */
export const monthEnd = (m: string): string => `${m}-${String(daysIn(m)).padStart(2, '0')}`;

/** The month before, or null for the first one. */
export const prevMonth = (months: readonly string[], m: string): string | null => {
  const i = months.indexOf(m);
  return i > 0 ? months[i - 1] : null;
};

// ------------------------------------------------------------ numbers per asset

/**
 * Battery length in hours: the file's `duration` (the length the opportunity was solved for, kept within 0.5 to 8 h), else MWh over MW
 * rounded to a quarter hour; null when neither is known. Telemetry can give odd MWh (a 9.9 MW battery with 297 MWh), so the file wins.
 */
export const durationH = (a: Pick<FleetAsset, 'mw' | 'mwh'> & { duration?: number | null }): number | null =>
  a.duration != null && a.duration > 0 ? a.duration : a.mwh != null && a.mw > 0 ? Math.round((a.mwh / a.mw) * 4) / 4 : null;

/** Dollars for the month as $/kW-month. */
export const perKw = (usd: number | null, mw: number): number | null => (usd == null || mw <= 0 ? null : usd / (mw * 1000));

/**
 * The file's energy and AS dollars cover only the days with data, while `perKw` is scaled to the whole month. Scale the split the same
 * way so energy plus AS adds up to `perKw` (March 2026 has 25 of 31 days).
 */
export const monthScale = (a: Pick<FleetAsset, 'days' | 'daysInMonth'>): number =>
  a.days != null && a.daysInMonth != null && a.days > 0 && a.days < a.daysInMonth ? a.daysInMonth / a.days : 1;
const scaled = (v: number | null, a: FleetAsset): number | null => (v == null ? null : v * monthScale(a));
export const energyPerKw = (a: FleetAsset): number | null => scaled(perKw(a.energy, a.mw), a);
export const ancillaryPerKw = (a: FleetAsset): number | null => scaled(perKw(a.ancillary, a.mw), a);

/** Places up the ranking since last month (negative: down); null when there is no earlier rank. */
export const rankChange = (a: Pick<FleetAsset, 'rank' | 'rankPrev'>): number | null => (a.rank == null || a.rankPrev == null ? null : a.rankPrev - a.rank);

export const zoneOf = (a: Pick<FleetAsset, 'zone'>): string => (a.zone && (ZONES as readonly string[]).includes(a.zone) ? a.zone : UNKNOWN_ZONE);

/** "LZ_SOUTH" gives "South"; anything unknown gives "Other". */
export const zoneName = (z: string): string => (z === UNKNOWN_ZONE ? 'Other' : z.replace(/^LZ_/, '').toLowerCase().replace(/^./, (c) => c.toUpperCase()));

export const ownerName = (a: Pick<FleetAsset, 'owner'>): string => a.owner ?? 'Not matched';

// ------------------------------------------------------------ summary

/** The p-quantile (0 to 1) by linear interpolation between the two nearest values; null for an empty list. */
export function quantile(values: readonly number[], p: number): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const pos = Math.min(1, Math.max(0, p)) * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

export const median = (values: readonly number[]): number | null => quantile(values, 0.5);

export interface Summary {
  /** Batteries with a row this month, and how many of them are ranked (the rest are new or partial and stay out of the medians). */
  n: number;
  ranked: number;
  mw: number;
  medianPerKw: number | null;
  medianCapture: number | null;
  /** The $/kW-month a battery needs to be in the top quarter of the fleet. */
  topQuartile: number | null;
}

export function summarize(assets: readonly FleetAsset[]): Summary {
  const ranked = assets.filter((a) => a.rank != null);
  const caps = ranked.map((a) => a.capture).filter((c): c is number => c != null);
  const per = ranked.map((a) => a.perKw);
  return {
    n: assets.length,
    ranked: ranked.length,
    mw: assets.reduce((s, a) => s + a.mw, 0),
    medianPerKw: median(per),
    medianCapture: median(caps),
    topQuartile: quantile(per, 0.75),
  };
}

/** One point of "Fleet by month": batteries reporting, their MW and the median $/kW-month. */
export interface MonthPoint { month: string; n: number; mw: number; medianPerKw: number | null }

export function fleetByMonth(months: readonly string[], files: ReadonlyMap<string, FleetMonth>): MonthPoint[] {
  const out: MonthPoint[] = [];
  for (const m of months) {
    const f = files.get(m);
    if (!f) continue;
    const s = summarize(f.assets);
    out.push({ month: m, n: s.n, mw: s.mw, medianPerKw: s.medianPerKw });
  }
  return out;
}

/** The month's data coverage as a sentence, or null when the file does not say or every day is covered. */
export function coverageNote(month: string, file: Pick<FleetMonth, 'fleetDays' | 'daysInMonth'>): string | null {
  const total = file.daysInMonth ?? daysIn(month);
  if (file.fleetDays == null || file.fleetDays >= total) return null;
  return `${monthLabel(month)} has disclosure data for ${file.fleetDays} of its ${total} days (the rest are missing from ERCOT's public archive or before the battery rules began). Dollar figures are scaled up to the whole month.`;
}

/** "18 of 30 days" for a battery with fewer days of data than the fleet had that month; null otherwise. */
export function partialDays(a: Pick<FleetAsset, 'days'>, file: Pick<FleetMonth, 'fleetDays' | 'daysInMonth'>, month: string): string | null {
  if (a.days == null || file.fleetDays == null || a.days >= file.fleetDays) return null;
  return `${a.days} of ${file.daysInMonth ?? daysIn(month)} days`;
}

// ------------------------------------------------------------ filters and sorting

export interface Filters { zone: string; duration: DurationId | ''; owner: string; text: string }
export const NO_FILTERS: Filters = { zone: '', duration: '', owner: '', text: '' };

export function matches(a: FleetAsset, f: Filters): boolean {
  if (f.zone && zoneOf(a) !== f.zone) return false;
  if (f.duration) {
    const b = DURATION_BUCKETS.find((x) => x.id === f.duration);
    const d = durationH(a);
    if (!b || d == null || d < b.lo || d >= b.hi) return false;
  }
  if (f.owner && ownerName(a) !== f.owner) return false;
  const t = f.text.trim().toLowerCase();
  if (t && ![a.name, a.id, a.owner, a.node, a.county].some((s) => s?.toLowerCase().includes(t))) return false;
  return true;
}

/** Owners in a month, largest total MW first, each once. */
export function ownersOf(assets: readonly FleetAsset[]): string[] {
  const mw = new Map<string, number>();
  for (const a of assets) mw.set(ownerName(a), (mw.get(ownerName(a)) ?? 0) + a.mw);
  return [...mw.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([o]) => o);
}

export type SortKey = 'rank' | 'name' | 'owner' | 'zone' | 'mw' | 'energy' | 'as' | 'perKw' | 'opportunity' | 'capture' | 'change';
export interface Sort { key: SortKey; desc: boolean }

const TEXT_KEYS: SortKey[] = ['name', 'owner', 'zone'];
/** The direction a column starts in when first clicked: text and rank ascending, numbers high to low. */
export const firstDirection = (key: SortKey): boolean => !(TEXT_KEYS.includes(key) || key === 'rank');

function sortValue(a: FleetAsset, key: SortKey): number | string | null {
  switch (key) {
    case 'rank': return a.rank;
    case 'name': return a.name;
    case 'owner': return a.owner;
    case 'zone': return zoneName(zoneOf(a));
    case 'mw': return a.mw;
    case 'energy': return energyPerKw(a);
    case 'as': return ancillaryPerKw(a);
    case 'perKw': return a.perKw;
    case 'opportunity': return a.opportunity;
    case 'capture': return a.capture;
    case 'change': return rankChange(a);
  }
}

/** Fleet rank order, unranked batteries last (largest first among them). */
const byRank = (p: FleetAsset, q: FleetAsset): number => (p.rank != null && q.rank != null ? p.rank - q.rank : p.rank != null ? -1 : q.rank != null ? 1 : q.mw - p.mw);

/** A sorted copy. Missing values go last in either direction; ties keep the fleet rank order. */
export function sortAssets(assets: readonly FleetAsset[], s: Sort): FleetAsset[] {
  return [...assets].sort((p, q) => {
    const x = sortValue(p, s.key);
    const y = sortValue(q, s.key);
    if (x == null && y == null) return byRank(p, q);
    if (x == null) return 1;
    if (y == null) return -1;
    const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
    return c === 0 ? byRank(p, q) : s.desc ? -c : c;
  });
}

// ------------------------------------------------------------ CSV

export const CSV_HEADERS = [
  'month', 'rank', 'rank_previous_month', 'resource', 'name', 'owner', 'county', 'node', 'load_zone', 'mw', 'mwh', 'duration_h',
  'estimated_energy_usd_per_kw_month', 'estimated_ancillary_usd_per_kw_month', 'estimated_total_usd_per_kw_month',
  'node_opportunity_usd_per_kw_month', 'energy_capture_percent', 'estimated_energy_usd', 'estimated_ancillary_usd', 'estimated_total_usd', 'matched_to_eia',
  'name_source', 'name_confidence',
];

const round = (v: number | null, d: number): number | null => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

export function csvRows(month: string, assets: readonly FleetAsset[]): (string | number | null)[][] {
  return assets.map((a) => [
    month, a.rank, a.rankPrev, a.id, a.name, a.owner, a.county, a.node, a.zone, a.mw, a.mwh, durationH(a),
    round(energyPerKw(a), 3), round(ancillaryPerKw(a), 3), round(a.perKw, 3), round(a.opportunity, 3),
    a.capture == null ? null : round(a.capture * 100, 1), round(a.energy, 0), round(a.ancillary, 0), round(a.total, 0), a.matched ? 'yes' : 'no',
    a.identity ?? 'ercot code', a.confidence,
  ]);
}

// ------------------------------------------------------------ bubble chart

export interface BubbleModel {
  months: string[];
  /** Zones that have at least one battery, in reading order. */
  zones: string[];
  /** Per zone, every battery that ever appears there, in a fixed order, so a bubble keeps its place in the list from month to month. */
  ids: Record<string, string[]>;
  xMax: number;
  yMax: number;
}

/** A "nice" ceiling: up to the next multiple of `step`. */
const ceilTo = (v: number, step: number): number => Math.ceil(v / step - 1e-9) * step;

export function bubbleModel(months: readonly string[], files: ReadonlyMap<string, FleetMonth>): BubbleModel {
  const ids: Record<string, Set<string>> = {};
  const caps: number[] = [];
  const opps: number[] = [];
  for (const m of months) {
    for (const a of files.get(m)?.assets ?? []) {
      (ids[zoneOf(a)] ??= new Set()).add(a.id);
      if (a.opportunity != null) opps.push(a.opportunity);
      if (a.capture != null) caps.push(a.capture);
    }
  }
  const x = quantile(opps, OPPORTUNITY_AXIS.percentile) ?? 0;
  const zones = [...ZONES, UNKNOWN_ZONE].filter((z) => ids[z]?.size);
  const top = quantile(caps, CAPTURE_AXIS.percentile) ?? CAPTURE_AXIS.floor;
  return {
    months: [...months],
    zones,
    ids: Object.fromEntries(zones.map((z) => [z, [...ids[z]].sort()])),
    xMax: x > 0 ? ceilTo(x, x > 10 ? 5 : 1) : 1,
    yMax: ceilTo(Math.max(top, CAPTURE_AXIS.floor), CAPTURE_AXIS.step),
  };
}

export interface BubblePoint {
  id: string;
  name: string;
  /** [opportunity $/kW-month, capture share (each held at its axis end when past it), MW]. Null when the battery has no row this month. */
  value: [number, number, number] | null;
  asset: FleetAsset | null;
}

/** One frame of the chart: for each zone, one point per battery in the model's fixed order. */
export function bubbleFrame(model: BubbleModel, file: FleetMonth | undefined): Record<string, BubblePoint[]> {
  const by = new Map((file?.assets ?? []).map((a) => [a.id, a]));
  const out: Record<string, BubblePoint[]> = {};
  for (const z of model.zones) {
    out[z] = model.ids[z].map((id) => {
      const a = by.get(id);
      const ok = a && zoneOf(a) === z && a.opportunity != null && a.capture != null;
      return {
        id,
        name: a?.name ?? id,
        value: ok ? [Math.min(a.opportunity as number, model.xMax), Math.min(a.capture as number, model.yMax), a.mw] : null,
        asset: ok ? a : null,
      };
    });
  }
  return out;
}

/** Bubble diameter in pixels for a battery of this size. */
export const bubbleSize = (mw: number): number => BUBBLE.min + BUBBLE.perSqrtMw * Math.sqrt(mw);

// ------------------------------------------------------------ play

/** The month after `m`, or null at the end. */
export const nextMonth = (months: readonly string[], m: string): string | null => {
  const i = months.indexOf(m);
  return i >= 0 && i < months.length - 1 ? months[i + 1] : null;
};

// ------------------------------------------------------------ links and short labels

/** The asset page's address (Step 4 reads `id`). */
export const assetHash = (id: string): string => `#/fleet/asset?id=${encodeURIComponent(id)}`;

/** "2026-07" gives "Jul 26", for chart axes. */
export const monthShort = (m: string): string => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
