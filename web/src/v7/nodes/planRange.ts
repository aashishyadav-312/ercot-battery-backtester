// The one place the Nodes map and screener call the month-block resampler. See docs/PLAN_V7.md ("Range (month-block resampling)").
// Same draws and seed as a node report, so a node shows the same P50 on the map, in the screener and in its report.
import { monthBlockRange } from '../range/ranges';
import type { YearValues } from '../range/ranges';
import type { RangeFn } from './summary';

export const planRange: RangeFn = (byYear) => {
  const r = monthBlockRange(byYear as unknown as YearValues);
  return r ? { p90: r.p90, p50: r.p50, p10: r.p10 } : null;
};
