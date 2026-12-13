// Sentences for Economics (v6 Step 9), built from inputs so the numbers in them are never typed.
import { usd } from '../../data/format';
import { isBaseWhatIf, type WhatIf } from '../solve/whatif';

/** The note under the breakeven chart: what the power cost does to it. */
export function powerCostNote(powerCostPerKw: number): string {
  return powerCostPerKw > 0
    ? `With a power cost of ${usd(powerCostPerKw, 0)}/kW, which is spread over more kWh as the battery gets longer.`
    : 'With no power cost, the whole installed cost is in the energy cost.';
}

/** "What-if on past prices, not a forecast: daily spreads at 70%." Null with no what-if. */
export function whatIfNote(w: WhatIf): string | null {
  if (isBaseWhatIf(w)) return null;
  return `What-if on past prices, not a forecast: daily spreads at ${Math.round(w.spreadScale * 100)}%.`;
}
