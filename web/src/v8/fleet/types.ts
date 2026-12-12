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
  /** Plain sentences about how the estimate is made, for the caveat box (Step 2 writes them). */
  assumptions: string[];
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
  /** Hours the build used for the opportunity (0.5 to 8, rounded to 0.25); null in older files, then MWh over MW is used. */
  duration: number | null;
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
  /** Null for a battery with under half of the fleet's best-covered days that month (new or partial): shown unranked, left out of medians. */
  rank: number | null;
  rankPrev: number | null;
  matched: boolean;
  /** Where the name comes from: an EIA-860M unit, ERCOT's own records only (CDR unit list, queue report), or nowhere (ERCOT code). */
  identity: 'eia' | 'ercot' | null;
  /** How sure the name is: high (ERCOT substation link or EIA name rules), medium (queue name abbreviation only). */
  confidence: 'high' | 'medium' | null;
  /** Days of the month with disclosure data, and days in the month, when the file says. */
  days: number | null;
  daysInMonth: number | null;
}

export interface FleetMonth {
  month: string;
  assets: FleetAsset[];
  /** Days in the calendar month, and days the fleet has disclosure data for (the archive misses some); null when the file does not say. */
  daysInMonth: number | null;
  fleetDays: number | null;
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
  const assumptions = Array.isArray(data.assumptions) ? data.assumptions.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];
  return { months, latest, generated: strOr(data.generated), source: strOr(data.source), asOf: strOr(data.asOf), assumptions };
}

function parseAsset(raw: unknown): FleetAsset | null {
  if (!isObj(raw)) return null;
  const id = strOr(raw.id);
  const mw = numOr(raw.mw);
  const perKw = numOr(raw.perKw);
  const rank = numOr(raw.rank);
  if (!id || mw == null || mw <= 0 || perKw == null) return null;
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
    duration: numOr(raw.duration),
    energy: numOr(raw.energy),
    ancillary: numOr(raw.as),
    total: numOr(raw.total),
    perKw,
    opportunity: numOr(raw.opportunity),
    capture: numOr(raw.capture),
    rank,
    rankPrev: numOr(raw.rankPrev),
    matched: raw.matched === true,
    identity: raw.identity === 'eia' || raw.identity === 'ercot' ? raw.identity : raw.matched === true ? 'eia' : null,
    confidence: raw.confidence === 'high' || raw.confidence === 'medium' ? raw.confidence : null,
    days: numOr(raw.days),
    daysInMonth: numOr(raw.daysInMonth),
  };
}

export function parseMonth(data: unknown): FleetMonth | null {
  if (!isObj(data) || !isMonth(data.month) || !Array.isArray(data.assets)) return null;
  const assets = data.assets.map(parseAsset).filter((a): a is FleetAsset => a !== null);
  return { month: data.month, assets, daysInMonth: numOr(data.daysInMonth), fleetDays: numOr(data.fleetDays) };
}
