# V11 baseline (v10 as of Dec 13, 2026, branch `v10` at e7894fe)

Written by V11 Step 0. Later steps read this instead of exploring. Rules: `docs/PLAN_RULES.md`. Plan: `docs/PLAN_V11.md`.
The route, shell and data-live map are in `docs/v8-baseline.md`, `docs/v9-baseline.md` and `docs/v10-baseline.md`; only what V11 touches is here.

## Economics today (Step 2 moves it into Deal, Step 3 removes the rest)

| Thing | Where |
|---|---|
| Page (inputs, 7 tiles, verdict, tornado, source pills; 400 lines) | `web/src/pages/Economics.tsx` (+ `.module.css`); tests `Economics.v4.test.tsx`, `Economics.v6.test.tsx` |
| Maths: `DEFAULTS`, `compute`, `cashFlows`, `npv`, `irr`, `annuityFactor`, `tornado`, `tollPerKwMonth` | `web/src/data/economics.ts` (278 lines; test `data/economics.test.ts`). Revenue in year t = base x (1 - haircut) x (1 - decline)^(t-1) x capacity factor; the tax credit comes off year 0; defaults: $300/kWh, $10/kW-yr O&M, 20 years, 8% discount, ITC 0, haircut 30%, decline 3% |
| Best length (cost per length, chart) | `web/src/v6/sizing/BestLength.tsx`, `sizing.ts` (`lengthRows`, `bestLength`), `charts.ts`, `config.ts` (`SIZING_DURATIONS`, `POWER_COST`, `FADE`) |
| Range across years (v6: lowest, middle, highest past year costed) | `v6/sizing/RangeCard.tsx`, `sizing.ts` (`rangeAcrossYears`, `rangeOutputs`, `EconSource`, `parseEconHash`, `withEconParams`), `runs.ts` (`useRuns`, `useScenarioRevenue`, `useCoverage`). **Not the v7 range**: the Deal view uses `v7/range/` (P90, P50, P10, below) |
| Capacity fade | `FADE` in `v6/sizing/config.ts`; `capacityFactor` in `data/economics.ts` (`fade` input, augmentation restores it) |
| Revenue sources (5 ways to reach a revenue figure) | Pill `Revenue`: Energy, Full stack (`rev=stack`), Range across years (`rev=range`); pill `Revenue source`: Perfect foresight (`src` unset), Day-ahead plan (`src=da`). Code in `v4/revenueSource.ts` (+ test), `v4/useEconStack.ts`, `v6/sizing/sizing.ts`. Plan: reduce to "Range from history" and "My numbers" |
| Toll equivalent tile | `Economics.tsx:362` (`tollPerKwMonth`), note `TOLL_NOTE` in `v6/sizing/text.ts`; asserted in `Economics.v6.test.tsx`. Method text mentions it in `pages/Economics.tsx:394` |
| Route | `shell/route.ts`: view `{ page: 'economics', slug: 'economics', label: 'Economics' }` under Battery (line 103), old `#/research/economics` map (lines 41, 50); `App.tsx:44-47` (`SHOWS_DATA`, page map); `state.tsx:95` carries `rev`, `src` when the Battery tab changes; `pages/Learn.tsx:55` card |
| Links in | `v10/largeload/*` and `v10/sizing/verdict.ts` mention Economics in text; node report has no Deal link yet |

## What-if "Remove the best days" (`wd`)

- Type and parser: `v6/solve/whatif.ts` (`WhatIf { spreadScale, dropTopDays }`, `NO_WHATIF`, `isBaseWhatIf`, `WHATIF_LIMITS.dropDays`, `dropTopDays(days, n)`, `parseWhatIf` reads `ws`/`wd`, `whatIfQuery` writes them).
- Used by: `v6/solve/pool.ts` (result key and `adjust`), `useRun.ts`, `v6/day/DayPage.tsx`, `v6/sizing/runs.ts`, `v6/sizing/text.ts` (`whatIfNote`), `v6/compare/CompareSection.tsx`, `v6/whatif/WhatIfCard.tsx` (slider and field, lines 19-46), `v6/whatif/saved.ts` (`wd` in saved summaries), `v6/scenario/scenario.ts` and `useScenario.ts` (`SCENARIO_KEYS` includes `wd`), `v7/range/useRerun.ts` (passes `dropTopDays: 0`).
- Tests that mention it: `v6/solve/whatif.test.ts`, `pool.test.ts`, `v6/whatif/StudioWhatIf.test.tsx`, `saved.test.ts`, `v6/scenario/scenario.test.ts`, `v6/studio/model.test.ts`, `v6/sizing/sizing.test.ts`, `v7/range/RangeCard.test.tsx`, `pages/Economics.v6.test.tsx`, `shell/route.test.ts`, `components/shell/shell.test.tsx`.
- Step 3 decides whether `dropTopDays` stays in code (Day replay, `pool.ts` key) or goes; the plan says keep it only if something still needs it.

