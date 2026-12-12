// Studio, any node, live (PLAN_V6 Step 4). Pure functions: price coverage for every location, the address, the three example
// chips, the section anchors, the calendar chart's cells and the headline sentence. The page (StudioView.tsx) only draws them.
import type { PriceIndex } from '../../data/loader';
import { heroFor, type Hero } from '../../data/hero';
import { yearRange } from '../../data/studio';
import { locName } from '../../data/site';
import type { IndexRun, NodesFile, Run } from '../../data/types';
import { PRECOMPUTED, formQuery, type Coverage, type CustomForm } from '../../custom/params';
import type { NodesIndex } from '../prices';
import { liveReachesFurther } from '../prices/reach';
import { compareQuery, scenarioQuery, type CompareEntry } from '../scenario/scenario';
import { whatIfQuery, type WhatIf } from '../solve/whatif';


/* ------------------------------------------------------------------ coverage */

/**
 * First and last day with prices for every location-year: the built-in files as listed in data/prices/index.json, then each node
 * year from nodes/index.json (a node year runs from January 1 to that year's `through`). The built-in entry wins when both exist,
 * unless the node files reach a later day (the year to date: the built-in files are not refreshed, the node files are).
 * Without a nodes index only the built-in ten are covered.
 */
export function buildCoverage(builtIn: PriceIndex, nodes: NodesIndex | null): Coverage[] {
  // A built-in year that the shared files carry further (the year to date, refreshed monthly) takes the shared files' days.
  const out: Coverage[] = builtIn.files.map((f) => (liveReachesFurther(nodes, f.location, f.year, f.rt_last_day)
    ? { location: f.location, year: f.year, first: `${f.year}-01-01`, last: nodes!.years[String(f.year)].through }
    : { location: f.location, year: f.year, first: f.rt_first_day, last: f.rt_last_day }));
  const have = new Set(out.map((c) => `${c.location}:${c.year}`));
  for (const [year, y] of Object.entries(nodes?.years ?? {})) {
    for (const l of y.locations) {
      if (have.has(`${l.code}:${year}`)) continue;
      out.push({ location: l.code, year: Number(year), first: `${year}-01-01`, last: y.through });
    }
  }
  return out;
}

/** Years a location has prices for, ascending. */
export const yearsOf = (location: string, coverage: Coverage[]): number[] =>
  coverage.filter((c) => c.location === location).map((c) => c.year).sort((a, b) => a - b);

/** True when a location's prices for a year stop before December 31: a year to date, whose figures are scaled to 365 days. */
export function isPartYear(location: string, year: number, coverage: Coverage[]): boolean {
  const c = coverage.find((x) => x.location === location && x.year === year);
  return !!c && c.last < `${year}-12-31`;
}

/* ------------------------------------------------------------------ address */

/** Parameters the scenario owns; every other parameter in the address (`date`, `b`, `mode`) is left as it is. */
const SCENARIO_KEYS = new Set(['loc', 'year', 'from', 'to', 'mw', 'dur', 'rte', 'deg', 'soc', 'strat', 'ws', 'wd', 'cmp']);

/**
 * The address query for these inputs: every `CustomForm` field, plus `ws`, `wd` and `cmp` carried over from the address now, plus
 * whatever else the address holds. Always the full scenario, so a reload (or a pasted link) reproduces the page.
 */
export function studioQuery(form: CustomForm, current: string): string {
  const cur = new URLSearchParams(current);
  const base = new URLSearchParams(formQuery(form));
  for (const k of ['ws', 'wd', 'cmp']) {
    const v = cur.get(k);
    if (v) base.set(k, v);
  }
  const out = new URLSearchParams(scenarioQuery(base.toString()));
  for (const [k, v] of cur) if (!SCENARIO_KEYS.has(k)) out.set(k, v);
  return out.toString();
}

/** The address query with `ws`, `wd` and `cmp` set to what the page holds (a default or empty value leaves the key out). */
export function withExtras(current: string, whatIf: WhatIf, cmp: CompareEntry[]): string {
  const q = new URLSearchParams(current);
  for (const k of ['ws', 'wd', 'cmp']) q.delete(k);
  for (const [k, v] of Object.entries(whatIfQuery(whatIf))) q.set(k, v);
  const list = compareQuery(cmp);
  if (list) q.set('cmp', list);
  return q.toString();
}

/** `#/battery/day?<scenario>&date=2025-07-14`: where a day of the table or the calendar goes. */
export function dayHref(form: CustomForm, current: string, date: string): string {
  const q = new URLSearchParams(studioQuery(form, current));
  q.delete('date');
  q.set('date', date);
  return `#/battery/day?${q}`;
}

