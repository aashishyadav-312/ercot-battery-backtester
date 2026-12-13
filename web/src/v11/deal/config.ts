// Constants for the Deal page (V11 Step 2). Finance conventions live in ../config/finance.json (via finance.ts) and battery inputs in
// data/economics.ts and v6/sizing/config.ts; this file holds what only the page needs: the address, input bounds that are not
// finance conventions, chart look and the words next to the numbers. No result number is typed here or in the page.
import { DEFAULTS } from '../../data/economics';
import { FADE, POWER_COST } from '../../v6/sizing/config';
import { FIN_FIELDS } from '../config/finance';
import { DEFAULT_DUR, DURATIONS, type Dur } from '../../v7/report/config';

export { DEFAULT_DUR, DURATIONS };
export type { Dur };

/** Where the page lives (`#/battery/deal`). */
export const DEAL_PATH = 'battery/deal';

/** The node the page opens on when the address names none: a hub, so the first answer needs no search. */
export const DEFAULT_LOC = 'HB_NORTH';

/** Revenue sources: the node's range from past years (default) or one yearly figure the visitor types. */
export const SOURCES = ['range', 'my'] as const;
export type Source = (typeof SOURCES)[number];
export const SOURCE_LABEL: Record<Source, string> = { range: 'Range from history', my: 'My numbers' };

/** "My numbers": one yearly revenue, $ per kW-yr. */
export const MY_REVENUE = { min: 0, max: 2000, step: 5 } as const;

/** Bounds of the battery inputs that are not finance conventions. Defaults are Economics' placeholders (data/economics.ts). */
export const BATTERY_FIELDS = {
  costPerKwh: { min: 0, max: 5000, step: 10, def: DEFAULTS.costPerKwh },
  powerCostPerKw: { min: POWER_COST.min, max: POWER_COST.max, step: POWER_COST.step, def: POWER_COST.defaultPerKw },
  omPerKwYr: { min: 0, max: 500, step: 1, def: DEFAULTS.omPerKwYr },
  augCostPerKwh: { min: 0, max: 5000, step: 5, def: DEFAULTS.augCostPerKwh },
  augYear: { min: 0, max: 40, step: 1, def: DEFAULTS.augYear },
  lifeYears: { min: 1, max: 40, step: 1, def: DEFAULTS.lifeYears },
  fadePct: { min: 0, max: FADE.max, step: FADE.step, def: FADE.defaultPct },
  declinePct: { min: 0, max: 50, step: 0.5, def: DEFAULTS.decline * 100 },
} as const;

export const FIELDS = FIN_FIELDS;

/** Debt cases, in the order they are drawn. */
export const DEBT_ORDER = ['tolled', 'p50', 'p90'] as const;
export const DEBT_LABEL = { tolled: 'Tolled', p50: 'Merchant P50, after haircut', p90: 'Merchant P90 (downside)' } as const;
export const DEBT_SHORT = { tolled: 'Tolled', p50: 'P50 after haircut', p90: 'P90' } as const;

/** How the merchant loan is sized: both lender tests (the lesser), or one alone. */
export const SIZING = ['min', 'p50', 'p90'] as const;
export const SIZING_LABEL = { min: 'Both tests', p50: 'P50 after haircut only', p90: 'P90 only' } as const;

/** Largest toll the break-even search looks at, $ per kW-month. Matches the maths (returns.ts `solveToll`). */
export const BREAK_EVEN_MAX = 100;

/** Dots shown beside the beat-share sentence: one per this many resampled years of the range is not needed, the share is drawn as a bar. */
export const SHARE_BAR_MIN = 0.02;

/** Page events counted in GoatCounter (a no-op where it is not loaded). */
export const EVENTS = { view: 'deal-view', csv: 'deal-csv', print: 'deal-print', call: 'deal-call', bestLength: 'deal-best-length' } as const;
export const PRINT_ATTR = 'data-deal-print';
export const PRINT_SETTLE_MS = 350;

/** Chart look (pixels and opacities, not results). */
export const STYLE = { bandOpacity: 0.16, tollWidth: 3, p50Width: 3, edgeWidth: 1, dashed: [5, 4] as [number, number], fanHeight: 340, debtHeight: 220 } as const;

/** Reading a past-years total as a toll: a toll is quoted per month, a range per year. */
export const MONTHS = 12;

export const PERCENT = 100;
export const BPS = 10_000;
