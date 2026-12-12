// The report file (reports/nodes/<CODE>.json, written by Step 2) and everything the page derives from it. Pure functions only.
// Contract: docs/PLAN_V7.md, "Shared contracts". Monthly values are $/kW for that month, net of degradation cost; a month that is not
// complete is null. `plan` is the day-ahead plan settled at real time, `pf` is perfect foresight.
import { DURATIONS, PREMIUM_WINDOW_MONTHS, TIERS, BOTTOM_TIER, type Dur, type TierLabel } from './config';

export type Triple = [p90: number, p50: number, p10: number];
export interface RangeEntry { pf: Triple; plan: Triple; years: number[]; months: number }
export interface MonthlyEntry { pf: (number | null)[]; plan: (number | null)[] }

export interface ReportFile {
  code: string;
  /** "node" for a resource node. A hub or load zone has no premium over a hub and is not ranked. */
  kind: string;
  hub: string | null;
  lz: string | null;
  county: string | null;
  lat: number | null;
  lon: number | null;
  /** Last day with prices in this report, YYYY-MM-DD. */
  through: string;
  years: Record<string, Partial<Record<string, MonthlyEntry>>>;
  /** Percentile by duration, then year. */
  pct: Partial<Record<string, Record<string, number>>>;
  /** Premium over hub by duration: [YYYY-MM, $/kW] for each month on file. */
  premium: Partial<Record<string, [string, number | null][]>>;
  range: Partial<Record<string, RangeEntry | null>>;
  generated?: string;
  source?: string;
  asOf?: string;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isTriple = (x: unknown): x is Triple => Array.isArray(x) && x.length === 3 && x.every(isNum);
const monthly = (x: unknown): (number | null)[] | null => (Array.isArray(x) && x.length === 12 && x.every((v) => v === null || isNum(v)) ? (x as (number | null)[]) : null);

/** Reads a report file defensively: a missing or odd part is dropped, a file that is not a report gives null. */
export function parseReport(raw: unknown): ReportFile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.code !== 'string' || typeof r.through !== 'string') return null;
  const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  const years: ReportFile['years'] = {};
  for (const [y, byDur] of Object.entries((r.years ?? {}) as Record<string, Record<string, { pf?: unknown; plan?: unknown }>>)) {
    for (const [d, e] of Object.entries(byDur ?? {})) {
      const pf = monthly(e?.pf);
      const plan = monthly(e?.plan);
      if (pf && plan) (years[y] ??= {})[d] = { pf, plan };
    }
  }
  const pct: ReportFile['pct'] = {};
  for (const [d, byYear] of Object.entries((r.pct ?? {}) as Record<string, Record<string, unknown>>)) {
    const clean = Object.fromEntries(Object.entries(byYear ?? {}).filter(([, v]) => isNum(v))) as Record<string, number>;
    if (Object.keys(clean).length) pct[d] = clean;
  }
  const premium: ReportFile['premium'] = {};
  for (const [d, rows] of Object.entries((r.premium ?? {}) as Record<string, unknown>)) {
    if (!Array.isArray(rows)) continue;
    const clean = rows.filter((x): x is [string, number | null] => Array.isArray(x) && /^\d{4}-\d{2}$/.test(String(x[0])) && (x[1] === null || isNum(x[1])));
    if (clean.length) premium[d] = [...clean].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  const range: ReportFile['range'] = {};
  for (const [d, e] of Object.entries((r.range ?? {}) as Record<string, Partial<RangeEntry> | null>)) {
    range[d] = e && isTriple(e.pf) && isTriple(e.plan) ? { pf: e.pf, plan: e.plan, years: Array.isArray(e.years) ? e.years.filter(isNum) : [], months: isNum(e.months) ? e.months : 0 } : null;
  }
  const num = (v: unknown): number | null => (isNum(v) ? v : null);
  return {
    code: r.code, kind: str(r.kind) ?? 'node', hub: str(r.hub), lz: str(r.lz), county: str(r.county), lat: num(r.lat), lon: num(r.lon),
    through: r.through, years, pct, premium, range,
    generated: str(r.generated) ?? undefined, source: str(r.source) ?? undefined, asOf: str(r.asOf) ?? undefined,
  };
}

/** The report index (reports/index.json): every code that has a report. */
export function parseReportIndex(raw: unknown): string[] | null {
  const c = (raw as { codes?: unknown } | null)?.codes;
  return Array.isArray(c) ? c.filter((x): x is string => typeof x === 'string') : null;
}

export const isNode = (r: ReportFile): boolean => r.kind === 'node';

// ---------------------------------------------------------------- years

/** "2026 YTD" for the year the data stops inside of, else "2025". A report whose data reaches Dec 31 has no partial year. */
export function yearTag(year: number, through: string): string {
  const [ty, tm, td] = through.split('-').map(Number);
  const full = tm === 12 && td === 31;
  return year === ty && !full ? `${year} YTD` : String(year);
}

/** "a", "a and b", "a, b and c". */
export function joinList(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Years that have a percentile for this duration, ascending. */
export function pctYears(r: ReportFile, dur: Dur): number[] {
  return Object.keys(r.pct[String(dur)] ?? {}).map(Number).sort((a, b) => a - b);
}

/** Every year with a percentile for any duration, ascending (the rank chart's x axis). */
export function allPctYears(r: ReportFile): number[] {
  const s = new Set<number>();
  for (const d of DURATIONS) pctYears(r, d).forEach((y) => s.add(y));
  return [...s].sort((a, b) => a - b);
}

// ---------------------------------------------------------------- rank

/** Tier of a percentile: Top 10%, Top 25%, Top half or Bottom half. */
export function tierOf(pct: number): TierLabel {
  return TIERS.find((t) => pct >= t.min)?.label ?? BOTTOM_TIER;
}

/** "Top X%" as a whole number: 100 minus the percentile, rounded up, never below 1. */
export function topPercent(pct: number): number {
  return Math.max(1, Math.ceil(100 - pct));
}

// ---------------------------------------------------------------- premium

export interface PremiumStats {
  /** Months with a value. */
  months: number;
  /** Months where the node beat its hub. */
  above: number;
  /** Mean of the latest `PREMIUM_WINDOW_MONTHS` months with a value; null when there are none. */
  recent: number | null;
  /** How many months that mean covers (fewer than the window when the file is short). */
  recentMonths: number;
  first: string | null;
  last: string | null;
}

export function premiumStats(rows: readonly [string, number | null][] | undefined): PremiumStats {
  const have = (rows ?? []).filter((r): r is [string, number] => r[1] !== null);
  const recent = have.slice(-PREMIUM_WINDOW_MONTHS);
  return {
    months: have.length,
    above: have.filter((r) => r[1] > 0).length,
    recent: recent.length ? recent.reduce((s, r) => s + r[1], 0) / recent.length : null,
    recentMonths: recent.length,
    first: have[0]?.[0] ?? null,
    last: have.at(-1)?.[0] ?? null,
  };
}

/** "+$1.23" or "−$0.40": the sign is always shown. */
export function signedUsd(v: number | null, digits = 2): string {
  if (v === null || !Number.isFinite(v)) return '–';
  const s = Math.abs(v).toFixed(digits);
  return `${v < 0 && /[1-9]/.test(s) ? '−' : '+'}$${s}`;
}

/** "2024-03" to "Mar 2024". */
export function monthLabel(m: string, months: readonly string[]): string {
  const [y, mm] = m.split('-').map(Number);
  return `${months[mm - 1]} ${y}`;
}

// ---------------------------------------------------------------- range

/** $/kW-yr to $/kW-month. */
export const perMonth = (v: number): number => v / 12;
