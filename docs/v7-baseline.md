# V7 baseline (v6 as of Dec 12, 2026, branch `v6` at b39d237)

Written by V7 Step 0 from the code. Later steps read this instead of exploring.

## Routes (`web/src/shell/route.ts`, hash URLs `#/<tab>[/<view>]?<query>`)

Updated by Step 3. Five tabs. The page ids in code (`atlas`, `studio`, ...) are unchanged; only the tab ids and addresses changed.

| Tab | Views (address) | Page id and component |
|---|---|---|
| Home | `#/home` | `home`: `pages/Home.tsx` |
| Nodes | Map `#/nodes`, Report `#/nodes/report` | `atlas`: `pages/Atlas.tsx`; `report`: `v7/report/ReportPage.tsx` (placeholder until Step 5) |
| Battery | Run `#/battery`, Day `#/battery/day`, Economics `#/battery/economics` | `studio`: `pages/Studio.tsx`; `day`: `v6/day/DayPage.tsx`; `economics`: `pages/Economics.tsx` |
| Market | Prices `#/market`, Trends `#/market/trends` | `prices`: `v6/markets/PricesPage.tsx`; `trends`: `TrendsPage.tsx` |
| Learn | Guide `#/learn`, Method `#/learn/method`, Glossary `#/learn/glossary` | `learn`: `pages/Guide.tsx` (ends with the Site guide and About sections from `pages/Learn.tsx`); `method`: `pages/Method.tsx` (ends with Limits); `glossary` |

Sections are opened with `s=`: `#/learn?s=site-guide`, `#/learn?s=about`, `#/learn/method?s=limits`. Not a tab view: the site report `#/site?...`.
Every older address (v6 and before) is resolved in `route.ts` (`REPLACED`, `RESEARCH_VIEWS`, `RETIRED_VIEWS`, `LEARN_SECTION`, `TAB_ALIAS`,
`VIEW_ALIAS`); the query is kept. `route.test.ts` has one line per old address. Default year: `v7/config/latestYear.ts` (latest year in the node index).
`App.tsx` wires pages to routes (`VIEWS`); `Report` is lazy.

## `web/src/v6` file map

| Folder | What it is |
|---|---|
| `atlas` | Atlas controls, metric menu, screener, per-node stats loader (`stats.ts`), links |
| `compare` | Compare section (up to `MAX_COMPARE` location-year-duration entries) |
| `config` | `contact.ts` (booking link), `preview.ts` (Preview pill rule: any base but the root) |
| `contact` | "Book a call" band |
| `day` | Day replay page, year strip, playback |
| `home` | Home: hero search, tool cards, hub ranking, mini charts, book band |
| `markets` | Prices and Trends pages and their chart builders |
| `prices` | The one price loader: `listLocations`, `loadPrices`, `priceFileUrl`, `loadNodesIndex`, own-prices upload |
| `scenario` | `ScenarioBar`, `LocationPicker`, scenario link parsing, coverage hook |
| `search` | Global search (press `/`) and its events |
| `sizing` | Best length, Range across years, fade, toll config |
| `solve` | Solver pool (web workers, HiGHS): `useRun`, `day`, `whatif` (`spreadScale`) |
| `studio` | Studio view, inputs, sections |
| `ui` | `ChartCard` (the one chart card), CSV and PNG export |
| `whatif` | What-if lab, own prices, saved scenarios |

## Data the app loads, and from where

| File | Where | Read by |
|---|---|---|
| `results/*.json` (372 files: runs, `nodes_2024_2h.json`, `nodes_2025_2h.json`, `index.json`, ...) | copied to `public/data/` | `data/loader.ts` |
| `results/prices/*.ebp`, `index.json` (the built-in ten locations) | `public/data/prices/` | `v6/prices`, `custom/client.ts` |
| Node prices `prices/nodes/<YEAR>/<LOC>.ebp`, `index.json`, `stats_<YEAR>.json` | **V7: branch `data-live`, `<site>/data/`** (was `data-prices` at `/vN/data/prices/nodes/`) | `v6/prices`, `v6/atlas/stats.ts` through `v7/data/live.ts` |
| `results/v4/**`, `results/v5/**` (geo, stack, fourcp, twelvecp, batteries) | `public/data/v4/`, `v5/` | v4 and v5 loaders |
| Live prices | Cloudflare Worker (`worker/`), proxied at `/live-api` in dev | `live/live.ts`, `Ticker`, `pages/Live.tsx` |

Node files exist for 2024 (585 locations), 2025 (655) and 2026 through 2026-12-05 (788). The results files stop in late
October 2026 (all-node runs were last made for 2024 and 2025 only).

## Tests, build, size (Dec 12, 2026, Step 0)

- `npm test` from `web/`: 95 files, 1166 tests pass in about 4 minutes (the run copies 173 MB of shared data first).
- `pytest` from the repo root: 147 pass in 17 s (needs `pip install -e ".[dev]"`).
- `npm run build`: main chunk `index-*.js` 1,125.64 kB (373.64 kB gzip); route chunks are lazy. Largest: Live 114 kB, Select 79 kB, Studio 73 kB.

## Where things live (for the removals in the plan)

| Thing | Where |
|---|---|
| Default year | `custom/params.ts` `FORM_DEFAULTS.startDate/endDate` (2025); `fitRange` falls back to it; `v6/scenario/scenario.ts` |
| Atlas map | `pages/Atlas.tsx`, `components/atlas/AtlasMap.tsx`, `v6/atlas/`, Texas outline `public/data/texas.json` (built by `scripts/build-texas.mjs`) |
| Site report | `v5/site/SiteReport.tsx`, `v4/site/` (SiteCard, SiteParts, SitePrint, `useSiteData`), route `site` |
| Learn views | `pages/Learn.tsx` (Basics, `SITE_CARDS`), `Guide.tsx` (Site guide), `Research.tsx` (Findings), `Method.tsx` (Method, Limits), glossary in `data/glossary.json`, About = `author` |
| Today page | `pages/Live.tsx` (route `live`, slug `today`); home live strip `components/home/LiveChip.tsx` |
| Tour | `components/tour/` (`steps.ts`: 5 steps; anchors `hero-search`, `tab-atlas`, `card-studio`, `card-day`, `tab-markets`) |
| Ticker | `components/shell/Ticker.tsx`, mounted in `App.tsx` |
| Preview pill | `components/shell/Header.tsx` using `v6/config/preview.ts`; `noindex` meta in `vite.config.ts` |
| Data base (new) | `v7/data/live.ts`: `DATA_URL`, `liveUrl`, `loadLive`, `useLive`, `loadMeta`, `useMeta` |

## Deploy (after Step 0)

`deploy.yml` on `main` builds `/v5/` from `main`, `/v6/` from `v6` (with `data-prices`), shared `/data/` from `data-live`, and
`/v<N>/` from every branch `v<N>` with N of 7 or more; the root redirects to `/v6/`. `ci.yml` and `preview.yml` run on pushes to
`v[0-9]+` branches. Builds under any non-root base show the Preview pill and `noindex`.
