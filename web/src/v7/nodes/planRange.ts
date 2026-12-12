// The one place the Nodes map and screener call the month-block resampler. See docs/PLAN_V7.md ("Range (month-block resampling)").
import type { RangeFn } from './summary';

export const planRange: RangeFn = () => null;
