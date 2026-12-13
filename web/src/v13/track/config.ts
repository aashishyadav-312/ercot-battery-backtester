// Settings for Market > Track record: where the files live (the shared data's track/ folder) and how the page reads them.
// The files are written by scripts/build_track.py (v13 Step 1) and never change once published.
export const TRACK_INDEX_PATH = 'track/index.json';
export const TRACK_BACKTEST_PATH = 'track/backtest.json';
export const TRACK_SCORES_PATH = 'track/scores.json';
export const trackMonthPath = (file: string): string => `track/${file}`;

/** The range runs from P90 to P10, so by construction it should hold about 80% of the time. Source: the v13 plan (docs/PLAN_V13.md). */
export const TARGET_HIT_RATE = 0.8;
/** Synthetic months behind each range: `DRAWS` in model/track.py (the Method page quotes it). */
export const TRACK_DRAWS = 10_000;
/** A hit rate this close to the target (in percentage points as a fraction) reads as "about right". */
export const HIT_TOLERANCE = 0.05;

/** Past months appear one at a time on first view: milliseconds between two months. */
export const REVEAL_STEP_MS = 120;
