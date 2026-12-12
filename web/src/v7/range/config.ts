// Range simulator settings (docs/PLAN_V7.md, "Definitions"). Python (model/ranges.py, Step 2) and this folder must agree on
// the first four. Everything numeric that the screen needs lives here, so no result number or geometry is typed in JSX.

/** Resampled years drawn for a range. */
export const DRAWS = 10_000;
/** Seed of the mulberry32 stream. The date the range was specified: 2026-12-12. */
export const SEED = 20_261_212;
/** A month enters a range only when at least this share of its days were solved. */
export const COMPLETE_SHARE = 0.9;
/** A range needs this many calendar months with two or more years on file. */
export const MIN_MULTI_MONTHS = 6;

/** Dots in the quantile dot plot: each is one 100th of the sorted resampled years. */
export const DOTS = 100;
/** Choices of "more batteries nearby": the share of the daily spread that goes away (`rs` in the address). */
export const SPREAD_CUTS = [0, 10, 20, 30] as const;
export type SpreadCut = (typeof SPREAD_CUTS)[number];

/** Dot plot geometry, in pixels. */
export const PLOT = {
  /** Dot radius on wide and on narrow screens. */
  radius: { wide: 4.5, narrow: 3.5 },
  /** Width below which the narrow radius is used. */
  narrowBelow: 520,
  /** No stack of dots is taller than this; dots shrink to fit. */
  maxStack: 150,
  minRadius: 2,
  /** Space between touching dots. */
  dotGap: 0.5,
  /** Plot margins. */
  left: 12,
  right: 16,
  /** Space above a row for its P90, P50 and P10 labels, and below its baseline for the past-year ticks. */
  labelH: 46,
  tickH: 34,
  rowGap: 18,
  axisH: 30,
};

/** Animation, in milliseconds. */
export const MOTION = {
  /** All dots have landed after about this long on first view. */
  fall: 1500,
  /** One dot's own fall. */
  fallEach: 650,
  /** Old position to new position when the what-if changes. */
  shift: 900,
  shiftEach: 600,
  /** The fall starts when this share of the plot is on screen. */
  viewShare: 0.3,
};

/** Share of a month's days that must be solved before the month counts: shown in the method line. */
export const COMPLETE_PERCENT = COMPLETE_SHARE * 100;

/** Look of the dot plot (opacity, stroke and text sizes, in pixels). Not result numbers. */
export const STYLE = {
  dimmed: 0.35,
  ghost: 0.6,
  dashed: '4 3',
  titleH: 22,
  /** The P50 label sits this much higher than P90 and P10, so close markers do not collide. */
  labelRise: 13,
  fontSmall: 11,
  fontTitle: 12,
  /** Two levels of past-year labels, so neighbours do not overlap. */
  yearStagger: [20, 32],
  /** Labels closer than this (px) go on the second level. */
  yearGap: 34,
  /** Rough text width, to keep marker labels inside the plot: pixels per character, and characters in a value like " $120". */
  charW: 6,
  valueChars: 5,
};
