# V12 baseline (v11 as of Dec 13, 2026, branch `v11` at 4e7d55d)

Written by V12 Step 0. Later steps read this instead of exploring. Rules: `docs/PLAN_RULES.md`. Plan: `docs/PLAN_V12.md`.
Route, shell and data-live maps are in `docs/v8-baseline.md` to `docs/v11-baseline.md`; only what V12 touches is here.

## What V12 removes or moves (Step 5 owns it)

| Thing | Where |
|---|---|
| Basis section of Market > Prices (heatmap "Basis by hour and month", bars "Basis by month", correlation line) | `web/src/v6/markets/PricesPage.tsx` (`BasisSection`, line 183; mounted at line 151 when `b` is set; `readBasis`/`defaultBasisHub` at line 49) |
| Second-location parameter `b` | `web/src/v6/markets/basisParam.ts` (`defaultBasisHub`, `readBasis`, `writeParam`); `ZONE_HUB` in `v6/markets/config.ts:25`; maths `basis()` in `v6/markets/stats.ts`; other users: `v6/atlas/links.ts`, `pages/Atlas.tsx` |
| Trends "Revenue stack by year" chart | `web/src/v6/markets/TrendsPage.tsx` (lines 14, 181, 186; uses `buildStackOption` from `v4/StackByYear.tsx`); also `v4/StackNote.tsx`, `v4/stack.ts`, `config/features.ts`, `v4/method/V4Method.tsx`, tests `StackByYear.test.tsx`, `TrendsPage.test.tsx`, `V4Method.test.tsx` |
| Market views (add Constraints beside them) | `web/src/shell/route.ts`: `TABS` entry `market` (line 109: Prices, Trends), `PageKey` union (line 15), `TAB_ALIAS` (line 68); page map and `SHOWS_DATA` in `web/src/App.tsx` |

## Where V12 adds (Step 4 owns it)

- Report section "What drives this premium": `web/src/v7/report/ReportPage.tsx` (card sections in order: head 182, verdict 207, premium by month 247, rank, method 284, batteries 314). Report hooks and file paths: `v7/report/hooks.ts`, `config.ts`. New code goes in `web/src/v12/`.
- Basis on the report keeps the premium chart (`premiumOption` in `v7/report/charts.ts`); the node-to-hub heatmap and monthly bars move to Constraints.
- Number test: `web/src/shell/numbers.test.ts` lists the screens it scans; extend the list for `web/src/v12/`.

## Constraint data: probe results (Dec 13, 2026, one day each; Step 1 confirms)

Same archive API as prices (`https://api.ercot.com/api/public-reports/archive/<report>`, helpers in `data/fetch_all_nodes.py`: `BASE`, `_call`, `list_docs`, `download_docs`; client from `data.fetch_prices._api_client`; the three `ERCOT_API_*` environment variables are set in the cloud environment). Run Python from the repo root with `pip install -e ".[dev]"` first.

| Product | Archive id | Granularity | Columns | History seen |
|---|---|---|---|---|
| SCED shadow prices and binding constraints | `np6-86-cd` | one file per hour posted (24 a day; about 130 rows per file); each row is a SCED run (about every 5 min) | `SCEDTimeStamp` (Central, `MM/DD/YYYY HH:MM:SS`), `RepeatedHourFlag`, `ConstraintID`, `ConstraintName`, `ContingencyName`, `ShadowPrice`, `MaxShadowPrice`, `Limit`, `Value`, `ViolatedMW`, `FromStation`, `ToStation`, `FromStationkV`, `ToStationkV`, `CCTStatus` | listed and downloaded for 2023-12-15 and 2025-06-10 |
| DAM shadow prices | `np4-191-cd` | one file a day (about 900 to 1,200 rows) | `DeliveryDate`, `HourEnding`, `ConstraintID`, `ConstraintName`, `ContingencyName`, `ConstraintLimit`, `ConstraintValue`, `ViolationAmount`, `ShadowPrice`, `FromStation`, `ToStation`, `FromStationkV`, `ToStationkV`, `DeliveryTime`, `DSTFlag` | same two days |

- Examples seen: `HARGRO_TWINBU1_1` (contingency `MTWECE25`), `BLUF_C_MULBER1_1`. SCED rows with `ShadowPrice` 0 are listed constraints that were monitored but not binding: Step 1 must keep only `ShadowPrice > 0` as binding, and say so in its note.
- Timestamps in NP6-86-CD are Central; normalise to `t_utc` (watch `RepeatedHourFlag` on the fall-back hour).
- Size warning: 24 files a day x 3 years is about 26,000 downloads; benchmark one month before the full run, as the plan says.

## Planned projects: probe (Step 2 confirms)

- ERCOT Transmission Project and Information Tracking (TPIT) workbook, monthly. The planning page `https://www.ercot.com/gridinfo/planning` links the current file (seen: `https://www.ercot.com/files/docs/2022/03/02/ERCOT-October-TPIT-No-Cost-100126.xlsx`, the October 2026 report; the "No-Cost" name means the public version). The Dec 13 fetch of that page returned 200 with no login. Step 2 reads the page for the newest link instead of hard-coding the file.
- Substation names in TPIT and the `FromStation`/`ToStation` fields in the constraint files will differ in spelling (for example `LARDVNTH` vs `LARDVN`): Step 2 and Step 3 need a normalisation table, tested.

## Prices and nodes the association reads

- Node prices: `data-live` `prices/nodes/<year>/<LOC>.ebp`, 2022 to the current year; hubs are `HB_*`; node to hub mapping: `defaultBasisHub` and `ZONE_HUB` above, `node_index.json` for the load zone.
- Files V12 writes live under `congestion/` on `data-live` (contract in the plan). The refresh hook belongs in `scripts/refresh_live.py` (`--fleet`/`--fleet-only` is the pattern; V12 Step 3 adds a congestion flag the same way) and `docs/data-refresh.md`.

## Tests, build, size (Dec 13, 2026, Step 0; v11 plus docs only)

- `npm test` (from `web/`): 136 files, 1,512 pass, 1 skipped, 252 s.
- `pytest` (repo root, after `pip install -e ".[dev]"`): 262 pass, 27 s.
- Main chunk `dist/assets/index-*.js`: 1,231.84 kB (404.84 kB gzip).

## What Steps 1 to 6 can rely on

- Branch `v12` from `v11`; `/v12/` is built from the branch name by `deploy.yml` on `main` (no change to `main` needed); `Preview` pill and noindex carry over from `v11`.
- Step branches: `v12-1-constraints`, `v12-2-projects`, `v12-5-remove` (wave 1, in parallel), `v12-3-associate`, `v12-4-ui` (wave 2), `v12-6-review` (wave 3).
