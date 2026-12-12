// The shape of the scorecard files on `data-live` (docs/PLAN_V8.md, "Data files"). Parsing is tolerant: a file that is not a
// scorecard gives null, an asset without the fields the page needs is dropped, and an optional field that is absent is null.

/** fleet/index.json */
export interface FleetIndex {
  /** YYYY-MM, oldest first. */
  months: string[];
  latest: string;
  generated: string | null;
  source: string | null;
  asOf: string | null;
}

export interface FleetAsset {
  /** The ERCOT resource name, the key in every fleet file. */
  id: string;
  name: string;
  owner: string | null;
  county: string | null;
  lat: number | null;
  lon: number | null;
  node: string | null;
  /** Load zone of the settlement point (LZ_NORTH ...); null when the file does not say. */
  zone: string | null;
  mw: number;
  mwh: number | null;
  /** Dollars for the month. */
  energy: number | null;
  ancillary: number | null;
  total: number | null;
  /** Estimated $/kW-month, all products. */
  perKw: number;
  /** What the node offered a battery of the same length, $/kW-month. */
  opportunity: number | null;
  /** Energy capture as a share (1 is 100%). Energy only, ancillary services are never inside it. */
  capture: number | null;
  rank: number;
  rankPrev: number | null;
  matched: boolean;
  /** Days of the month with disclosure data, when the file says. */
  days: number | null;
}

export interface FleetMonth {
  month: string;
  assets: FleetAsset[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const numOr = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strOr = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (s: unknown): s is string => typeof s === 'string' && MONTH.test(s);

export function parseIndex(data: unknown): FleetIndex | null {
  if (!isObj(data) || !Array.isArray(data.months)) return null;
  const months = [...new Set(data.months.filter(isMonth))].sort();
  if (!months.length) return null;
  const latest = isMonth(data.latest) && months.includes(data.latest) ? data.latest : months[months.length - 1];
  return { months, latest, generated: strOr(data.generated), source: strOr(data.source), asOf: strOr(data.asOf) };
}

function parseAsset(raw: unknown): FleetAsset | null {
  if (!isObj(raw)) return null;
  const id = strOr(raw.id);
  const mw = numOr(raw.mw);
  const perKw = numOr(raw.perKw);
  const rank = numOr(raw.rank);
  if (!id || mw == null || mw <= 0 || perKw == null || rank == null) return null;
  return {
    id,
    name: strOr(raw.name) ?? id,
    owner: strOr(raw.owner),
    county: strOr(raw.county),
    lat: numOr(raw.lat),
    lon: numOr(raw.lon),
    node: strOr(raw.node),
    zone: strOr(raw.zone),
    mw,
    mwh: numOr(raw.mwh),
    energy: numOr(raw.energy),
    ancillary: numOr(raw.as),
    total: numOr(raw.total),
    perKw,
    opportunity: numOr(raw.opportunity),
    capture: numOr(raw.capture),
    rank,
    rankPrev: numOr(raw.rankPrev),
    matched: raw.matched === true,
    days: numOr(raw.days),
  };
}

export function parseMonth(data: unknown): FleetMonth | null {
  if (!isObj(data) || !isMonth(data.month) || !Array.isArray(data.assets)) return null;
  const assets = data.assets.map(parseAsset).filter((a): a is FleetAsset => a !== null);
  return { month: data.month, assets };
}
