// Home (PLAN_V6 Step 10). Pure functions: where each headline figure links to, the hub ranking with its year, length and plan
// switches, the data behind the four small charts, and the five tour targets. The page (pages/Home.tsx and the files beside this one)
// only draws them, so a test can rebuild every address and number from the results files.
import { PRECOMPUTED, formQuery, FORM_DEFAULTS, type CustomForm } from '../../custom/params';
import { DURATIONS, HUBS } from '../../data/loader';
import { monthlyBars } from '../../data/studio';
import type { HomeModel } from '../../data/home';
import type { IndexRun, NodeRec, NodesFile, Run, WalkDay, Walkthrough } from '../../data/types';
import { compareQuery, scenarioQuery } from '../scenario/scenario';

/* ------------------------------------------------------------------ scenario of the page */

/** The run the page's three figures come from: a hub, the all-node run's year, length and degradation cost, over the run's own days. */
export function homeForm(m: HomeModel, index: IndexRun[], location: string, strategy: CustomForm['strategy'] = 'pf'): CustomForm {
  const run = index.find((r) => r.location === location && r.year === m.year && r.duration_h === m.durationH && r.deg_cost_per_mwh === m.deg);
  return {
    ...FORM_DEFAULTS,
    location,
    durationH: m.durationH,
    degCost: m.deg,
    rtePct: Math.round(m.rte * 100),
    socPct: PRECOMPUTED.socPct,
    startDate: run?.first_day ?? `${m.year}-01-01`,
    endDate: run?.last_day ?? `${m.year}-12-31`,
    strategy,
  };
}

/** `#/<page>?<scenario>` for a form, with extra parameters (`cmp`, `at`) put in. */
function hashFor(path: string, form: CustomForm, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams(scenarioQuery(formQuery(form)));
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return `#/${path}?${q}`;
}

/** Studio at the section whose card a link points to (`at` is read by Studio and removed from the address once it has scrolled). */
export const STUDIO_SECTION_PARAM = 'at';

export interface FigureLinks { west: string | null; kept: string | null; best: string | null }

/**
 * Each headline figure opens the tool that reproduces it:
 * West against Houston opens Studio at West with Houston in `cmp`; the share kept opens Studio at Houston, at Plan vs perfect;
 * the best node opens the Atlas on that node.
 */
export function figureLinks(m: HomeModel, index: IndexRun[]): FigureLinks {
  const west = m.west && m.houston
    ? hashFor('studio', homeForm(m, index, 'HB_WEST'), { cmp: compareQuery([{ location: 'HB_HOUSTON', year: m.year, durationH: m.durationH }]) })
    : null;
  const kept = m.houston?.kept != null ? hashFor('studio', homeForm(m, index, 'HB_HOUSTON', 'da'), { [STUDIO_SECTION_PARAM]: 'plan' }) : null;
  const best = m.best ? `#/atlas?${new URLSearchParams({ loc: m.best.node.code })}` : null;
  return { west, kept, best };
}

/* ------------------------------------------------------------------ hub ranking */

export type RankStrategy = 'pf' | 'da';

export interface RankRow {
  code: string;
  /** $/kW-yr for the chosen plan. */
  value: number;
  pf: number;
  da: number | null;
  kept: number | null;
  /** The address of Studio at this hub with the pills' year, length and plan. */
  href: string;
}

/** Years with a run for every hub at this length and degradation cost, oldest first. A year with a missing hub is left out. */
export function rankingYears(index: IndexRun[], durationH: number, deg: number): number[] {
  const years = [...new Set(index.filter((r) => r.location_type === 'hub').map((r) => r.year))].sort((a, b) => a - b);
  return years.filter((y) => HUBS.every((h) => index.some((r) => r.location === h && r.year === y && r.duration_h === durationH && r.deg_cost_per_mwh === deg)));
}

