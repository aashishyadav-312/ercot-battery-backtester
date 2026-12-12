// Studio, any node, live (PLAN_V6 Step 4). Pure functions: price coverage for every location, the address, the section anchors, the calendar chart's cells and the headline sentence. The page (StudioView.tsx) only draws them.
import type { PriceIndex } from '../../data/loader';
import { heroFor, type Hero } from '../../data/hero';
import type { Run } from '../../data/types';
import { formQuery, type Coverage, type CustomForm } from '../../custom/params';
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

