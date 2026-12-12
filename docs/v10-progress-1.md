STATUS: done

# V10 Step 1: engine (reserve floor and must-serve load)

Branch `v10-1-engine`. No UI, no data. Result with neither input is byte-identical to v9 (tests below).

## What changed
- `web/src/custom/dispatch.ts`: `optimizeDay(..., soc0Frac, extras?)`, `extras = { socMinMwh, mustServeMw }`.
  - `socMinMwh` (one number or one per interval): state of charge at the end of every interval is at least the floor. The day's start charge is raised to the floor at the start and end of the day (`startCharge`).
  - `mustServeMw` (per interval): no charging in that interval, discharge of at least that much, and the served energy is not a sale (revenue = price x (discharge - served - charge)). Degradation is charged on all discharge. Result gains `servedMw`, `servedMwh`, `shortMwh` only when a load is given.
  - `floorSchedule(floorMwh, serving, P, rte, dt)`: floor 0 while serving, and after an event no higher than the battery can have recharged from empty (so a floor never makes a day infeasible).
- `web/src/custom/runner.ts`: types `ReserveSpec { floorFrac }`, `MustServeSpec { mw, windows: [startMs, endMs)[] }` (UTC ms), `DaySupport`. `solveDay`, `solveDays` take `support`; `dayExtras` turns it into the day's arrays. The day-ahead plan keeps the floor all day and knows nothing of events. `DayRow` gains optional `servedMwh`, `shortMwh` (absent on days with no event).
- `web/src/v6/solve/`: `tasks.ts` (task carries `support`), `pool.ts` (every cache key includes it), `index.ts` and `day.ts` (`runYear(params, { reserve, mustServe })`, `runDay(params, date, whatIf, { reserve, mustServe })`, `DayInterval.serveMw/shortMw`).

## Decisions
- Must-serve is given as event windows (UTC ms), not a price trigger. Step 2's `curtail.ts` finds events from the load zone price and passes the windows; the engine has no rule of its own.
- Energy the battery cannot cover is allowed as a shortfall at $100,000/MWh instead of an infeasible day, so Step 3 can flash uncovered events. `shortMwh` is that shortfall.
- Days are solved one at a time, so a day that ends inside an event ends only as full as the battery can have recharged since (end charge range `[min(start, reach), start]`). The next day starts from its normal start charge again. Small bias, only on days with an event at the end.
- Floor in the pool: `reserve.floorFrac` is a share of energy (power x duration).

## Tests added
`custom/reserve.test.ts` (16): parity with no extras, floor 0 and zero load; Python value for the two-block day; floor held in every interval, per-interval floor, bad input; load served from storage with hand-checked 30 MWh, load first when selling pays more, shortfall `40 - 10 x sqrt(0.85)` MWh, event at end of day; `floorSchedule` values; floor with load; real prices (HB_HOUSTON, 3 days, 90 MWh served). `v6/solve/support.test.ts` (3): tasks without support when none given, cache keys apart, equals `solveDays`, `runDay`.

## Unverified / for Step 2 and 3
- Earnings use perfect foresight on the node's own price; the event windows come from the zone price. Day-ahead plan results with a load are floor-only.
- Interval-level sums in `RunChunk` (heatmap, average prices) count served energy as discharge.
