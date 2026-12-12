// The weekly digest (v9 Step 1 writes it; docs/PLAN_V9.md, "Shared contracts"): `digest/latest.json`, `digest/<Monday>.json`,
// `digest/index.json`. These readers are forgiving about missing fields and strict about numbers: a value that is not a finite
// number becomes null, never zero (a node with no price last week did not earn nothing, it has no number).
import { useMemo } from 'react';
import { useLive } from '../../v7/data/live';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface NodeDigest {
  /** Mean daily 2 h spread over the last 7 days and the last 28 days, $/MWh. */
  spread7: number | null;
  spread28: number | null;
  /** Month-to-date perfect-foresight 2 h revenue, $/kW, and the same calendar days a year earlier. */
  mtd: number | null;
  mtdLastYear: number | null;
  /** Percentile (0 to 100, best is 100) of the last 30 days' 2 h revenue, and of the 30 days before. */
  pct30: number | null;
  pct30Prev: number | null;
}

export interface AssetAdded { name: string; mw: number | null; status: string | null; county: string | null; nearNodes: string[] }

export interface Digest {
  week: { from: string; to: string } | null;
  through: string | null;
  nodes: Record<string, NodeDigest>;
  assetsAdded: AssetAdded[];
  /** The three short lists of "This week in ERCOT storage", one plain line per item. */
  brief: { movers: string[]; queue: string[]; fleet: string[] };
  generated: string | null;
}

/** One brief item as a line: a string as it is, an object by its `text`, else its name and the numbers it has. */
export function briefLine(item: unknown): string | null {
  if (typeof item === 'string') return item.trim() || null;
  if (!isObj(item)) return null;
  const text = str(item.text) ?? str(item.line) ?? str(item.label);
  if (text) return text;
  const name = str(item.name) ?? str(item.code) ?? str(item.id);
  if (!name) return null;
  const bits: string[] = [];
  const mw = num(item.mw);
  if (mw !== null) bits.push(`${Math.round(mw).toLocaleString('en-US')} MW`);
  const county = str(item.county);
  if (county) bits.push(`${county} County`);
  const change = num(item.change);
  if (change !== null) bits.push(`${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change).toLocaleString('en-US', { maximumFractionDigits: 1 })}`);
  const status = str(item.status);
  if (status) bits.push(status);
  return bits.length ? `${name}: ${bits.join(', ')}` : name;
}

const lines = (v: unknown): string[] => (Array.isArray(v) ? v.map(briefLine).filter((l): l is string => l !== null).slice(0, 8) : []);

export function parseDigest(raw: unknown): Digest | null {
  if (!isObj(raw)) return null;
  const nodes: Record<string, NodeDigest> = {};
  if (isObj(raw.nodes)) {
    for (const [code, v] of Object.entries(raw.nodes)) {
      if (!isObj(v)) continue;
      nodes[code] = { spread7: num(v.spread7), spread28: num(v.spread28), mtd: num(v.mtd), mtdLastYear: num(v.mtdLastYear), pct30: num(v.pct30), pct30Prev: num(v.pct30Prev) };
    }
  }
  const assetsAdded: AssetAdded[] = Array.isArray(raw.assetsAdded)
    ? raw.assetsAdded.filter(isObj).map((a) => ({
        name: str(a.name) ?? 'A battery', mw: num(a.mw), status: str(a.status), county: str(a.county),
        nearNodes: Array.isArray(a.nearNodes) ? a.nearNodes.filter((c): c is string => typeof c === 'string') : [],
      }))
    : [];
  const week = isObj(raw.week) && typeof raw.week.from === 'string' && typeof raw.week.to === 'string' && DATE_RE.test(raw.week.from) && DATE_RE.test(raw.week.to)
    ? { from: raw.week.from, to: raw.week.to } : null;
  const brief = isObj(raw.brief) ? raw.brief : {};
  const d: Digest = {
    week, through: str(raw.through), nodes, assetsAdded,
    brief: { movers: lines(brief.movers), queue: lines(brief.queue), fleet: lines(brief.fleet) },
    generated: str(raw.generated),
  };
  // Not a digest: no week, no nodes and no brief.
  return d.week || Object.keys(nodes).length || d.brief.movers.length || d.brief.queue.length || d.brief.fleet.length ? d : null;
}

