// Numbers the Markets pages use that are not data. Kept here so no price level or percentile is typed into a page.

/** Price levels the duration curve calls out, in $/MWh. They mark ordinary scarcity pricing and the extreme intervals. */
export const HIGH_PRICE_LEVELS = [100, 1000] as const;

/** The duration curve's clipped view cuts the axis at this percentile of the prices. */
export const CLIP_PERCENTILE = 99;

/** KPI percentiles. */
export const LOW_PERCENTILE = 5;
export const HIGH_PERCENTILE = 95;

/** Daily spread histogram: how many bins. */
export const SPREAD_BINS = 20;

/** The duration curve draws at most this many points: the highest prices exactly, the rest thinned evenly. */
export const CURVE_EXACT_POINTS = 120;
export const CURVE_THINNED_POINTS = 700;

/**
 * Load-zone hub a node settles against when node_index.json does not name one. Source: ERCOT's trading hub definitions
 * (https://www.ercot.com/mktinfo/prices), as of 2026-12. The weather zones LZ_AEN, LZ_CPS and LZ_LCRA sit in the South hub area;
 * this is an assumption for the default only, and the picker lets the visitor choose any location.
 */
export const ZONE_HUB: Record<string, string> = {
  LZ_HOUSTON: 'HB_HOUSTON',
  LZ_NORTH: 'HB_NORTH',
  LZ_SOUTH: 'HB_SOUTH',
  LZ_WEST: 'HB_WEST',
  LZ_AEN: 'HB_SOUTH',
  LZ_CPS: 'HB_SOUTH',
  LZ_LCRA: 'HB_SOUTH',
};
