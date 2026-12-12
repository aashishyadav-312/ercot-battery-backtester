// Settings for the Fleet page. Nothing here is a result: addresses, bounds, defaults and the words that qualify every number.

/** Where the monthly scorecard lives in the shared data (`fleet/` on branch data-live, built by scripts/build_fleet.py). */
export const FLEET_INDEX_PATH = 'fleet/index.json';
export const monthPath = (month: string): string => `fleet/${month}.json`;

/** Milliseconds each month stays on screen while the bubble chart plays. */
export const PLAY_MS_PER_MONTH = 1000;

/** ERCOT posts a day of battery data this many days after it happened (60-day disclosure reports). */
export const DISCLOSURE_LAG_DAYS = 60;
/** Plan rule 5: data older than 45 days is flagged. For Fleet the 60-day lag comes first, so the flag starts after both. */
export const STALE_AFTER_DAYS = 45;

/** An energy capture above this share is flagged in the table: usually a node mismatch or a part month (assumption: true). */
export const CAPTURE_FLAG = 1.1;

/** Rows the ranked table shows before "Show more". */
export const PAGE_ROWS = 25;

/** Bubble sizes: diameter in pixels is `min + perSqrtMw * sqrt(MW)`, so area follows MW. */
export const BUBBLE = { min: 8, perSqrtMw: 1.4 } as const;
/** The y axis stops at this percentile of all capture values (outliers are drawn on the edge), and never below `floor`. */
export const CAPTURE_AXIS = { percentile: 0.99, floor: 1.1, step: 0.1 } as const;
/** The x axis stops at this percentile of all opportunity values: a few nodes offer $20 to $45/kW-month in a month and would squeeze
 * the rest of the fleet (median about $3.50) into the left edge. Batteries past it are drawn on the edge; the tooltip has the real value. */
export const OPPORTUNITY_AXIS = { percentile: 0.99 } as const;

/** Battery length buckets for the filter, in hours: `lo` inclusive, `hi` exclusive. */
export const DURATION_BUCKETS = [
  { id: 'short', label: 'Under 1.5 h', lo: 0, hi: 1.5 },
  { id: 'mid', label: '1.5 to 2.5 h', lo: 1.5, hi: 2.5 },
  { id: 'long', label: 'Over 2.5 h', lo: 2.5, hi: Infinity },
] as const;
export type DurationId = (typeof DURATION_BUCKETS)[number]['id'];

/** The four ERCOT load zones, in reading order. Anything else is drawn as "Other". */
export const ZONES = ['LZ_NORTH', 'LZ_HOUSTON', 'LZ_SOUTH', 'LZ_WEST'] as const;
export const UNKNOWN_ZONE = 'LZ_OTHER';

/** Said on every Fleet screen, beside the numbers. */
export const NOT_INCLUDED: readonly string[] = [
  'Tolls, hedges and other bilateral deals.',
  'Uplift, fees and settlement adjustments.',
  'Energy delivered when ancillary services were called.',
  'Charging-cost details beyond energy bought at the node price.',
];

/** "Report a wrong match" goes to the person who runs Chargeline. */
export const WRONG_MATCH_MAILTO = 'mailto:aashish.yadav@duke.edu?subject=Chargeline%20Fleet%3A%20wrong%20match';

export const SOURCE_LINE = "Estimated from ERCOT's public 60-day SCED and day-ahead disclosure reports (NP3-965-ER and NP3-966-ER) and market prices.";
