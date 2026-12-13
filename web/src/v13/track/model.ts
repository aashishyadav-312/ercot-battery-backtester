// Reading and summing the track record files (v13 Step 1 shapes). Pure functions: no fetching, no React.
import { MONTHS, pct } from '../../data/format';
import { HIT_TOLERANCE, TARGET_HIT_RATE } from './config';

export type Strat = 'pf' | 'plan';
/** [P90 (downside), P50, P10 (upside)] in $/kW for the month. */
export type Range = [number, number, number];

export interface PublishedRef { month: string; file: string; published: string; url: string }
export interface TrackIndex { hubs: string[]; durations: number[]; published: PublishedRef[]; backtestLabel: string }

export interface PublishedMonth {
  month: string;
  published: string;
  units: string;
  methodLines: string[];
  /** hub, then duration in hours, then strategy. */
  hubs: Record<string, Record<string, Partial<Record<Strat, Range>>>>;
}

export interface ScoreRow {
  month: string;
  hub: string;
  dur: number;
  strategy: Strat;
  range: Range;
  actual: number;
  inside: boolean;
  below: boolean;
  above: boolean;
  late?: boolean;
}

export interface Tally { n: number; inside: number; below: number; above: number; hitRate: number; belowRate: number; aboveRate: number }

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRange = (v: unknown): v is Range => Array.isArray(v) && v.length === 3 && v.every(isNum);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseIndex(raw: unknown): TrackIndex | null {
  if (!isObj(raw) || !Array.isArray(raw.hubs) || !Array.isArray(raw.durations) || !Array.isArray(raw.published)) return null;
  const published = raw.published.filter((p): p is PublishedRef => isObj(p) && typeof p.month === 'string' && typeof p.file === 'string' && typeof p.published === 'string' && typeof p.url === 'string');
  const back = isObj(raw.backtest) && typeof raw.backtest.label === 'string' ? raw.backtest.label : '';
  return { hubs: raw.hubs.filter((h): h is string => typeof h === 'string'), durations: raw.durations.filter(isNum), published, backtestLabel: back };
}

export function parsePublished(raw: unknown): PublishedMonth | null {
  if (!isObj(raw) || typeof raw.month !== 'string' || !isObj(raw.hubs)) return null;
  const hubs: PublishedMonth['hubs'] = {};
  for (const [hub, byDur] of Object.entries(raw.hubs)) {
    if (!isObj(byDur)) continue;
    hubs[hub] = {};
    for (const [dur, cell] of Object.entries(byDur)) {
      if (!isObj(cell)) continue;
      const one: Partial<Record<Strat, Range>> = {};
      if (isRange(cell.pf)) one.pf = cell.pf;
      if (isRange(cell.plan)) one.plan = cell.plan;
      hubs[hub][dur] = one;
    }
  }
  const lines = isObj(raw.method) && Array.isArray(raw.method.lines) ? raw.method.lines.filter((l): l is string => typeof l === 'string') : [];
  return { month: raw.month, published: typeof raw.published === 'string' ? raw.published : '', units: typeof raw.units === 'string' ? raw.units : '', methodLines: lines, hubs };
}

function parseRows(list: unknown): ScoreRow[] {
  if (!Array.isArray(list)) return [];
  return list.filter((r): r is ScoreRow =>
    isObj(r) && typeof r.month === 'string' && typeof r.hub === 'string' && isNum(r.dur) && (r.strategy === 'pf' || r.strategy === 'plan')
    && isRange(r.range) && isNum(r.actual) && typeof r.inside === 'boolean' && typeof r.below === 'boolean' && typeof r.above === 'boolean');
}

/** backtest.json keeps its rows in `cells`, scores.json in `scores`. */
export const parseBacktest = (raw: unknown): ScoreRow[] => (isObj(raw) ? parseRows(raw.cells) : []);
export const parseScores = (raw: unknown): ScoreRow[] => (isObj(raw) ? parseRows(raw.scores) : []);

/** "2027-01" to "Jan 2027". */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return MONTHS[m - 1] ? `${MONTHS[m - 1]} ${y}` : month;
}
/** "2025-03" to "Mar 25" (chart axis). */
export function monthShort(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return MONTHS[m - 1] ? `${MONTHS[m - 1]} ${String(y).slice(2)}` : month;
}

export const rowsFor = (rows: ScoreRow[], f: { dur?: number; strategy?: Strat; hub?: string }): ScoreRow[] =>
  rows.filter((r) => (f.dur == null || r.dur === f.dur) && (f.strategy == null || r.strategy === f.strategy) && (f.hub == null || r.hub === f.hub));

