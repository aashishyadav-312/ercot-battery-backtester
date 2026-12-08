STATUS: done

What changed
- Economics (`#/studio/economics`) now reads the shared scenario from the address (`ScenarioBar`, any location, year, battery) instead of the top-bar selectors. Its revenue is the precomputed run when the inputs match one (as Studio), else the solver pool. `App.tsx`: `SELECTOR_PAGES` is empty and Economics is lazy-loaded (two one-line edits to a Step 3 file; the second keeps the solver out of the first load).
- **Best length** card at the top (`v6/sizing/BestLength.tsx`): the scenario at 0.5, 1, 2, 3, 4, 6, 8 h through the pool (cached); bars of revenue $/kW-yr and a line of NPV $/kW by length, best NPV highlighted; breakeven energy cost by length; "Use this length" writes `dur`. Energy cost and power cost inputs sit on the card and in Assumptions (same state).
- **Range across years**: new revenue source `rev=range`, offered when the location has two or more years. Every year is run over the days it has; low, middle, high by revenue (even count: mean of the two middle years, labelled). Table of NPV, IRR, breakeven; band chart of cumulative cash flow. Tiles use the middle case. Partial years say "YTD, annualized".
- **Capacity fade** %/yr in Assumptions. **Toll equivalent** tile (year-one revenue / 12, $/kW-month) with its caveat.
- **What-if aware**: `ws`/`wd` go to every run (scenario, lengths, years); presets are skipped; a line beside the revenue source says "What-if on past prices, not a forecast" (and that Full stack / Data Center figures ignore it).
- `data/economics.ts` (additive): optional `powerCostPerKw`, `fade`, `capacityFactor`, `installedPerKw`, `tollPerKwMonth`; tornado rows for power cost and fade only when set.

Decisions
- Power cost default is $0/kW (`v6/sizing/config.ts`, placeholder, cost form from NREL ATB). With 0 the existing turnkey $/kWh keeps its meaning and every existing number is unchanged; no unsourced split was invented.
- Fade is applied to revenue and to energy discharged (LCOS); augmentation restores capacity to 100% the year after it is paid. Fade 0 uses the old code path exactly.
- Range runs only start when the Range source is picked. Each batch run gets its own pool lane so runs do not cancel each other.
- `rev=range` is parsed and written in `v6/sizing/sizing.ts` around the v4 helpers; `v4/revenueSource.ts` is untouched.

Hand-checked NPV with power cost (test in `v6/sizing/sizing.test.ts`)
- 2 h, energy $100/kWh, power $50/kW, 2-year life, 10%, no O&M, haircut or credit, revenue $150/kW-yr.
- Year 0 = -(100 x 2 + 50) = -250. NPV = -250 + 150/1.1 + 150/1.21 = -250 + 136.3636 + 123.9669 = 10.3306 $/kW.
- Breakeven energy cost = (260.3306 - 50) / 2 = 105.1653 $/kWh.

Tests: `v6/sizing/sizing.test.ts` (power cost, fade 0 = today, fade + augmentation, toll, best length max and tie, low/mid/high order, even count, `rev=range` round trip), `v6/sizing/runs.test.tsx`, `pages/Economics.v6.test.tsx`. `Economics.v4/v5` tests now mock the scenario revenue instead of `useSelectedRun`; one expectation changed: after the duration change the Energy NPV is costed at the new 1 h (it was 2 h because the old mock never changed). `data/economics.test.ts` unchanged and passing. Best length and Range card added to `shell/numbers.test.ts`.

Measured (local build, 4 cores): HB_HOUSTON 2025 best length done in about 4 s cold; KEECHI_U1 2025 3 h with what-if about 6 s. Range 2025 matches the preset run ($39.7/kW-yr). Main bundle 1,139 kB before, 1,091 kB after.

Unverified: the preview deploy itself (checked on a local production build: light desktop and dark 360 px, no horizontal scroll, no console errors).
See it: `#/studio/economics?loc=KEECHI_U1&year=2025&dur=3&deg=5&rev=range` on the preview.
