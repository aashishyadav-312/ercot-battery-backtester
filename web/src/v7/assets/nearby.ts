// Batteries near a point: operating, planned (EIA-860M) and in the ERCOT queue (GIS report).
// Data: assets/batteries.json on data-live (scripts/build_assets.py). The distance code is the one the v5 and v6 maps use.
import { useMemo } from 'react';
import { haversineKm } from '../../v4/geo/nearest';
import { loadLive, useLive } from '../data/live';
import { BATTERIES_PATH, DEFAULT_RADIUS_MILES, KM_PER_MILE } from './config';

export type BatteryStatus = 'operating' | 'planned' | 'queue';
export const STATUSES: readonly BatteryStatus[] = ['operating', 'planned', 'queue'];

export interface BatteryUnit {
  name: string;
  owner: string;
  county: string;
  lat: number;
  lon: number;
  mw: number;
  /** Energy capacity. Known for many operating units, rarely for planned ones, never for queue projects. */
  mwh: number | null;
  status: BatteryStatus;
  /** YYYY-MM: online month (operating), planned month (planned) or projected COD (queue). Null when the source gives none. */
  online: string | null;
  /** `eia860m` or `ercot-gis`; matches an `id` in the file's `sources`. */
  source: string;
  /** Present when the position is the county centre, not the site. Show "approximate location". */
  approx?: 'county';
  /** ERCOT interconnection request number, when the project is in the GIS report. */
  inr?: string;
  /** ERCOT study phase text, for example "SS Completed, FIS Completed, IA". */
  stage?: string | null;
  /** True when an interconnection agreement is signed (queue and planned units only). */
  ia?: boolean;
}

export interface BatterySource {
  id: string;
  name: string;
  url: string;
  asOf: string | null;
  /** Set when the source could not be refreshed this month. */
  note?: string;
}

export interface BatteriesFile {
  generated: string;
  source: string;
  asOf: string;
  sources: BatterySource[];
  units: BatteryUnit[];
}

export interface NearbyUnit extends BatteryUnit {
  distanceMi: number;
}

export interface Bucket {
  /** Sum of `mw` of the units inside the radius. */
  mw: number;
  /** Sum of the known `mwh`; null when no unit in the bucket has one. Compare `mwhUnits` with `units` before quoting it. */
  mwh: number | null;
  units: number;
  /** Units that report `mwh`. */
  mwhUnits: number;
  /** Units placed at their county centre (`approx`). */
  approxUnits: number;
  /** Units with a signed interconnection agreement (`ia`): the queue and planned units that are likely to be built. */
  signed: { mw: number; units: number };
}

export interface Nearby {
  operating: Bucket;
  planned: Bucket;
  queue: Bucket;
}

const emptyBucket = (): Bucket => ({ mw: 0, mwh: null, units: 0, mwhUnits: 0, approxUnits: 0, signed: { mw: 0, units: 0 } });

/** Units within `miles` of a point (great-circle), nearest first, ties by name. A unit exactly on the ring counts. */
export function nearbyUnits(units: readonly BatteryUnit[], lat: number, lon: number, miles: number = DEFAULT_RADIUS_MILES): NearbyUnit[] {
  const maxKm = miles * KM_PER_MILE;
  const inside: NearbyUnit[] = [];
  for (const u of units) {
    const km = haversineKm(lat, lon, u.lat, u.lon);
    if (km <= maxKm) inside.push({ ...u, distanceMi: km / KM_PER_MILE });
  }
  inside.sort((a, b) => a.distanceMi - b.distanceMi || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return inside;
}

/** Totals of batteries within `miles` of a point, by status. */
export function nearby(units: readonly BatteryUnit[], lat: number, lon: number, miles: number = DEFAULT_RADIUS_MILES): Nearby {
  const out: Nearby = { operating: emptyBucket(), planned: emptyBucket(), queue: emptyBucket() };
  for (const u of nearbyUnits(units, lat, lon, miles)) {
    const b = out[u.status];
    b.mw += u.mw;
    b.units += 1;
    if (u.mwh !== null) {
      b.mwh = (b.mwh ?? 0) + u.mwh;
      b.mwhUnits += 1;
    }
    if (u.approx) b.approxUnits += 1;
    if (u.ia) {
      b.signed.mw += u.mw;
      b.signed.units += 1;
    }
  }
  // Sums of one-decimal values: keep the result free of floating-point dust.
  for (const s of STATUSES) {
    const b = out[s];
    b.mw = round1(b.mw);
    b.signed.mw = round1(b.signed.mw);
    if (b.mwh !== null) b.mwh = round1(b.mwh);
  }
  return out;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Reads the file defensively: a missing or odd file gives null, an odd unit is skipped. */
export function parseBatteries(raw: unknown): BatteriesFile | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Partial<BatteriesFile>;
  if (!Array.isArray(f.units) || typeof f.asOf !== 'string') return null;
  const units = f.units.filter(
    (u): u is BatteryUnit =>
      !!u && typeof u === 'object' && STATUSES.includes((u as BatteryUnit).status) && Number.isFinite((u as BatteryUnit).lat) &&
      Number.isFinite((u as BatteryUnit).lon) && Number.isFinite((u as BatteryUnit).mw) && typeof (u as BatteryUnit).name === 'string',
  );
  return { generated: String(f.generated ?? ''), source: String(f.source ?? ''), asOf: f.asOf, sources: Array.isArray(f.sources) ? f.sources : [], units };
}

/** The batteries file, read once (not at all until asked). */
export function loadBatteries(): Promise<BatteriesFile | null> {
  return loadLive<unknown>(BATTERIES_PATH).then(parseBatteries);
}

/**
 * Lazy hook: nothing is fetched until a component calls it, and the file (about 280 kB) is read once for the whole app.
 * Pass `enabled = false` to hold off. `data` is null when the file is missing or unreadable.
 */
export function useBatteries(enabled = true): { data?: BatteriesFile | null; error?: string; loading: boolean } {
  const { data, error, loading } = useLive<unknown>(enabled ? BATTERIES_PATH : null);
  const parsed = useMemo(() => (data === undefined ? undefined : parseBatteries(data)), [data]);
  return { data: parsed, error, loading };
}
