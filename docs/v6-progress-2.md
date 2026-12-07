STATUS: done

What changed
- `web/src/v6/prices/index.ts`: `listLocations`, `priceFileUrl` (built-in file first, then `nodes/<year>/`), `loadPrices` (parsed files cached, last 8). A missing or unreadable `nodes/index.json` means built-ins only.
- `web/src/v6/solve/`: `index.ts` (the contract: `runYear`, `runDay`, `useRun`, `NO_WHATIF`), `pool.ts` (workers, chunking, cancel, cache), `worker.ts` + `tasks.ts` (what a worker runs), `whatif.ts`, `day.ts`, `useRun.ts`.
- `web/src/custom/runner.ts`, additive: `runCustom` is now `summarizeRun(solveDays(...))`. New exports `daySlices`, `solveDay`, `solveDays`, `summarizeRun`, types `DaySlice`, `SolvedDay`, `RunChunk`, `PriceTransform`. Output checked byte-identical to before on two runs (HB_HOUSTON 2025 full year; RHESS2_ESS1 2024 partial, 4 h, 50% start). `client.ts` and the old worker are untouched.

Decisions
- Pool size `max(1, min(6, cores - 1))`, workers start on first use and load HiGHS at once. Chunks are calendar months; the main thread sends the parsed price file with each chunk, so own-price files (Step 8) can use the same path.
- Cancel works by lane: a run cancels the previous run in its lane (`runYear` default 'year', `runDay` 'day'); `useRun` gives each component its own lane, so Studio and a compare view do not cancel each other. Added `opts.lane` and `opts.signal` to the contract.
- Cache: solved chunks by inputs + spread scale (30), results by that + best days removed (30), days (60), all keyed with the data version. Changing only `wd` re-summarizes with no new solve.
- Partial results cover the finished months from the start, in date order. `useRun` keeps the last full result on screen (status 'loading') rather than a partial one; partials show only when there is nothing else.
- Spread scale: applied to filled prices of each local day, RT and DA each around their own mean; s = 1 returns the same array (exact base). Drop best days: zeroes revenue, gross, degradation, DA-plan revenues on the n best PF days; cycles, energy, average prices and heatmap stay as solved.
- `parseWhatIf` / `whatIfQuery` read and write `ws` (50 to 150 %) and `wd` (0 to 30), limits in `WHATIF_LIMITS`.
- `runDay` applies the spread scale only (dropping best days is a year-level rule). `DayDetail` adds `socStartMwh`; `socMwh` is end of interval. Plan rows hold the hourly plan for each 15-minute interval, settled at RT, degradation on net discharge, as the year run does.

Tests (38 new, all pass)
- `v6/solve/pool.test.ts`: chunking, pool size, progress and partials, cancel (busy workers replaced), signal abort, cache and `wd` reuse, error; parity with real HiGHS over 60 days (HB_HOUSTON 2025-03-01 to 04-29): day rows equal exactly, metrics within 1e-6; s = 1, n = 0 equal the base run exactly.
- `v6/solve/whatif.test.ts`, `day.test.ts` (incl. DST day, 50% start charge), `useRun.test.tsx`, `v6/prices/prices.test.ts`.
- Re-ran `src/custom` (incl. Python parity), `pages/Studio.test.tsx`, `src/live`.

Measured (Chromium, 4 cores, dev server, HB_HOUSTON 2025, 2 h, both strategies)
- 1 worker: 0.85 s warm (1.38 s cold). Pool of 3: 0.34 s warm (1.02 s cold). Target was under 3 s.

Unverified
- Nothing imports `v6/solve` yet (Studio switches in Step 4), so the production build tree-shakes the new worker out; its bundling follows the same pattern as `custom/client.ts`.
- No preview deploy exists (Step 0 decision). See it by running the tests above.
