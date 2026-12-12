# V8 baseline (v7 as of Dec 12, 2026, branch `v7` at 215710e)

Written by V8 Step 0. Later steps read this instead of exploring. Rules: `docs/PLAN_RULES.md`. Plan: `docs/PLAN_V8.md`.

## Routes (`web/src/shell/route.ts`, hash URLs `#/<tab>[/<view>]?<query>`)

| Tab | Views (address) | Page id and component |
|---|---|---|
| Home | `#/home` | `home`: `pages/Home.tsx` |
| Nodes | Map `#/nodes`, Report `#/nodes/report` | `atlas`: `pages/Atlas.tsx`; `report`: `v7/report/ReportPage.tsx` (lazy) |
| Battery | Run `#/battery`, Day `#/battery/day`, Economics `#/battery/economics` | `studio`: `pages/Studio.tsx`; `day`: `v6/day/DayPage.tsx`; `economics`: `pages/Economics.tsx` |
| Market | Prices `#/market`, Trends `#/market/trends` | `prices`: `v6/markets/PricesPage.tsx`; `trends`: `TrendsPage.tsx` |
| Fleet (v8 Step 5) | Overview `#/fleet`, Asset `#/fleet/asset?id=...` (no sub-nav link: it needs an id) | `fleet`: `v8/fleet/FleetPage.tsx`; `fleetAsset`: `v8/fleet/AssetPage.tsx` (placeholders until Steps 3 and 4) |
| Help (the `learn` tab, a header menu since v8 Step 5) | Guide `#/learn`, Method `#/learn/method`, Glossary `#/learn/glossary` | `learn`: `pages/Guide.tsx`; `method`: `pages/Method.tsx`; `glossary` |

`TABS` is the list in `route.ts`; `App.tsx` wires pages to routes (`VIEWS`). Also routed, not a tab view: `site`.
Old addresses resolve in `route.ts` (`REPLACED`, `RESEARCH_VIEWS`, `RETIRED_VIEWS`, `LEARN_SECTION`, `TAB_ALIAS`, `VIEW_ALIAS`);
`route.test.ts` has one line per old address. Step 5 added `fleet` and the Help menu (`TabDef.help`, `navTabs()`; Guide, Method, Glossary keep `#/learn...`).

## `web/src/v7` file map (new in v7; v6 and older maps are in `docs/v7-baseline.md`)

| Folder | What it is |
|---|---|
| `assets` | `batteries.json` loader, `nearby.ts` (batteries within 50 miles), config |
| `config` | `latestYear.ts` (default year from `meta.json`), `initYear.ts` |
| `data` | `live.ts`: `DATA_URL`, `liveUrl`, `loadLive`, `useLive`, `loadMeta`, `useMeta` |
| `home` | `TopNodes` (Home "Ten nodes worth a look") |
| `nodes` | node summaries, rank, run-file loader (`runFiles.ts`), nearest-node redirect for `#/site` |
| `range` | P90/P50/P10 range: `ranges.ts`, `dots.ts`, `DotPlot`, `RangeCard`, stress rerun (`useRerun`) |
| `report` | node report page: `ReportPage.tsx`, `BatteryTable.tsx` (batteries within 50 miles), `NearbyMap.tsx`, `model.ts`, `csv.ts`, `verdict.ts` |
| `ui` | `DataThrough` chip (yellow after 45 days) |

Shared pieces to reuse for Fleet: `v6/ui/ChartCard.tsx`, `v6/solve` (solver pool, `day`, `whatif`), `v6/prices` (price loader),
`v6/day` (Day replay), `v7/data/live.ts` (every data-live file), `v7/ui/DataThrough`, `shell/numbers.test.ts` (no typed results).

## Data on branch `data-live` (served at `/data/`; `meta.json` generated 2026-12-12)

| Path | Size | Notes |
|---|---|---|
| `meta.json` | tiny | `through`: prices 2026-12-10, nodeRuns 2026-12-10, queue 2026-11-30. V8 adds `through.fleet` |
| `prices/nodes/<YEAR>/<LOC>.ebp`, `index.json`, `stats_<YEAR>.json` | 3,032 files, 276 MB | 2022 to 2026-12-10; hubs and zones from 2022, nodes from mid-Dec 2023 |
| `runs/nodes_<YEAR>_<1h|2h|4h>.json`, `index.json` | 15 files, about 0.2 to 0.4 MB each | all-node results by year and duration |
| `reports/nodes/<LOC>.json`, `index.json`, `top.json` | 824 files, 3.7 MB | node report inputs |
| `assets/batteries.json` | 0.3 MB | EIA-860M: 264 operating, 139 planned, 702 queue |

No `fleet/` yet (Step 2 creates it). The app also ships `results/` (built-in locations, copied to `public/data/` by `npm test`/`build`).

## Tests, build, size (Dec 12, 2026, Step 0)

- `npm test` from `web/`: 110 files, 1292 pass, 1 skipped, 240 s.
- `pytest` from the repo root: 194 pass in 24 s (needs `pip install -e ".[dev]"`).
- `npm run build`: main chunk `index-*.js` 1,083.45 kB (358.94 kB gzip).
- Existing Python to reuse: `data/fetch_all_nodes.py` (archive download pattern), `data/fetch_ancillary.py`,
  `scripts/refresh_live.py`, `scripts/build_reports.py`, `data/price_files.py`.
## Deploy

`deploy.yml` on `main` builds `/v5/` from `main`, `/v6/` from `v6`, `/data/` from `data-live`, and `/v<N>/` from every branch
`v<N>` with N of 7 or more. After merging into a `vN` branch, run it by hand:
`gh api -X POST repos/aashishyadav-312/ercot-battery-backtester/actions/workflows/deploy.yml/dispatches -f ref=main`.
`gh pr` and GraphQL are blocked; use `gh api`. A PR author cannot request their own review.
