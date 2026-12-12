// Fleet asset data (V8 Step 4): the files one battery's page and its Day replay read, in the shapes of docs/PLAN_V8.md.
//   fleet/index.json                        { months, latest, generated, source, asOf }
//   fleet/assets/<ID>.json                  one battery, every published month, plus a revenue estimate for each day
//   fleet/output/<YYYY-MM>/<ID>.json        15-minute actual net output and state of charge, kept for the latest three months
// Readers here are forgiving about arrays against objects and missing optional fields, and strict about numbers: a value that is not
// a finite number becomes null, never zero (a day ERCOT has not posted must not read as a day that earned nothing).
import { useLive } from '../../v7/data/live';

/** Months of 15-minute output kept in `fleet/output/` (plan: the latest 3 published months). */
export const OUTPUT_MONTHS = 3;

export interface FleetIndex { months: string[]; latest: string; generated?: string; source?: string; asOf?: string }

export interface AssetMonth {
  month: string;
  /** Estimated $ for the month. */
  energy: number | null;
  as: number | null;
  total: number | null;
  /** Estimated total per kW of battery, $/kW-month. */
  perKw: number | null;
  /** What the node offered a battery of the same length, $/kW-month. */
  opportunity: number | null;
  /** Energy capture, a fraction (0.62 is 62%). */
  capture: number | null;
  rank: number | null;
  rankPrev: number | null;
  /** Days of the month with SCED data, and days in the month (the 10 unposted days lower the first). */
  daysCovered: number | null;
  daysInMonth: number | null;
}

export interface AssetDay { energy: number | null; as: number | null; mwhOut: number | null; mwhIn: number | null }

export interface AssetFile {
  id: string;
  name: string;
  owner: string | null;
  county: string | null;
  node: string | null;
  mw: number;
  mwh: number | null;
  /** Hours the scorecard solved the opportunity for, and where it came from (eia, telemetry or assumed); null in older files. */
  duration?: number | null;
  durSource?: string | null;
  matched: boolean;
  /** As in the month file: eia, ercot (ERCOT records only) or null; confidence high or medium; INR from the queue report. */
  identity?: 'eia' | 'ercot' | null;
  confidence?: 'high' | 'medium' | null;
  inr?: string | null;
  /** `YYYY-MM` the battery came online, when known. */
  online: string | null;
  months: AssetMonth[];
  daily: Record<string, AssetDay>;
}

