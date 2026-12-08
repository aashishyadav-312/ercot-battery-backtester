// Sentences for Economics (v6 Step 9), built from inputs so the numbers in them are never typed.
import { usd } from '../../data/format';
import { isBaseWhatIf, type WhatIf } from '../solve/whatif';

/** The note under the breakeven chart: what the power cost does to it. */
export function powerCostNote(powerCostPerKw: number): string {
  return powerCostPerKw > 0
    ? `With a power cost of ${usd(powerCostPerKw, 0)}/kW, which is spread over more kWh as the battery gets longer.`
    : 'With no power cost, the whole installed cost is in the energy cost.';
}

/** "What-if on past prices, not a forecast: daily spreads at 70%, the 10 best days removed." Null with no what-if. */
export function whatIfNote(w: WhatIf): string | null {
  if (isBaseWhatIf(w)) return null;
  const parts: string[] = [];
  if (w.spreadScale !== 1) parts.push(`daily spreads at ${Math.round(w.spreadScale * 100)}%`);
  if (w.dropTopDays > 0) parts.push(`the ${w.dropTopDays} best ${w.dropTopDays === 1 ? 'day' : 'days'} removed`);
  return `What-if on past prices, not a forecast: ${parts.join(', ')}.`;
}

/** The toll-equivalent tile's one line. */
export const TOLL_NOTE = 'Year-one revenue spread evenly over 12 months. A yardstick for comparing with a tolling offer, not a quote: real tolls price in risk, terms and operating limits.';
