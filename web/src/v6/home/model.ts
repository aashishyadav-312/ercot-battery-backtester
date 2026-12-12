// Home. Pure functions: where each headline figure links to and the three tour targets. (V7 removed the hub ranking and the four tool cards.)
// The page (pages/Home.tsx and the files beside this one) only draws them, so a test can rebuild every address from the results files.
import { PRECOMPUTED, formQuery, FORM_DEFAULTS, type CustomForm } from '../../custom/params';
import type { HomeModel } from '../../data/home';
import type { IndexRun } from '../../data/types';
import { compareQuery, scenarioQuery } from '../scenario/scenario';
import { reportHash } from '../../v7/nodes/links';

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
    // A year-to-date run file: Battery solves the same days (its coverage reaches the same day), so the link reproduces the figure.
    startDate: m.through ? `${m.year}-01-01` : run?.first_day ?? `${m.year}-01-01`,
    endDate: m.through ?? run?.last_day ?? `${m.year}-12-31`,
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
 * the best node opens its report.
 */
export function figureLinks(m: HomeModel, index: IndexRun[]): FigureLinks {
  const west = m.west && m.houston
    ? hashFor('battery', homeForm(m, index, 'HB_WEST'), { cmp: compareQuery([{ location: 'HB_HOUSTON', year: m.year, durationH: m.durationH }]) })
    : null;
  const kept = m.houston?.kept != null ? hashFor('battery', homeForm(m, index, 'HB_HOUSTON', 'da'), { [STUDIO_SECTION_PARAM]: 'plan' }) : null;
  const best = m.best ? reportHash(m.best.node.code, { durationH: m.durationH }) : null;
  return { west, kept, best };
}

/* ------------------------------------------------------------------ tour */

/** The three targets of the tour, in order: the search box, the top nodes list and the Nodes tab. */
export const TOUR_ANCHORS = ['hero-search', 'home-range', 'tab-nodes'] as const;
