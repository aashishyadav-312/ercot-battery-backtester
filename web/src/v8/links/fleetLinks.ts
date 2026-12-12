// Joins the operating batteries of assets/batteries.json (EIA-860M) to the Fleet scorecard (V8 Step 2) so the node report and the
// Nodes map can show a battery's latest capture and link to its Fleet page.
// Data: fleet/index.json and fleet/<latest>.json on data-live (docs/PLAN_V8.md, "Data files"). Both are optional: when they are
// missing (before the first scorecard build, or on a version without them) every function here returns nothing and the callers
// draw what they drew before.
import { useMemo } from 'react';
import { MONTHS, num, usd } from '../../data/format';
import { haversineKm } from '../../v4/geo/nearest';
import { useLive } from '../../v7/data/live';
import type { BatteryUnit } from '../../v7/assets/nearby';

export const FLEET_INDEX_PATH = 'fleet/index.json';
export const fleetMonthPath = (month: string): string => `fleet/${month}.json`;
/** Largest gap between an EIA unit and a scorecard asset with the same name for them to be the same battery (the two share one EIA row, so this only guards against a repeated common name). */
export const MATCH_KM = 2;

/** The part of a scorecard row these links need. The file has more (docs/PLAN_V8.md). */
export interface FleetAssetLite {
  id: string;
  name: string;
  lat?: number | null;
  lon?: number | null;
  /** Estimated total $/kW-month for the month. */
  perKw: number | null;
  /** Energy capture, a fraction (0.62 = 62% of the node's opportunity). Null when the month has no opportunity. */
  capture: number | null;
}

export interface FleetLink {
  id: string;
  month: string;
  perKw: number | null;
  capture: number | null;
  /** In-app address of the battery's Fleet page. */
  href: string;
}

export interface FleetLinks {
  month: string;
  /** The scorecard battery behind an EIA operating unit, or null. */
  find: (unit: Pick<BatteryUnit, 'name' | 'lat' | 'lon' | 'status'>) => FleetLink | null;
  count: number;
}

export const assetHref = (id: string): string => `#/fleet/asset?id=${encodeURIComponent(id)}`;

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** "2026-09" to "Sep 2026". Anything else comes back unchanged. */
export function monthLabel(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : month;
}

/**
 * Builds the lookup from one month's rows. A unit matches a row with the same name (case and spacing ignored); when both have a
 * position, the nearest one within MATCH_KM wins, so two plants that share a common name do not swap pages. Only operating units match.
 */
export function buildFleetLinks(month: string, assets: readonly FleetAssetLite[]): FleetLinks {
  const byName = new Map<string, FleetAssetLite[]>();
  for (const a of assets) {
    if (!a || typeof a.id !== 'string' || typeof a.name !== 'string') continue;
    const k = norm(a.name);
    byName.set(k, [...(byName.get(k) ?? []), a]);
  }
  const find: FleetLinks['find'] = (u) => {
    if (u.status !== 'operating') return null;
    const cands = byName.get(norm(u.name));
    if (!cands) return null;
    let best: FleetAssetLite | null = null;
    let bestKm = Infinity;
    for (const a of cands) {
      const km = finite(a.lat) && finite(a.lon) ? haversineKm(u.lat, u.lon, a.lat, a.lon) : 0;
      if (km <= MATCH_KM && km < bestKm) { best = a; bestKm = km; }
    }
    if (!best) return null;
    return {
      id: best.id, month,
      perKw: finite(best.perKw) ? best.perKw : null,
      capture: finite(best.capture) ? best.capture : null,
      href: assetHref(best.id),
    };
  };
  return { month, find, count: assets.length };
}

/** Parses fleet/index.json defensively: the latest published month, or null. */
export function latestMonth(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as { latest?: unknown; months?: unknown };
  if (typeof f.latest === 'string' && /^\d{4}-\d{2}$/.test(f.latest)) return f.latest;
  const months = Array.isArray(f.months) ? f.months.filter((m): m is string => typeof m === 'string' && /^\d{4}-\d{2}$/.test(m)).sort() : [];
  return months.at(-1) ?? null;
}

/** Parses fleet/<month>.json defensively. */
export function parseFleetMonth(raw: unknown): FleetAssetLite[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const assets = (raw as { assets?: unknown }).assets;
  return Array.isArray(assets) ? (assets.filter((a) => a && typeof a === 'object') as FleetAssetLite[]) : null;
}

/**
 * Lazy hook: nothing is fetched while `enabled` is false. `links` is null while loading and when the scorecard is not on the site
 * (a 404 is the normal state before the first build), so callers show nothing extra.
 */
export function useFleetLinks(enabled = true): { links: FleetLinks | null; loading: boolean } {
  const idx = useLive<unknown>(enabled ? FLEET_INDEX_PATH : null);
  const month = idx.data === undefined ? null : latestMonth(idx.data);
  const file = useLive<unknown>(month ? fleetMonthPath(month) : null);
  const links = useMemo(() => {
    if (!month || file.data === undefined) return null;
    const assets = parseFleetMonth(file.data);
    return assets ? buildFleetLinks(month, assets) : null;
  }, [month, file.data]);
  return { links, loading: idx.loading || (!!month && file.loading) };
}

/** "$3.20/kW-month, 62% capture (Sep 2026)". Missing pieces are left out; null when there is nothing to say. */
export function captureText(l: Pick<FleetLink, 'perKw' | 'capture' | 'month'>): string | null {
  const parts: string[] = [];
  if (l.perKw != null) parts.push(`${usd(l.perKw, 2)}/kW-month`);
  if (l.capture != null) parts.push(`${num(l.capture * 100)}% capture`);
  return parts.length ? `${parts.join(', ')} (${monthLabel(l.month)})` : null;
}