/* ------------------------------------------------------------------ section anchors */

export const SECTIONS = [
  { id: 'summary', label: 'Summary' },
  { id: 'months', label: 'Months' },
  { id: 'days', label: 'Days' },
  { id: 'operation', label: 'Operation' },
  { id: 'plan', label: 'Plan vs perfect' },
  { id: 'stack', label: 'Stack' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

/* ------------------------------------------------------------------ try one */

export interface Example {
  id: 'hub' | 'node' | 'quick';
  label: string;
  patch: Partial<CustomForm>;
}

const wholeYear = (location: string, year: number, index: IndexRun[], coverage: Coverage[]) => yearRange(location, year, index, coverage) ?? {};

/** A full-year precomputed run is one that is not annualized. */
function latestFullYear(index: IndexRun[]): number | null {
  const years = index.filter((r) => !r.annualized).map((r) => r.year);
  return years.length ? Math.max(...years) : null;
}

/**
 * Three chips that set the scenario, labelled from data: the best hub of the latest full year at four hours, the top node of the
 * latest all-node file, and the current location at one hour with no degradation cost. A chip that has no data behind it is left out.
 */
export function exampleChips(index: IndexRun[], coverage: Coverage[], allNodes: NodesFile | null, form: CustomForm): Example[] {
  const out: Example[] = [];
  const year = latestFullYear(index);
  const four = PRECOMPUTED.durations[PRECOMPUTED.durations.length - 1];
  const deg = PRECOMPUTED.degs[PRECOMPUTED.degs.length - 1];
  if (year != null) {
    const hubs = index.filter((r) => r.year === year && r.location_type === 'hub' && r.duration_h === four && r.deg_cost_per_mwh === deg && !r.annualized);
    const best = hubs.sort((a, b) => b.revenue_per_kw_year - a.revenue_per_kw_year)[0];
    if (best) {
      out.push({
        id: 'hub', label: `Best hub of ${year}: ${locName(best.location)}, ${four} hours`,
        patch: { location: best.location, durationH: four, degCost: deg, rtePct: PRECOMPUTED.rtePct, socPct: PRECOMPUTED.socPct, ...wholeYear(best.location, year, index, coverage) },
      });
    }
  }
  if (allNodes) {
    const y = allNodes.meta.year;
    const top = [...allNodes.nodes].sort((a, b) => a.rank - b.rank).find((n) => coverage.some((c) => c.location === n.code && c.year === y));
    if (top) {
      out.push({
        id: 'node', label: `Top node of ${y}: ${top.code}, ${allNodes.meta.duration_h} hours`,
        patch: {
          location: top.code, durationH: allNodes.meta.duration_h, degCost: allNodes.meta.deg_cost_per_mwh, rtePct: allNodes.meta.rte * 100,
          socPct: PRECOMPUTED.socPct, ...wholeYear(top.code, y, index, coverage),
        },
      });
    }
  }
  out.push({ id: 'quick', label: `${locName(form.location)} at 1 hour, no degradation cost`, patch: { durationH: 1, degCost: 0 } });
  return out;
}

/* ------------------------------------------------------------------ headline */

/** The one-sentence headline the Research Revenue page built from data (best month, else how concentrated the revenue was). */
export function headline(run: Run, form: CustomForm): Hero | null {
  return heroFor('revenue', run, { location: form.location, duration: form.durationH, year: Number(form.startDate.slice(0, 4)), deg: form.degCost }, null);
}

/* ------------------------------------------------------------------ calendar */

export interface CalendarCell {
  date: string;
  /** Column: weeks across, counted from the week of the run's first day. */
  week: number;
  /** Row: 0 Monday to 6 Sunday. */
  weekday: number;
  /** $/kW that day. */
  value: number;
}

const DAY_MS = 86_400_000;
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
const mondayIndex = (ms: number) => (new Date(ms).getUTCDay() + 6) % 7;

/** One cell per day of the run: weeks across (Monday first), weekdays down, with the day's revenue per kW. */
export function calendarCells(run: Run): CalendarCell[] {
  if (!run.daily.date.length) return [];
  const kw = run.meta.power_mw * 1000;
  const start = utc(run.daily.date[0]);
  const startMonday = start - mondayIndex(start) * DAY_MS;
  return run.daily.date.map((date, i) => {
    const ms = utc(date);
    return { date, week: Math.floor((ms - startMonday) / (7 * DAY_MS)), weekday: mondayIndex(ms), value: run.daily.revenue[i] / kw };
  });
}