export interface OutputFile {
  id: string;
  month: string;
  /** UTC instant of the first 15-minute interval. */
  t0: string;
  stepMin: number;
  /** Telemetered net output, MW, discharge positive; null where ERCOT has no data. */
  netMw: (number | null)[];
  socMwh: (number | null)[];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** A resource id is safe to put in a file path: letters, digits and a few symbols, nothing else. */
export const ID_RE = /^[A-Za-z0-9_.-]{1,64}$/;

export const assetPath = (id: string) => `fleet/assets/${id}.json`;
export const outputPath = (month: string, id: string) => `fleet/output/${month}/${id}.json`;
export const INDEX_PATH = 'fleet/index.json';

export function parseIndex(raw: unknown): FleetIndex | null {
  if (!isObj(raw) || !Array.isArray(raw.months)) return null;
  const months = raw.months.filter((m): m is string => typeof m === 'string' && MONTH_RE.test(m)).sort();
  if (!months.length) return null;
  return { months, latest: typeof raw.latest === 'string' && MONTH_RE.test(raw.latest) ? raw.latest : months[months.length - 1], generated: strOrNull(raw.generated) ?? undefined, source: strOrNull(raw.source) ?? undefined, asOf: strOrNull(raw.asOf) ?? undefined };
}

function parseMonth(raw: unknown, key?: string): AssetMonth | null {
  if (!isObj(raw)) return null;
  const month = typeof raw.month === 'string' ? raw.month : key;
  if (!month || !MONTH_RE.test(month)) return null;
  return {
    month,
    energy: numOrNull(raw.energy), as: numOrNull(raw.as), total: numOrNull(raw.total), perKw: numOrNull(raw.perKw),
    opportunity: numOrNull(raw.opportunity), capture: numOrNull(raw.capture), rank: numOrNull(raw.rank), rankPrev: numOrNull(raw.rankPrev),
    daysCovered: numOrNull(raw.daysCovered), daysInMonth: numOrNull(raw.daysInMonth),
  };
}

/** One battery's file. Null when it is not a battery file (no id or no months). Months come back ascending. */
export function parseAsset(raw: unknown): AssetFile | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return null;
  const monthsRaw = raw.months;
  const list = Array.isArray(monthsRaw)
    ? monthsRaw.map((m) => parseMonth(m))
    : isObj(monthsRaw) ? Object.entries(monthsRaw).map(([k, m]) => parseMonth(m, k)) : [];
  const months = list.filter((m): m is AssetMonth => m !== null).sort((a, b) => (a.month < b.month ? -1 : 1));
  const daily: Record<string, AssetDay> = {};
  if (isObj(raw.daily)) {
    for (const [d, v] of Object.entries(raw.daily)) {
      if (!DAY_RE.test(d) || !isObj(v)) continue;
      daily[d] = { energy: numOrNull(v.energy), as: numOrNull(v.as), mwhOut: numOrNull(v.mwhOut), mwhIn: numOrNull(v.mwhIn) };
    }
  }
  const mw = numOrNull(raw.mw);
  return {
    id: raw.id,
    name: strOrNull(raw.name) ?? raw.id,
    owner: strOrNull(raw.owner), county: strOrNull(raw.county), node: strOrNull(raw.node),
    mw: mw !== null && mw > 0 ? mw : 0,
    mwh: numOrNull(raw.mwh),
    duration: numOrNull(raw.duration), durSource: strOrNull(raw.durSource),
    matched: raw.matched === true,
    identity: raw.identity === 'eia' || raw.identity === 'ercot' ? raw.identity : raw.matched === true ? 'eia' : null,
    confidence: raw.confidence === 'high' || raw.confidence === 'medium' ? raw.confidence : null,
    inr: strOrNull(raw.inr),
    online: strOrNull(raw.online),
    months, daily,
  };
}

export function parseOutput(raw: unknown): OutputFile | null {
  if (!isObj(raw) || typeof raw.t0 !== 'string' || !Number.isFinite(Date.parse(raw.t0)) || !Array.isArray(raw.netMw)) return null;
  const stepMin = numOrNull(raw.stepMin) ?? 15;
  if (!(stepMin > 0)) return null;
  const col = (v: unknown) => (Array.isArray(v) ? v.map(numOrNull) : []);
  return {
    id: typeof raw.id === 'string' ? raw.id : '', month: typeof raw.month === 'string' ? raw.month : '',
    t0: raw.t0, stepMin, netMw: col(raw.netMw), socMwh: col(raw.socMwh),
  };
}

/** The months that still have 15-minute output: the latest three of the index. */
export const outputMonths = (index: Pick<FleetIndex, 'months'> | null | undefined): string[] => (index ? index.months.slice(-OUTPUT_MONTHS) : []);

// ------------------------------------------------------------------ hooks

export type Loaded<T> = { status: 'idle' | 'loading' | 'ready' | 'missing'; data?: T };

function useParsed<T>(path: string | null, parse: (raw: unknown) => T | null): Loaded<T> {
  const live = useLive<unknown>(path);
  if (path === null) return { status: 'idle' };
  if (live.loading) return { status: 'loading' };
  if (live.error || live.data === undefined) return { status: 'missing' };
  const data = parse(live.data);
  return data ? { status: 'ready', data } : { status: 'missing' };
}

export const useFleetIndex = (on = true): Loaded<FleetIndex> => useParsed(on ? INDEX_PATH : null, parseIndex);
export const useAssetFile = (id: string | null): Loaded<AssetFile> => useParsed(id && ID_RE.test(id) ? assetPath(id) : null, parseAsset);
/** One month of 15-minute output; `missing` when the file is not there (older than the window, or the battery did not exist). */
export const useOutputFile = (id: string | null, month: string | null): Loaded<OutputFile> =>
  useParsed(id && ID_RE.test(id) && month && MONTH_RE.test(month) ? outputPath(month, id) : null, parseOutput);
