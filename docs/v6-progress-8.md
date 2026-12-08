STATUS: done

What changed (all inside Studio Battery, `#/studio`)
- What if card (`web/src/v6/whatif/WhatIfCard.tsx`) at the end of the inputs panel: "Daily price spreads" 50 to 150% (`ws`) and "Remove the best days" 0 to 30 (`wd`), with Reset. Bounds are `WHATIF_LIMITS` from Step 2.
- While either is off its default Studio runs the what-if and the base (two `useRun` calls; the pool caches the chunks, so dragging back is instant). Chips like "-31% vs base" sit under both totals and the six operating figures (`whatif/delta.ts`, only when both runs are done). Months chart draws the what-if bars with the base as dashed lines; the running total is replaced by `CumulativeBoth` (what-if and base). Banner "What-if on past prices, not a forecast." with Reset.
- Compare (`web/src/v6/compare/`): "Add to compare" (up to 3, no duplicates) writes `cmp`. A Compare section appears with a table (perfect foresight, day-ahead plan, capture rate, cycles, top-10-day share, spread captured, days covered), one column per scenario (main first), overlaid monthly and cumulative lines, Remove and Make main (the old main takes the slot). Removed from the page: Compare presets and Hub vs the nodes near it (code left in `studio/parts.tsx`, unreferenced, for Step 11).
- Use my prices (`whatif/ownCsv.ts`, `OwnPricesCard.tsx`, `prices/own.ts`): one CSV, hourly (8,760 / 8,784) or quarter-hour (35,040 / 35,136) rows, with or without a header, first row Jan 1 00:00 Central. Runs as location `MY_PRICES`. Template download. Clear errors for wrong counts, non-numbers, extra columns.
- Saved scenarios (`whatif/saved.ts`, `Toolbar.tsx`): Save stores the scenario query under an automatic name in localStorage (try/catch, cap 20, newest first); Saved menu loads or deletes.

Decisions
- Address now written by an effect from form, what-if and cmp (`studioQuery` plus `withExtras` in `studio/model.ts`), not inside `set`.
- Compare columns share every input, the what-if and (same year) the date range; another year runs whole. Figures are per kW so power never matters.
- My prices: the solver sees the code `MY_PRICES~<revision>` so a second upload never reuses cached results; `loadPrices` checks `prices/own.ts` first (small additive change to `prices/index.ts`, a Step 2 file). Hourly input is held flat across each hour; day ahead is the hourly mean of the upload (the card says so). The file is not in the address, so a reload or saved link forgets it; My prices cannot be added to compare.
- Upload year: the scenario's year when the row count fits it, else the nearest earlier year with the right length.
- Chips use percent of base, and points for shares (capture rate, top-10 share).

Tests: `whatif/ownCsv.test.ts`, `saved.test.ts`, `StudioWhatIf.test.tsx` (address round trip and what reaches `useRun`, chips, compare columns, add/remove/make main, upload, saved cap); `studio/StudioView.test.tsx` (old Compare presets test replaced). Full suite 91 files, 1109 pass; tsc and build clean.
Checked in a browser on the real solver: HB_WEST 2025 at 70% spreads showed -39% vs base; compare and a 8,760-row upload ran.

Unverified: dark theme and 360 px layout of the new blocks; live site (needs `nodes/index.json` from the preview deploy).
See it: `#/studio?loc=HB_WEST&year=2025&dur=2&ws=70&wd=5&cmp=KEECHI_U1:2025:2` on the preview.