## The v7 range the Deal view reads (Step 1 and 2 reuse, never rewrite)

- `v7/range/ranges.ts`: `mulberry32`, `monthBlockRange(values, n = 10000, seed = 20261212)` returns `{ p90, p50, p10, totals (sorted Float64Array, $/kW-yr), years, months }`; P90 is the downside (10th percentile). `v7/range/config.ts`: `DRAWS`, `SEED`. `monthly.ts`: `valuesFromReport(report, dur 1|2|4, strategy)`. Beat share is the share of `totals` greater than `toll * 12`.
- Report data: `reports/nodes/<CODE>.json` on `data-live` (`v7/report/hooks.ts`, `config.ts`). Node report page `v7/report/ReportPage.tsx` is where "Check a deal" goes (Step 2).

## What Steps 1 to 4 can rely on from Step 0

- `web/src/v11/config/finance.ts` exports `FINANCE`, `FIN_CAVEAT`, `FIN_HAIRCUT`, `FIN_COVERAGE` (tolled 1.20x on P90, merchant P50 1.40x, merchant P90 1.15x), `FIN_DEBT` (sized case, tenor, base rate, spreads over SOFR, gearing cross-check), `FIN_TAX` (30% credit, "before income tax" simplification), `FIN_TOLL` (term, market note, price rule), `FIN_RETURNS` (discount 10%), `FIN_FIELDS` (defaults and bounds for the Deal form) and `sourcedEntries()` for the "where these numbers come from" box. Every entry has `source`, `asOf`, `checked`; picks and placeholders say `assumption: true`.
- Rates: all-in debt rate = base rate + spread; tolled debt uses the tolled spread, merchant cases the merchant spread.
- The toll price has no market default: Step 2 starts it at the node's P90 year-one revenue / 12 and says so (`FIN_TOLL.price`).
- File ownership is in the plan; Step 1 owns `web/src/v11/deal/` maths, Step 2 its views, Step 3 route and `wd`.

## Tests, build, size (Dec 13, 2026, Step 0; v10 plus config only)

- `npm test` from `web/`: 129 files, 1,451 pass (1 skipped), 211 s. This includes the 6 new config tests; V10's final note said 1,450 without them, so the counts do not reconcile exactly and I did not chase the 5-test gap.
- `pytest` from the repo root: 262 pass in 23 s (`pip install -e ".[dev]"` first).
- `npm run build`: main chunk `index-*.js` 1,235.04 kB (406.58 kB gzip). The config is not imported by the app yet, so this is V10's final size. `check-no-fixture.mjs` passes.

## Deploy and gotchas

A push to `v11` runs `preview.yml`, which runs `deploy.yml` from `main`; `main` builds every `^v[0-9]+$` branch with N of 7 or more, so `/v11/` needs no change on `main`.
Run `gh api -X POST repos/aashishyadav-312/ercot-battery-backtester/actions/workflows/deploy.yml/dispatches -f ref=main` to redeploy by hand. `gh pr` and GraphQL are blocked:
use `gh api`. A PR author cannot request their own review. `npm test` runs `prepare-data` first (plain `tsc` fails before it: `data-version.json` is generated).
`src/copy/terms.test.ts` scans every `.ts`, `.tsx` and `.json` under `src` for retired words (for example `/kW-year`): config text must obey it. Known flake: `v4/site/SiteCard.test.tsx` "Copy link..." can fail once.
