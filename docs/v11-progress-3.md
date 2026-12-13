STATUS: done

V11 Step 3 (Dec 13, 2026). Branch `v11-3-remove` off `v11` (cf970cf). Four commits, one per removal, so each is easy to revert.

## What changed
1. **Economics becomes Deal.** Page id `deal`, slug `deal`, label `Deal` (Battery: Run, Day, Deal, Large load). `#/battery/economics`, `#/studio/economics`, `#/research/economics` and the bare `#/economics` redirect to `#/battery/deal` with the query kept. `App.tsx` maps `deal` to the existing `pages/Economics` (lazy) until Step 2 replaces it: **Step 2 swaps the import in `App.tsx` for `v11/deal/DealPage` (default export) and moves/deletes `pages/Economics.*`.** The interim page header says "Deal". `state.tsx` no longer carries `rev`/`src` when the scenario changes. Learn lists Deal and Large load.
2. **Remove "Remove the best days" (`wd`).** `WhatIf` is now `{ spreadScale }`. Gone: the slider and field in `WhatIfCard`, `dropTopDays` (pool key and `adjust`, `runner.summarizeRun`'s `adjustDays`), `wd` in scenario/studio keys, saved-run names, compare note, `whatIfNote`, Method, glossary. Day replay did not need it. **Old links:** `resolveHash` takes `wd` out of every address (rest of the query kept as written) and returns `dropped` sentences; `AppProvider` exposes them as `notices`, `shell/RemovedNotice.tsx` shows them once (next navigation or Dismiss clears). The note points to the node report's P90.
3. **Remove the toll equivalent tile and the extra revenue sources.** Economics now has one source, energy from the backtest (perfect foresight). Removed: Full stack, Day-ahead plan, v6 Range across years (card, `rangeAcrossYears`, `rangeOutputs`, `rev=range`, `src=da`), `v4/revenueSource.ts`, `v4/useEconStack.ts`, `v6/sizing/RangeCard.tsx`, `TOLL_NOTE`, glossary "Toll equivalent", `RunRevenue.da/cyclesDa`, `pick()`, the plan argument of `lengthRows`. On Deal, `rev=stack|range` and `src=da` are dropped with a note (`REMOVED_PARAMS` in `shell/route.ts`; other values of `rev`/`src` are left alone so Step 2 can use them).
4. `RemovedNotice` component and tests.

## Kept for Steps 1 and 2 (do not delete)
- `tollPerKwMonth` and its test in `data/economics.ts` (year-one revenue / 12: the plan's starting toll). `cumulative()` in `v6/sizing/sizing.ts` and `bandOption` in `v6/sizing/charts.ts` (a low/mid/high band chart of cumulative cash flow; reusable for the fan chart, or delete if unused).
- Tornado, `BestLength`, capacity fade, `FADE`, `POWER_COST`, `lengthRows`, `bestLength`, `runRevenue`, `useScenarioRevenue`, `useRuns`.
- `whatIfNote`, `WHATIF_LIMITS.spreadPct`.

## Removed tests (and why)
- `v4/revenueSource.test.ts` (whole file): the module is gone.
- `pages/Economics.v4.test.tsx` (revenue pill, 8 tests): replaced by `Economics.v11.test.tsx` (4 tests: one source, no tile, no Full stack hint, old params ignored).
- `Economics.v6.test.tsx`: "Range across years" test, the toll tile assertion (the fade test stays as "Capacity fade").
- `v6/solve/whatif.test.ts`: `dropTopDays` block (3); `pool.test.ts`: dropped-days assertions inside two tests (renamed, rest kept); `sizing.test.ts`: range across years (2), revenue source in the address (1), day-ahead pick (1).
- `numbers.test.ts`: file list entry for the deleted `v6/sizing/RangeCard.tsx`.
- Added: route tests for `wd` and Deal `rev`/`src` (2), `RemovedNotice` (2), `parseWhatIf` ignores `wd`.

## Gates (from `web/`)
- `npx tsc --noEmit` clean; `npm run build` ok, main chunk 1,229.99 kB (was 1,235.04 kB); `check-no-fixture` passes. Full suite: 130 files, 1,435 pass, 1 skipped (baseline 1,451; the drop is the removed tests above, net of those added).
- Browser check (preview build): `#/battery/economics?...&wd=5&rev=stack&ws=80` opens `#/battery/deal?...&ws=80`, one note naming both removed options, no toll tile, no page errors.

## For Step 2 and Step 4
- Deal heading text still says Economics in `v10/largeload/*` ("Economics defaults") and `Method`/`Learn` prose in places; reword when Deal exists.
- `shell/numbers.test.ts` and `shell/stickyPanel.test.tsx` still point at `pages/Economics.*` (stickyPanel checks `pages/Economics.module.css`): update when files move.
