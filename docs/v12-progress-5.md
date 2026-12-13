STATUS: done

V12 Step 5 (Dec 13, 2026): removals. Branch `v12-5-remove` off `v12` (754fe63).

What changed (two commits, each easy to revert)
- `Remove revenue stack by year`: Market > Trends lost the chart (`StackCard`). Deleted `v4/StackByYear.tsx` and its test, `yearStacks`, `YearStack`, `totalRange` and `stackCsv` from `v4/stack.ts` (and their cases in `stack.test.ts`), and `STACK_DURATIONS` from `v4/config.ts`. Kept: `StackNote`, `useStackSet`, `isUpperBoundYear`, `yearTag`, the stack files and the Method "Revenue stack" section, which Battery > Run, the Nodes map and the site card still use. Learn and Method copy that sent readers to "Market, Trends" for the stack now say Battery, Run (and Fleet asset pages).
- `Move Basis to Market > Constraints`: the second-location picker and Basis section left `v6/markets/PricesPage.tsx` for `v6/markets/BasisPanel.tsx` (`BasisPanel`, same code and tests). New route `constraints` (`#/market/constraints`, label Constraints) in `shell/route.ts` and `App.tsx`; `resolveHash` sends any Prices address that carries `b` (including `b=`) to Constraints with the query as written. Prices keeps one link ("Compare ... with another location (basis)", `data-testid="basis-link"`).
- Placeholder page `web/src/v12/constraints/ConstraintsPage.tsx`: header, ScenarioBar and `<BasisPanel />` only.

Handoff to Step 4 (owns `web/src/v12/`)
- Replace the placeholder body: build the constraints view (month picker, table, map) and keep `<BasisPanel />` as the "basis next to the constraint" part. Do not re-create the route; it exists. Update the page intro copy (it says "constraints" but describes basis only), and Learn's Market line for Constraints (`pages/Learn.tsx`).
- `numbers.test.ts` scans `v6/` automatically (BasisPanel is covered); add `v12/` there as the plan says.

Decisions
- Kept the basis code (`basisParam.ts`, `basis()` in `stats.ts`, charts) because Step 4 needs it; only its mount point moved. This is a move, not a deletion, so no test was dropped: the `basis section` cases moved to `BasisPanel.test.tsx` and Prices tests now check the section is gone.
- Old links keep working: an address with `b` redirects (route test added). Cleared `b=` goes along too.

Removed or changed tests
- `StackByYear.test.tsx` deleted (chart is gone); `stack.test.ts` "years and ranges" cases for the deleted helpers replaced by the `yearTag` case; `TrendsPage.test.tsx` stack test replaced by one checking no stack chart.
- Sub-tab lists updated in `route.test.ts`, `Learn.test.tsx`, `shell.test.tsx`, `terms.test.ts`, `search.test.ts`.

Gates (Dec 13): `tsc` clean; `npm test` 1,504 pass after the last fix (baseline 1,512; the difference is the deleted stack tests net of new ones); `npm run build` main chunk 1,232.19 kB (baseline 1,231.84 kB, +0.35 kB for the new route); `check-no-fixture` passes. Browser check on the built app: `#/market?...&b=HB_NORTH` lands on `#/market/constraints?...` with the heading Constraints; Trends shows two cards.
