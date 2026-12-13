// Constants for the Large load page (V10 Step 3). Rules, costs and input bounds live in ../config/largeload.json (via largeload.ts);
// this file holds what only the page needs: the address, the default node, animation timing and the words next to the numbers.
// No result number is typed here. Every figure on the page comes from price files, the solver or the config.
import { LL_FIELDS } from '../config/largeload';

/** Where the page lives (Step 4 wires the route). */
export const LARGE_LOAD_PATH = 'battery/large-load';

/** The node the page opens on when the address names none: a hub, so the first answer needs no search. */
export const DEFAULT_LOC = 'HB_NORTH';

/** Reserve floors the earnings chart solves (percent of battery energy), from config. */
export const RESERVE_FLOORS: readonly number[] = LL_FIELDS.rf.options;

/** Round-trip efficiency and wear cost the solver uses: the same as Battery > Run. */
export const RUN_RTE = 0.85;
export const RUN_DEG_USD_PER_MWH = 10;

/** The animation walks the events one at a time. `ms` is how long one event stays on screen at each speed. */
export const SPEEDS = [
  { id: '1', label: '1x', ms: 1400 },
  { id: '4', label: '4x', ms: 350 },
  { id: '16', label: '16x', ms: 90 },
] as const;
export type SpeedId = (typeof SPEEDS)[number]['id'];
export const DEFAULT_SPEED: SpeedId = '4';
/** Share of an event's time the gauge takes to drain (the rest it holds the full charge). */
export const DRAIN_SHARE = 0.7;

/** Days in the strip: a year is 53 week columns of 7 days. */
export const STRIP_WEEKS = 53;
/** Curtailed hours that fill a day cell completely. */
export const STRIP_FULL_HOURS = 8;

/** Events at or below this share of the battery's energy still short count as covered (rounding). */
export const COVER_EPS_MWH = 1e-6;

/** Where the print rules switch on (set on <html> while the page is open). */
export const PRINT_ATTR = 'data-largeload-print';
export const PRINT_SETTLE_MS = 350;

export const EVENTS = { view: 'largeload-view', csv: 'largeload-csv', print: 'largeload-print', play: 'largeload-play', call: 'largeload-call' } as const;

/** The proxy sentence under the year strip (the plan asks for it in one line). */
export const PROXY_LINE =
  "Proxy: an interval is curtailed when the real-time price at the node's load zone is at or above the trigger. ERCOT does not publish when it would curtail a flexible load.";

/** What the earnings chart is, in one line each. */
export const EARNINGS_NOTE =
  'Solved on past prices with perfect foresight, so it is a ceiling, not a promise. The battery serves the load first during curtailment and keeps its reserve floor the rest of the time. Served energy earns nothing and wears the battery. Prices are taken as they were: a battery big enough to move them (hundreds of MW or more) would earn less.';
export const FOURCP_NOTE =
  'The 4CP part is what the schedule happens to hold at the four peak intervals of that year. A schedule built to hold them could save more.';
export const WAIT_NOTE =
  "Waiting costs a one-off sum: the value of earlier power times the months without it. The page spreads that sum over the battery's life at the same rate as its capital, so all three bars are yearly costs you can compare.";

/** The verdict's one-at-a-time swing: each input moves this many percent down and up. */
export const SWING_PCT = 20;

/** Narrowest verdict bar, as a share of the widest, so a tiny cost still shows. */
export const MIN_BAR = 0.02;