export function tally(rows: ScoreRow[]): Tally | null {
  if (!rows.length) return null;
  const inside = rows.filter((r) => r.inside).length;
  const below = rows.filter((r) => r.below).length;
  const above = rows.filter((r) => r.above).length;
  const n = rows.length;
  return { n, inside, below, above, hitRate: inside / n, belowRate: below / n, aboveRate: above / n };
}

export const monthsIn = (rows: ScoreRow[]): string[] => [...new Set(rows.map((r) => r.month))].sort();

/**
 * One line on how the ranges have held, from the share of results inside P90 to P10. When the misses fall mostly on one side the
 * ranges sat too high (or too low) rather than too narrow, and the line says so: widening would not fix that.
 */
export function reading(t: Tally): string {
  const diff = t.hitRate - TARGET_HIT_RATE;
  if (Math.abs(diff) <= HIT_TOLERANCE) return `About right: ${pct(t.hitRate)} of results landed inside the range, against a target of ${pct(TARGET_HIT_RATE)}.`;
  if (diff > 0) return `Too wide so far: ${pct(t.hitRate)} landed inside, more than the ${pct(TARGET_HIT_RATE)} the range is built to hold.`;
  const sides = `${pct(t.belowRate)} below P90, ${pct(t.aboveRate)} above P10`;
  const side = t.belowRate >= 2 * t.aboveRate
    ? `Most misses fell below the downside case (${sides}): the ranges have sat too high, so read P90 as optimistic, not as a floor.`
    : t.aboveRate >= 2 * t.belowRate
      ? `Most misses rose above the upside case (${sides}): the ranges have sat too low, so P10 has not been a ceiling.`
      : `Misses fell on both sides (${sides}): the ranges have been too narrow.`;
  return `Held less often than it should: ${pct(t.hitRate)} landed inside, short of the ${pct(TARGET_HIT_RATE)} target. ${side}`;
}

/**
 * A warning to print beside next month's range when its record says the ranges have sat on one side: null when the record is about
 * right, too wide, or has no rows. `where` names the record ("in the backtest", "in months published in advance").
 */
export function caution(t: Tally | null, where: string): { title: string; body: string } | null {
  if (!t || t.hitRate >= TARGET_HIT_RATE - HIT_TOLERANCE) return null;
  const expect = pct((1 - TARGET_HIT_RATE) / 2);
  if (t.belowRate >= 2 * t.aboveRate) {
    return {
      title: 'This method has run high',
      body: `${where[0].toUpperCase()}${where.slice(1)} at this length and strategy, the month came in below P90 in ${pct(t.belowRate)} of hub-months and above P10 in ${pct(t.aboveRate)}; each should happen about ${expect} of the time. Read P90 as optimistic, not as a floor. The record is below.`,
    };
  }
  if (t.aboveRate >= 2 * t.belowRate) {
    return {
      title: 'This method has run low',
      body: `${where[0].toUpperCase()}${where.slice(1)} at this length and strategy, the month came in above P10 in ${pct(t.aboveRate)} of hub-months and below P90 in ${pct(t.belowRate)}; each should happen about ${expect} of the time. The record is below.`,
    };
  }
  return {
    title: 'These ranges have been too narrow',
    body: `${where[0].toUpperCase()}${where.slice(1)} at this length and strategy, only ${pct(t.hitRate)} of hub-months landed inside P90 to P10, against about ${pct(TARGET_HIT_RATE)}. The record is below.`,
  };
}

/** The scenario's strategy ('pf' or 'da') in track file terms. */
export const stratOf = (s: string): Strat => (s === 'da' || s === 'plan' ? 'plan' : 'pf');

/** The published duration closest to `h`. */
export function nearestDur(durs: number[], h: number): number {
  return durs.reduce((best, d) => (Math.abs(d - h) < Math.abs(best - h) ? d : best), durs[0] ?? h);
}

/** One range per hub for a duration and strategy, in the index's hub order. Hubs with no range are left out. */
export function rangesFor(m: PublishedMonth, hubs: string[], dur: number, strategy: Strat): { hub: string; range: Range }[] {
  return hubs.flatMap((hub) => { const r = m.hubs[hub]?.[String(dur)]?.[strategy]; return r ? [{ hub, range: r }] : []; });
}

/** Rows for one hub's past-months chart: scored publications win over the backtest for the same month. Sorted by month. */
export function monthSeries(backtest: ScoreRow[], live: ScoreRow[], f: { hub: string; dur: number; strategy: Strat }): { row: ScoreRow; live: boolean }[] {
  const byMonth = new Map<string, { row: ScoreRow; live: boolean }>();
  for (const r of rowsFor(backtest, f)) byMonth.set(r.month, { row: r, live: false });
  for (const r of rowsFor(live, f)) byMonth.set(r.month, { row: r, live: true });
  return [...byMonth.values()].sort((a, b) => a.row.month.localeCompare(b.row.month));
}
