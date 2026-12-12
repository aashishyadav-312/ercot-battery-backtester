// Settings and wording rules for the node report (v7 Step 5). Nothing here is a result: values shown on the page come from the
// report file (reports/nodes/<CODE>.json), the batteries file and meta.json. Bounds, labels and thresholds live here so the page
// has no number typed into it (shell/numbers.test.ts).
import { RTCB_GO_LIVE } from '../../v4/config';
import { fmtDate } from '../../data/format';

/** Battery lengths a report is built for (docs/PLAN_V7.md, "Shared contracts"). */
export const DURATIONS = [1, 2, 4] as const;
export type Dur = (typeof DURATIONS)[number];
export const DEFAULT_DUR: Dur = 2;

/** "More batteries nearby": daily-spread cut in percent. `rs` in the address; Step 6 reads it. */
export const SPREAD_CUTS = [0, 10, 20, 30] as const;

/** Where the report files live in the shared data. */
export const reportPath = (code: string): string => `reports/nodes/${encodeURIComponent(code)}.json`;
export const REPORT_INDEX_PATH = 'reports/index.json';

/** Rank tiers by percentile (share of resource nodes that earned the same or less), best first. Plan V7: Top 10%, Top 25%, Top half, Bottom half. */
export const TIERS = [
  { label: 'Top 10%', min: 90 },
  { label: 'Top 25%', min: 75 },
  { label: 'Top half', min: 50 },
] as const;
export const BOTTOM_TIER = 'Bottom half';
export type TierLabel = (typeof TIERS)[number]['label'] | typeof BOTTOM_TIER;

/** Percentile guide lines on the rank chart (the tiers above, at their lower edge). */
export const RANK_GUIDES = TIERS.map((t) => ({ y: t.min, label: t.label }));

/** The premium tile is the mean of this many most recent complete months. */
export const PREMIUM_WINDOW_MONTHS = 12;

/** The premium chart starts here when a node has no older prices: the hub and zone history Step 1 backfills (docs/PLAN_V7.md, Step 1). */
export const HISTORY_START = '2022-01';
/** ERCOT's public API serves node prices from mid-December 2023. Checked Dec 12, 2026 (Step 1 probe). A node with older prices shows them. */
export const NODE_PRICES_FROM_NOTE = 'ERCOT’s public API has node prices from mid-December 2023, so earlier months are hub and zone prices only.';

/** RTC+B (real-time co-optimisation plus batteries) went live in ERCOT on this day. Source: src/v4/config.ts. */
export const RTCB = { date: RTCB_GO_LIVE, month: RTCB_GO_LIVE.slice(0, 7), label: `RTC+B · ${fmtDate(RTCB_GO_LIVE)}` } as const;

/** Rows of the nearby-batteries table on the printed sheet (the CSS in Report.module.css shows this many; keep them equal). */
export const PRINT_ROWS = 5;
/** Rows of the nearby-batteries table shown before "Show all". */
export const TABLE_ROWS_SHOWN = 10;

/** Map: the node's view is this many viewBox units wide (the whole state is 560), and the ring is the radius from batteries/config. */
export const MAP_VIEW_W = 100;
/** City labels on the node map: the biggest cities inside the view, at most this many. */
export const MAP_CITY_LABELS = 3;

/** The Print button waits this long for the charts to redraw at sheet width before it opens the dialog. */
export const PRINT_SETTLE_MS = 350;

/** Print page: where the report fits two sheets. */
export const PRINT_NOTE = 'Prepared from public ERCOT and EIA data. Ranges come from past prices, not a forecast.';

/** Analytics paths (GoatCounter events, plan V7: "Analytics"). */
export const EVENTS = { view: 'report-view', csv: 'report-csv', print: 'report-print', call: 'report-call' } as const;

/** Learn > Method, where the report's method is explained at length. */
export const METHOD_HASH = '#/learn/method';

/** How many synthetic years the range is built from (Step 2 and Step 6 agree on it). */
export const RESAMPLES = 10000;
/** Short names for the batteries' sources, by the id in assets/batteries.json. */
export const SOURCE_NAMES: Record<string, string> = { eia860m: 'EIA-860M', 'ercot-gis': 'ERCOT GIS report' };