/** Lengths with a run for every hub in this year at this degradation cost. */
export function rankingDurations(index: IndexRun[], year: number, deg: number): number[] {
  return DURATIONS.filter((h) => HUBS.every((c) => index.some((r) => r.location === c && r.year === year && r.duration_h === h && r.deg_cost_per_mwh === deg)));
}

/** True when the year is year to date only (its revenue is scaled up to 365 days). */
export const isPartialYear = (index: IndexRun[], year: number): boolean => index.some((r) => r.year === year && r.annualized);

/** Hubs ranked by the chosen plan, highest first. A plan with no day-ahead figure ranks last. */
export function hubRanking(index: IndexRun[], year: number, durationH: number, deg: number, strategy: RankStrategy, rtePct: number): RankRow[] {
  const rows: RankRow[] = [];
  for (const code of HUBS) {
    const r = index.find((x) => x.location === code && x.year === year && x.duration_h === durationH && x.deg_cost_per_mwh === deg);
    if (!r) continue;
    const da = r.da_rt_revenue_per_kw_year ?? null;
    const form: CustomForm = { ...FORM_DEFAULTS, location: code, durationH, degCost: deg, rtePct, socPct: PRECOMPUTED.socPct, startDate: r.first_day, endDate: r.last_day, strategy };
    rows.push({ code, pf: r.revenue_per_kw_year, da, kept: r.capture_rate ?? null, value: strategy === 'da' ? da ?? -Infinity : r.revenue_per_kw_year, href: hashFor('studio', form) });
  }
  return rows.sort((a, b) => b.value - a.value);
}

/* ------------------------------------------------------------------ the four small charts */

/** Atlas card: the five best nodes of the all-node file. */
export function topNodes(nodes: NodesFile, n = 5): NodeRec[] {
  return [...nodes.nodes].sort((a, b) => a.rank - b.rank).slice(0, n);
}

/** Studio card: revenue by month of the default scenario's run (perfect foresight), in $/kW. */
export function monthBars(run: Run): { month: number; value: number | null }[] {
  return monthlyBars(run, 'pf');
}

/** The result file of the default scenario's hub run, or null when the index has none. */
export function runFileFor(index: IndexRun[], m: HomeModel, location = 'HB_HOUSTON'): string | null {
  return index.find((r) => r.location === location && r.year === m.year && r.duration_h === m.durationH && r.deg_cost_per_mwh === m.deg)?.file ?? null;
}

/**
 * Day replay card: the best day of the scenario, with its prices and what the battery did, from the walkthrough file. Only when that
 * file was solved for the same hub, year, length and degradation cost as the page's scenario; otherwise there is no day to draw.
 */
export function bestDayFor(w: Walkthrough | null, m: HomeModel, location = 'HB_HOUSTON'): WalkDay | null {
  if (!w) return null;
  const same = w.meta.location === location && w.meta.year === m.year && w.meta.duration_h === m.durationH && w.meta.deg_cost_per_mwh === m.deg;
  if (!same) return null;
  const top = w.days.filter((d) => d.kind === 'top');
  return top.length ? top.reduce((a, b) => (b.revenue > a.revenue ? b : a)) : null;
}

/** The address of Day replay on that best day. */
export function dayLink(m: HomeModel, index: IndexRun[], date: string, location = 'HB_HOUSTON'): string {
  return hashFor('studio/day', homeForm(m, index, location), { date });
}

/** The default scenario at Studio, Markets and the Atlas, for the card buttons. */
export function toolLinks(m: HomeModel, index: IndexRun[], location = 'HB_HOUSTON') {
  const form = homeForm(m, index, location);
  return { atlas: '#/atlas', studio: hashFor('studio', form), day: hashFor('studio/day', form), markets: hashFor('markets', form) };
}

/* ------------------------------------------------------------------ tour */

/** The five targets of the tour, in order: the search box, the Atlas tab, the Studio card, the Day replay card and the Markets tab. */
export const TOUR_ANCHORS = ['hero-search', 'tab-atlas', 'card-studio', 'card-day', 'tab-markets'] as const;