/** The Mondays the index lists, newest last. Accepts an array of dates, an array of objects with a date, or `{ weeks: [...] }`. */
export function parseWeeks(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : isObj(raw) && Array.isArray(raw.weeks) ? raw.weeks : [];
  const out = list
    .map((w): string | null => {
      if (typeof w === 'string') return DATE_RE.test(w.slice(0, 10)) ? w.slice(0, 10) : null;
      if (!isObj(w)) return null;
      const d = str(w.date) ?? str(w.built) ?? str(w.monday) ?? (isObj(w.week) ? str(w.week.from) : null) ?? str(w.from);
      return d && DATE_RE.test(d.slice(0, 10)) ? d.slice(0, 10) : null;
    })
    .filter((d): d is string => d !== null);
  return [...new Set(out)].sort();
}

// ------------------------------------------------------------------ rows

export interface NodeRow {
  code: string;
  /** False when the digest has no numbers for this code (not a node it covers, or no digest yet). */
  known: boolean;
  spread7: number | null;
  /** Mean spread over the 4 weeks, and the change of the last week against it as a fraction (0.12 is +12%). Null when it cannot be told. */
  spread28: number | null;
  spreadChange: number | null;
  /** Last five weeks of spread7, oldest first (two points at least, or null). */
  spark: number[] | null;
  mtd: number | null;
  mtdLastYear: number | null;
  mtdChange: number | null;
  pct30: number | null;
  /** Percentile points gained since the 30 days before (positive is up). */
  rankMoved: number | null;
  /** Batteries that appeared near this node since the last refresh. */
  added: AssetAdded[];
}

const frac = (now: number | null, then: number | null): number | null => (now === null || then === null || !(Math.abs(then) > 1e-9) ? null : (now - then) / Math.abs(then));

export function nodeRow(code: string, digest: Digest | null, history: Digest[] = []): NodeRow {
  const n = digest?.nodes[code];
  const series = history.map((h) => h.nodes[code]?.spread7 ?? null).filter((v): v is number => v !== null);
  const spark = series.length >= 2 ? series.slice(-5) : n && n.spread28 !== null && n.spread7 !== null ? [n.spread28, n.spread7] : null;
  return {
    code, known: !!n,
    spread7: n?.spread7 ?? null, spread28: n?.spread28 ?? null, spreadChange: frac(n?.spread7 ?? null, n?.spread28 ?? null),
    spark, mtd: n?.mtd ?? null, mtdLastYear: n?.mtdLastYear ?? null, mtdChange: frac(n?.mtd ?? null, n?.mtdLastYear ?? null),
    pct30: n?.pct30 ?? null,
    rankMoved: n && n.pct30 !== null && n.pct30Prev !== null ? Math.round((n.pct30 - n.pct30Prev) * 10) / 10 : null,
    added: digest ? digest.assetsAdded.filter((a) => a.nearNodes.includes(code)) : [],
  };
}

// ------------------------------------------------------------------ data

export const HISTORY_WEEKS = 5;
const DIGEST_PATH = 'digest/latest.json';

export interface DigestState {
  loading: boolean;
  /** The newest digest; null when the site has none yet. */
  latest: Digest | null;
  /** The digests of the last five weeks, oldest first, the newest included. */
  history: Digest[];
}

/** `digest/latest.json`, then the files of the last weeks listed in `digest/index.json` for the sparklines. */
export function useDigest(): DigestState {
  const latest = useLive<unknown>(DIGEST_PATH);
  const index = useLive<unknown>('digest/index.json');
  const weeks = useMemo(() => parseWeeks(index.data).slice(-HISTORY_WEEKS), [index.data]);
  // Fixed number of hooks, one per slot, so the hook order never changes.
  const w = (i: number) => (weeks.length > i ? `digest/${weeks[i]}.json` : null);
  const f0 = useLive<unknown>(w(0)), f1 = useLive<unknown>(w(1)), f2 = useLive<unknown>(w(2)), f3 = useLive<unknown>(w(3)), f4 = useLive<unknown>(w(4));
  const parsedLatest = useMemo(() => parseDigest(latest.data), [latest.data]);
  const history = useMemo(() => {
    const list = [f0, f1, f2, f3, f4].map((f) => parseDigest(f.data)).filter((d): d is Digest => d !== null);
    // The newest digest always ends the series, even when the index does not list it yet.
    if (parsedLatest && !list.some((d) => d.week?.from === parsedLatest.week?.from && d.generated === parsedLatest.generated)) list.push(parsedLatest);
    return list.slice(-HISTORY_WEEKS);
  }, [f0.data, f1.data, f2.data, f3.data, f4.data, parsedLatest]); // eslint-disable-line react-hooks/exhaustive-deps
  const loading = latest.loading || (index.loading && !latest.data);
  return { loading, latest: parsedLatest, history };
}
