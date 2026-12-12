# V10 baseline (v9 as of Dec 12, 2026, branch `v9` at d99645d)

Written by V10 Step 0. Later steps read this instead of exploring. Rules: `docs/PLAN_RULES.md`. Plan: `docs/PLAN_V10.md`.
The route, shell and data-live map are in `docs/v8-baseline.md` and `docs/v9-baseline.md`; only what V10 touches is here.

## Data Center mode today (all of it goes in Step 4, except what Large load reuses)

| Thing | Where |
|---|---|
| Engine (4CP strategies, curtailment, AS stack, `runDataCenterCase`, 802 lines) | `web/src/custom/datacenter.ts` (+ `datacenter.test.ts`); worker `web/src/v4/dc/dcWorker.ts`, client `dcClient.ts` |
| Page, form and link parser | `web/src/v4/dc/` (`DataCenter.tsx`, `dcForm.ts`, `dcCharts.ts`, `dcCase.ts`, `ModeSwitch.tsx`, css; 1,813 lines in all) |
| Address | `#/battery?mode=dc` (also `#/studio?mode=dc`); `isDcHash` in `dcForm.ts:118`; `Studio.tsx` swaps in the page and shows `ModeSwitch` |
| Old query names to map | `loc year load lf exp mw mwh rte rate strat ws we ch voll as tcos lat lon km site node` (see `parseDcForm` in `dcForm.ts`). Mapping hints: `load` to `lmw`, `year` and `loc` kept, `mw` and `mwh` are battery size (Large load derives its own), `as` to `as`, `rate` is the 4CP rate |
| Config and rules | `web/src/custom/config/datacenter_rules.json` (SB 6, 4CP, defaults), `twelvecp_rules.json` |
| Links into it | `v4/learn/Screening.tsx` (step 3 link), `v4/site/SiteCard.tsx`, `pages/Economics.tsx` (imports `getDcCase` from `v4/dc/dcCase`; the `dc` param is a battery result handed over from DC mode) |
| Glossary, Method, copy | `v4/glossary.ts`, `v5/glossary.ts`, `v4/method/V4Method.tsx`, `v5/method/V5Method.tsx`, `v4/method/methodFacts.ts`, `pages/Method.tsx`, `pages/Guide.v4.test.tsx` |

## 4CP and 12CP

- 4CP engine logic is inside `custom/datacenter.ts` (`alertDays`, `countedSpan`, `FourCpYear`, `runDataCenterCase`). Large load reuses it for the cut held at each 4CP interval; Step 2 imports from it, so Step 4 must keep that part or move it to `web/src/v10/sizing/` first.
- 12CP: `custom/twelvecp.ts` (+ test), `v5/tcos.ts`, `v5/TcosBlock.tsx` (+ css), `data/site.ts` (rules import), `data/loader.ts` (`loadTwelveCp`), `v5/words.v5.test.tsx`. Data: `results/v5/twelvecp/2023..2026.json` (stays on disk, nothing loads it after Step 4). Python: `tests/test_fetch_twelvecp.py`.
- 4CP data: `results/v4/fourcp/2023..2026.json` (stays; `loadFourCp` in `data/loader.ts`). Python: `tests/test_fetch_fourcp.py`.

## Tests that cover these (Step 4 lists what it removes)

`custom/datacenter.test.ts`, `custom/twelvecp.test.ts`, `v4/dc/DataCenter.test.tsx`, `v4/dc/DataCenter.v5.test.tsx`, `v4/dc/dcForm.test.ts`,
`v4/upperBound.test.ts`, `v5/words.v5.test.tsx`, `pages/Economics.v4.test.tsx`, `pages/Economics.v5.test.tsx`, `pages/Guide.v4.test.tsx`,
`v4/method/V4Method.test.tsx`, `v4/revenueSource.test.ts`, `shell/numbers.test.ts` (file list), `shell/route.test.ts`.

## What Steps 1 to 4 can rely on from Step 0

- `web/src/v10/config/largeload.ts` exports `LARGE_LOAD`, `LL_FIELDS` (defaults and bounds for `lmw fmw bh bs cov trig rf as vom wait`), `LL_COSTS`
  (battery $200 to $375/kWh, generator stand-in, gas price), `LL_RULES`, `LL_PROXY` (177 top hours, merge gap 1 h), `LL_FOURCP`, `LL_FRAME` and
  `sourcedEntries()` for the rules box. Every entry has `source` and `asOf`; derived or unverified ones say `assumption: true`.
- The honest-frame sentence has one token, `{earnShare}`; the page computes it as fleet revenue ($2.15/kW-month x 12) over the installed cost per kW at the chosen duration (shown as a range), so no percentage is typed.
- Step 1 owns `custom/dispatch.ts` and `v6/solve/`; Step 2 owns `v10/sizing/`; Step 3 `v10/largeload/`; Step 4 the removals (file ownership in the plan).

## Tests, build, size (Dec 12, 2026, Step 0; v9 plus config only)

- `npm test` from `web/`: 125 files, 1,452 pass plus 6 new config tests, 1 skipped, 204 s (the one failure in the first run was the new config text, fixed in this step).
- `pytest` from the repo root: 270 pass in 23 s (`pip install -e ".[dev]"` first).
- `npm run build`: main chunk `index-*.js` 1,098.42 kB (363.93 kB gzip), unchanged from V9's final review. `check-no-fixture.mjs` passes.

## Deploy and gotchas

A push to `v10` runs `preview.yml`, which runs `deploy.yml` from `main`; `main` builds every `^v[0-9]+$` branch with N of 7 or more, so `/v10/` needs no change on `main`.
Run `gh api -X POST repos/aashishyadav-312/ercot-battery-backtester/actions/workflows/deploy.yml/dispatches -f ref=main` to redeploy by hand. `gh pr` and GraphQL are blocked:
use `gh api`. A PR author cannot request their own review. `npm test` runs `prepare-data` first (plain `tsc` fails before it: `data-version.json` is generated).
`src/copy/terms.test.ts` scans every `.ts`, `.tsx` and `.json` under `src` for retired words (for example `/kW-year`): config text must obey it. Known flake: `v4/site/SiteCard.test.tsx` "Copy link..." can fail once.
