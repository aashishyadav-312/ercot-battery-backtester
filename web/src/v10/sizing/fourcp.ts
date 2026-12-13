// 4CP charges avoided (V10 Step 2). The interval types and `countedSpan` live in ./fourcpTypes (moved from the removed Data Center engine in Step 4).
//
// Same rule as the removed Data Center engine: for each 4CP interval the cut held is the smallest, over the intervals the engine counts,
// of min(site load, battery discharge - battery charge), floored at 0. Value = rate x cut in kW.
import { countedSpan, type FourCpInterval, type FourCpYear } from './fourcpTypes';
import { LL_FOURCP } from '../config/largeload';

export type { FourCpInterval, FourCpYear };

export interface FourCpGrid {
  /** Start of the first interval, ms since epoch (UTC), and the interval length in ms. */
  startMs: number;
  stepMs: number;
}

export interface FourCpCut {
  month: number;
  label: string;
  cutMw: number;
  valueUsd: number;
  /** False when the counted span is not fully inside the grid, so no cut can be shown. */
  inGrid: boolean;
}

export interface FourCpAvoided {
  totalUsd: number;
  cuts: FourCpCut[];
}

/**
 * Charges avoided by the battery's net discharge (MW per interval, discharge minus charge, on `grid`). `loadMw` is a number or one
 * value per interval; the cut never counts more than the site load. `ratePerKw` is $/kW per 4CP interval (default: config).
 */
export function fourCpAvoided(
  fourCp: FourCpYear,
  grid: FourCpGrid,
  netDischargeMw: ArrayLike<number>,
  loadMw: number | ArrayLike<number>,
  ratePerKw: number = LL_FOURCP.value,
): FourCpAvoided {
  const n = netDischargeMw.length;
  const loadAt = (i: number) => (typeof loadMw === 'number' ? loadMw : loadMw[i]);
  const cuts: FourCpCut[] = fourCp.intervals.map((iv) => {
    const [from, to] = countedSpan(iv);
    const first = Math.ceil((from - grid.startMs) / grid.stepMs);
    const last = Math.ceil((to - grid.startMs) / grid.stepMs); // exclusive: intervals whose start is in [from, to)
    const inGrid = first >= 0 && last <= n && last > first;
    let cut = 0;
    if (inGrid) {
      cut = Infinity;
      for (let i = first; i < last; i++) cut = Math.min(cut, loadAt(i), netDischargeMw[i]);
      cut = Math.max(0, cut);
    }
    return { month: iv.month, label: iv.label, cutMw: cut, valueUsd: cut * 1000 * ratePerKw, inGrid };
  });
  return { totalUsd: cuts.reduce((a, c) => a + c.valueUsd, 0), cuts };
}
