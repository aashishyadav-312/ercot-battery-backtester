STATUS: done

V7 Step 6 (range simulator), Dec 12, 2026. See it on any node report at https://aashishyadav-312.github.io/ercot-battery-backtester/v7/#/nodes/report?loc=<CODE>&rd=2 once Step 2 publishes `reports/nodes/<CODE>.json`. Until then the card says "No range for this node yet."

What changed (all in `web/src/v7/range/`, plus two lines in `shell/numbers.test.ts`)
- `ranges.ts`: `mulberry32`, `monthBlockRange` (month-block resampling, 10,000 draws, seed 20261212), `dotValues`. Reproduces the plan test vector (44.20 / 52.30 / 62.40) and the first three draws.
- `monthly.ts`: report-file types (`RangeReport`, a subset of the Step 2 contract), `valuesFromReport`, `monthlyFromDays` (a month counts when 90% of its days were solved; plan months count days the plan did not skip).
- `useRerun.ts`: "more batteries nearby". Every year on file for the node goes through `runYear` (v6 pool) with `spreadScale = 1 - rs/100`, one lane per year, per-year progress, then months are rebuilt. 85% round trip, $10/MWh, SOC 0, as the site defaults.
- `DotPlot.tsx` + `dots.ts`: SVG quantile dot plot, 100 dots per row. Dots fall left to right over about 1.5 s when the plot is 30% on screen; on a change of what-if they glide from old to new places (0.9 s); reduced motion draws them in place. "Replay" button.
- `RangeCard.tsx`: Plan row, Perfect foresight row, a lighter hub row when the hub history starts before the node's, P90 (downside) / P50 / P10 (upside) markers, past years as ticks (complete years only), table in $/kW-yr and $/kW-month, CSV, segmented control 0/10/20/30% (`rs`, kept in the address), banner "What-if on past prices: daily spreads cut by N%. Not a forecast.", per-year progress while it reruns, old answer faded meanwhile, error message if a year fails.
- `cut.ts`: `parseCut`, `writeCut` (keeps other parameters; anything but 0/10/20/30 is 0).

Decisions
- Props unchanged (`code`, `dur`); the card loads its own `reports/nodes/<CODE>.json` and the hub's file with `useLive`. The `rs` choice is the card's, so Step 5 only has to keep the query.
- At 0% the card computes the range from the file's monthly values (not the file's `range` field); a test shows it equals the plan's test vector to 2 decimals. Rerun months are not scaled up when 90% to 99% of days solved, same as the file rule.
- A year with a month missing (a partial year) is not drawn as a tick, its total is not comparable.
- Axis does not start at zero (it is a dot plot, not bars). Marker labels turn inwards at the plot edge; at 360 px the long "(downside)" names show in the table header instead of on the plot.
- Hub row does not move with `rs` (it is the reference).
- Step 5 may want to share its report type with `monthly.ts` `RangeReport`; the Step 8 review can merge the two.

Tests: `ranges.test.ts` (test vector, null rules, determinism), `monthly.test.ts`, `dots.test.ts`, `RangeCard.test.tsx` (file range equals plan vector, `rs` reaches `runYear` with `spreadScale` 0.8 and the right params, banner, address round trip, errors, hub row, reduced motion, dots start above their place). 36 new tests.
Gates: tsc, `vitest run src/v7 src/shell` (317 pass), `npm run build`, `check-no-fixture` all pass.
Checked in a real browser with fixture report files for HB_HOUSTON built from the built-in runs, at 1100 and 360 px: rerun at 20% took under 9 s for 3 years and shifted P50 from 26 to 18 (plan). Screenshots not committed.
Unverified: the real Step 2 files (shape taken from the plan); dark mode (colours come from the chart tokens, not looked at); timing of a 4 h rerun for a node with 5 years.
