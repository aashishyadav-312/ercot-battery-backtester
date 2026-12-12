# Chargeline v7: the node report

*Plan written Dec 12, 2026. Step 0 saves it as `docs/PLAN_V7.md` on branch `v7`. Read `docs/PLAN_RULES.md` first.*

**Goal.** One link per node that answers "Is this node worth a battery, will its edge last, and how bad can it get?"
A developer, acquirer or lender types a node, county or city and gets, on one page: a one-line verdict, the node's
premium over its hub by month since the earliest year on file, its rank year by year, the batteries operating and
queued nearby, and a P90 / P50 / P10 revenue range for 1, 2 and 4 hours that they can stress with a "more batteries
nearby" slider. The data is current (2026 to date by default, refreshed monthly) and goes back as far as public data
allows. Navigation gets shorter at the same time.

**Who it is for.** Developers screening sites (first), acquirers and lenders checking a node (second). Source: customer
discovery, bet 1.

**What a visitor can do after v7 that they cannot do today**

1. Open a shareable report for any of about 790 nodes, hubs and load zones (`#/nodes/report?loc=CODE`).
2. See a P90 / P50 / P10 range from resampled months, with resampled years animating into place, and drag "more
   batteries nearby" to watch the range move.
3. See whether a node's premium over its hub held from year to year, with RTC+B (Dec 5, 2025) marked.
4. See batteries operating, planned and in the ERCOT queue within 50 miles.
5. Start from 2026 to date everywhere, with "Data through" on every data page.
6. Print the report to PDF or download its numbers as CSV.

**What goes away (simpler navigation)**

| Removed or merged | Why | Where its value lives now |
|---|---|---|
| Markets > Today (live prices page) and the Home live strip | Professionals have real-time feeds; this is a curiosity | The header ticker stays as the one live element |
| Learn: 7 views (Basics, Site guide, Findings, Method, Limits, Glossary, About) | Too many doors for reference material | 3 views: Guide (Basics + Site guide + About), Method (Method + Limits), Glossary |
| Learn > Findings page | Static findings on 10 locations, superseded by the report and Trends | Its charts already live in Market > Trends |
| Home: four tool cards, hub ranking table | They repeat the header; the hub ranking lives in Trends | Home becomes search to report, plus top nodes |
| Trends: "Share of the year earned in the ten best days" | Niche; the same fact is in Battery > Days | Battery > Days, ten best days table |
| The 10-location "site report" as its own page | Two report concepts confuse | `#/site?...` opens the report of the nearest node, with the place named on top |
| Tour: 5 steps | Shorter flow | 3 steps: search, report range, map |

**Navigation after v7.** Five tabs with plain names. Old addresses redirect with their query kept.

| Tab | Views (address) | Was |
|---|---|---|
| Home | `#/home` | Home |
| Nodes | Map `#/nodes`, Report `#/nodes/report` | Atlas |
| Battery | Run `#/battery`, Day `#/battery/day`, Economics `#/battery/economics` | Studio |
| Market | Prices `#/market`, Trends `#/market/trends` | Markets (Today removed) |
| Learn | Guide `#/learn`, Method `#/learn/method`, Glossary `#/learn/glossary` | Learn (7 views) |

---

## How to run this plan

Nine steps in four waves. Every step runs on Sonnet 5.5, high, except the final review (Opus 5.5, high or extra high).

| Wave | Step | What | Branch | Rough time |
|---|---|---|---|---|
| 0 | 0 | Foundation: `v7` branch, generalized deploy, shared `/data/`, baseline | `v7-0-foundation` | 60 min |
| 1 | 1 | Prices: refresh 2026, backfill 2022 and 2023, monthly refresh job | `v7-1-prices` | 2 to 3 h, mostly downloads |
| 1 | 3 | Shell: new tabs, redirects, removals, latest year default, Data through | `v7-3-shell` | 90 min |
| 1 | 4 | Batteries nearby: EIA-860M refresh, ERCOT queue, 50-mile lookup | `v7-4-assets` | 60 to 90 min |
| 2 | 2 | Node runs, premiums, ranks and ranges for every node (needs Step 1) | `v7-2-runs` | 2 to 3 h, mostly solving |
| 2 | 5 | Report page | `v7-5-report` | 90 min |
| 2 | 6 | Range simulator: resampling in the browser, animation, stress slider | `v7-6-range` | 90 min |
| 2 | 7 | Nodes map and screener upgrade, Home search to report | `v7-7-nodes` | 90 min |
| 3 | 8 | Final review (Opus) | `v7-8-review` | 90 min |

Steps 5, 6 and 7 build against the contracts below. They test with small fixtures inside test files and show the real
numbers once Step 2 publishes. If Step 2 is still running when they finish, they finish anyway.

**The user's part:** nothing until the final report. Look at `https://aashishyadav-312.github.io/ercot-battery-backtester/v7/`
whenever you like.

**After v7 is live:** use three report links (one West node, one Rio Grande Valley node, one Houston node) in the
customer calls the discovery doc proposes. The final review picks the three and lists the links.

---

## Shared contracts (every step reads this)

**Branches.** `v7` starts from `v6` at its tip. Step branches are `v7-<S>-<slug>`.

**Data base.** `web/src/v7/data/live.ts` (Step 0):

```ts
export const DATA_URL: string;   // import.meta.env.VITE_DATA_URL ?? `${import.meta.env.BASE_URL}data/live/`
export function liveUrl(path: string): string;                 // DATA_URL + path, plus ?v=<meta.generated>
export function loadLive<T>(path: string): Promise<T>;           // cached per path; rejects on 404
export function useLive<T>(path: string | null): { data?: T; error?: string; loading: boolean };
export interface LiveMeta { generated: string; through: { prices: string; nodeRuns?: string; queue?: string } }
export function useMeta(): LiveMeta | undefined;
```

`web/src/v6/prices/index.ts` reads the node index and node files from `liveUrl('prices/nodes/...')` instead of
`${BASE_URL}data/prices/nodes/`. Built-in files are unchanged. A missing `/data/` still works: built-ins only.

**Scenario.** Still `CustomForm` in `web/src/custom/params.ts`, same URL parameters. The default `year` becomes the
latest year in `prices/nodes/index.json` (2026 to date today), not a fixed year. A partial year is labelled "2026 YTD"
everywhere it appears (the v6 rule).

**New URL parameters:** `loc` on `#/nodes/report` (the node), `rd` = report duration in hours (1, 2 or 4; default 2),
`rs` = "more batteries nearby" spread cut in percent (0, 10, 20 or 30; default 0).

**Data files Step 2 publishes on `data-live`** (all JSON, all carry `generated`, `source`, `asOf`):

- `runs/index.json`: `{ files: [ { year, dur, partial, through, file } ] }`.
- `runs/nodes_<YEAR>_<DUR>h.json`: the same shape as `results/nodes_2025_2h.json` (`meta`, `hubs`, `nodes[]` with `code`,
  `lz`, `hub`, `lat`, `lon`, `county`, `rev`, `da_rev`, `capture`, `top10`, `cycles`, `spread`, `mean_price`, `monthly[12]`,
  `monthly_da[12]`, `rank`), plus `meta.partial`, `meta.through` and `meta.monthsComplete` (12 booleans). Years: 2024,
  2025, 2026 (to date), and 2022 and 2023 for every location Step 1 found prices for. Durations 1, 2 and 4 h. RTE 0.85,
  degradation cost $10/MWh (the site defaults).
- `reports/nodes/<CODE>.json`, one per location:

```json
{ "code": "X", "kind": "node", "hub": "HB_WEST", "lz": "LZ_WEST", "county": "Ector", "lat": 31.8, "lon": -102.4,
  "through": "2026-12-10",
  "years": { "2025": { "1": { "pf": [12 numbers], "plan": [12 numbers] }, "2": {}, "4": {} } },
  "pct":   { "2": { "2024": 93.1, "2025": 96.4, "2026": 91.0 }, "1": {}, "4": {} },
  "premium": { "2": [ ["2024-01", 1.23], ["2024-02", -0.40] ], "1": [], "4": [] },
  "range": { "2": { "pf": [p90, p50, p10], "plan": [p90, p50, p10], "years": [2024, 2025, 2026], "months": 35 }, "1": {}, "4": {} } }
```

  Monthly values are $/kW for that month, net of degradation cost. `pf` is perfect foresight on real-time prices; `plan`
  is the day-ahead plan settled at real-time (the site's two strategies). A month that is not complete is `null`.
- `reports/top.json`: the 25 nodes with the highest 2 h P50 plan range, `[ { code, hub, county, p50, pct } ]`.
- `reports/index.json`: `{ codes: [...], durations: [1, 2, 4] }`.

**Definitions (exact; Python and TypeScript must agree)**

- *Premium over hub* for a month = node `pf` minus its hub's `pf`, same duration and month, $/kW. Hubs have no premium.
- *Percentile* for a year and duration = `100 * (number of nodes with rev <= this node's rev) / (number of nodes)`, over
  resource nodes only (`kind == "node"`) in that year's file, perfect foresight. "Top X%" in copy = `100 - percentile`,
  rounded up to the nearest whole number. A partial year compares to-date with to-date (all nodes share the period).
- *Complete month* = at least 90% of that month's days solved for that node. Only complete months enter a range.
- *Range (month-block resampling)*. For each month m = 1..12, `years_m` = the years (ascending) with a complete month m.
  If any `years_m` is empty, or fewer than 6 months have two or more years, the range is `null` and the UI says
  "Not enough history for a range". Otherwise draw N = 10,000 synthetic years with the PRNG below seeded with
  20261212: for each draw, for m = 1..12 in order, `k = floor(rand() * len(years_m))`, add `value[years_m[k]][m]`.
  Sort the totals ascending. `q(p) = totals[ceil(p * N) - 1]`. P90 (downside) = `q(0.10)`, P50 = `q(0.50)`,
  P10 (upside) = `q(0.90)`. Files store 2 decimals.
- *PRNG* is mulberry32. TypeScript:
  `function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}`.
  Python emulates it with 32-bit masks (`imul(a, b) = (a * b) & 0xFFFFFFFF`, `>>>` is `>>` on the masked value).
- *Test vector (both languages must reproduce it).* Seed 20261212: the first three draws are 0.1257056964095682,
  0.9546357479412109, 0.7570076135452837. With values
  `{2024: [3.1,2.0,4.5,1.2,6.0,8.4,12.5,20.1,9.0,3.3,2.2,1.9], 2025: [1.0,6.5,2.0,0.8,3.1,4.4,6.0,9.9,5.5,2.0,1.4,1.1], 2026: [2.2,1.5,3.0,1.0,2.6,3.9,7.1,11.0,4.2,1.8,0.9,null]}`
  the range is P90 44.20, P50 52.30, P10 62.40. (Checked in Python and Node on Dec 12.)
- *More batteries nearby* (`rs`): rerun every year of the node with the v6 what-if `spreadScale = 1 - rs/100`, then the
  same range function. It is a what-if on past prices: label it so.
- *Verdict* (one sentence, built from data, `web/src/v7/report/verdict.ts`): tier = Top 10%, Top 25%, Top half, or
  Bottom half by percentile for the chosen duration. "Top 10% of ERCOT nodes for 2-hour batteries in each of 2024,
  2025 and 2026 YTD" when the tier holds every year, else "in 2 of 3 years". Second clause: "<X> MW operating and <Y>
  MW planned or queued within 50 miles." No typed numbers.

**Batteries file Step 4 publishes on `data-live`:** `assets/batteries.json`:
`{ generated, sources: [ { id, name, url, asOf } ], units: [ { name, owner, county, lat, lon, mw, mwh, status:
"operating"|"planned"|"queue", online, source, approx?: "county" } ] }`. Queue projects without coordinates sit at their
county centroid with `approx: "county"`. Helper `web/src/v7/assets/nearby.ts`:
`nearby(units, lat, lon, miles = 50) => { operating: {mw, mwh, units}, planned: {...}, queue: {...} }`, reusing the
distance code in `web/src/v5/nearby.ts`.

**Shared UI.** `ChartCard`, `ScenarioBar`, `LocationPicker`, the Atlas map, `GlobalSearch` from v6. New:
`web/src/v7/ui/DataThrough.tsx` (Step 3): "Data through Dec 10, 2026", yellow when older than 45 days.

**Analytics.** Count report views, CSV downloads, prints and "Book a call" from the report with the existing GoatCounter
call (`window.goatcounter?.count`, inside try/catch). Paths: `report-view`, `report-csv`, `report-print`, `report-call`.

---

## File ownership

| Step | Owns |
|---|---|
| 0 | `.github/workflows/*` (on `v7`, and `deploy.yml` on `main` via one PR), `web/vite.config.ts`, `web/scripts/copy-data.mjs`, `.gitignore`, `web/src/v7/data/`, `web/src/v6/prices/index.ts` (data base only), `docs/v7-baseline.md`, `docs/PLAN_*.md`, branch `data-live` (seed) |
| 1 | `data/fetch_*.py` (additive), `scripts/export_node_prices.py` (additive), `scripts/refresh_live.py`, their tests, `docs/data-refresh.md`, `prices/` and `meta.json` on `data-live` |
| 2 | `scripts/run_all_nodes.py` (additive), `model/ranges.py`, `scripts/build_reports.py`, their tests, `runs/` and `reports/` on `data-live` |
| 3 | `web/src/shell/route.ts`, `web/src/App.tsx`, `web/src/components/shell/`, `web/src/pages/Learn.*`, `web/src/pages/Method.*`, `web/src/pages/Live.tsx` (delete), `web/src/pages/Research.*` (delete), `web/src/components/tour/`, `web/src/v6/markets/Trends*` (removal only), `web/src/v6/scenario/` (default year), `web/src/v7/ui/`, placeholder files in `web/src/v7/report/` and `web/src/v7/range/` |
| 4 | `data/fetch_eia860m.py` (additive), `data/fetch_queue.py`, `scripts/build_assets.py`, their tests, `assets/` on `data-live`, `web/src/v7/assets/` |
| 5 | `web/src/v7/report/` (except the range card) |
| 6 | `web/src/v7/range/` |
| 7 | `web/src/pages/Atlas.*`, `web/src/v6/atlas/`, `web/src/components/atlas/`, `web/src/pages/Home.*`, `web/src/v6/home/`, `web/src/v6/search/` (actions only), site report files in `web/src/v4/site/` |
| 8 | everything |

After Step 3, nobody edits `route.ts` or `App.tsx`: pages are wired to placeholder files in your folder.

---

## Step 0: foundation (Sonnet 5.5, high)

**Why.** A place for v7 to land at `/v7/`, shared data at `/data/`, and a deploy that picks up v8, v9 and later by name.

**Do, in this order**

1. Create branch `v7` from `origin/v6` and push it. Save `PLAN_RULES.md`, this plan and `PLAN_INDEX.md` (all three are
   in the project files) under `docs/`.
2. **Baseline** `docs/v7-baseline.md`, 100 lines or fewer, from the code as it is: route table, file map of `web/src/v6`
   (one line per area), the data files the app loads and from where, test counts (`npm test`, `pytest`, run once), bundle
   size, and where these live: default year, Atlas map, site report, Learn views, Today page, tour, ticker.
3. **Seed `data-live`.** Create the orphan branch `data-live` (worktree `.data-live`). Copy everything under `nodes/` on
   branch `data-prices` to `prices/nodes/` (same files, same bytes). Write `meta.json` with `through.prices` from
   `prices/nodes/index.json`. Add a short `README.md` that states the append-only contract from `PLAN_RULES.md`. Push.
4. **Data base in the app.** `web/src/v7/data/live.ts` as in Shared contracts, with tests (URL building, cache, 404).
   Point `web/src/v6/prices/index.ts` at `liveUrl('prices/nodes/...')`. `copy-data.mjs`: copy `../.data-live/` to
   `public/data/live/` when it exists; stop copying `.data-prices`. `.gitignore`: `.data-live/`.
5. **CI and preview on version branches.** On `v7`: in `ci.yml` use `push: branches: ['v[0-9]+']`; in `preview.yml` use
   the same pattern (it runs `gh workflow run deploy.yml --ref main`). A step branch such as `v7-3-shell` must not match.
6. **Generalized deploy (the one change to `main`).** On a branch `deploy-versions` cut from `origin/main`, change only
   `.github/workflows/deploy.yml`. Keep every existing step byte for byte (v5 build, v6 build with `data-prices`, root
   redirect to `/v6/`). Add, after the v6 build and before the root redirect:
   - **Shared data:** if branch `data-live` exists, check it out into `_data` and copy it (without `.git` and `README.md`)
     to `_site/data/`.
   - **Versions 7 and up:** list remote branches matching `^v[0-9]+$` with N of 7 or more, in ascending order. For each:
     check it out into `_ver/vN` (`git clone --depth 1 --branch vN` with the workflow token), then in `_ver/vN/web`:
     `mkdir -p public/data && cp ../results/*.json public/data/`, `npm ci`,
     `VITE_BASE=/ercot-battery-backtester/vN/ VITE_DATA_URL=/ercot-battery-backtester/data/ npm run build`, copy
     `dist/.` to `_site/vN/`. Each version builds in a subshell; a failure prints a `::warning::` and never stops the
     others, v5, v6 or the root.
   - **Size guard:** print `du -sm _site` and warn when it is over 900 MB.
   - Open a PR into `main` titled "Deploy: build every version branch from v7 on, and shared data at /data/". When its
     checks pass, merge it with a merge commit. This is the only change to `main` in all version plans; the user
     pre-approved it on Dec 12. Then run the deploy once (`gh workflow run deploy.yml --ref main`).
7. **Preview marker.** The v6 "Preview" pill and `noindex` meta trigger on `/v6/`. Make the rule "any base other than
   the root" so `/v7/` shows the pill and `noindex` too.
8. Gates, merge into `v7`. Confirm `/v7/` loads, shows the Preview pill, runs a node from `/data/prices/nodes/` (check the
   network tab), and that `/v6/` and the root still behave exactly as before.

**Done when:** `/v7/` serves the `v7` build with node prices from `/data/`; `/v6/`, `/v5/` and the root are unchanged.

---

## Step 1: prices, current and further back (Sonnet 5.5, high)

**Why.** A range is only as honest as its history. Today the node history starts in 2024 and the results stop in late
October 2026. Experienced people will check both.

**Needs** the ERCOT API secrets (`ERCOT_API_USERNAME`, `ERCOT_API_PASSWORD`, `ERCOT_API_SUBSCRIPTION_KEY`). If missing:
do parts 3 to 5, write `STATUS: blocked` with the exact commands, finish.

**Do**

1. **Refresh 2026** to the latest complete day: `python -m data.fetch_all_nodes --year 2026`, then
   `python -m scripts.export_node_prices --year 2026 --out .data-live/prices --partial` (adapt the out path so files land in
   `prices/nodes/`). Update `meta.json`. Push `data-live`.
2. **Backfill 2022 and 2023.** Facts as of Dec 2026: the ERCOT public API serves report archives from mid-December 2023
   (ERCOT api-specs discussion #24); hubs and load zones for every year are in the public annual archives
   (NP6-785-ER real-time, NP4-180-ER day-ahead) that `data/fetch_prices.py` already reads.
   - Hubs and load zones, 2022 and 2023: fetch with the annual archives and export with the node exporter so they appear
     in `prices/nodes/<YEAR>/` and `index.json` like any other location. This part must succeed.
   - Resource nodes, 2022 and 2023: spend at most 30 minutes probing for a public source of 15-minute resource node prices
     before Dec 11, 2023 (the API archive with a 2023 date range, the ERCOT MIS document archive for NP6-905-CD and
     NP4-190-CD). If a source works, benchmark one month, then fetch and export both years. If none works, write what
     you tried in the progress note and in `docs/data-refresh.md`, and move on. Nodes then start in 2024 (December 2023
     can be added if the API serves it; a partial year below 6 complete months is left out).
3. **Refresh in one command.** `scripts/refresh_live.py`: fetch the current year to yesterday, export it, refresh
   `meta.json`, and print what changed. Options `--year`, `--out`, `--dry-run`. Tests on a tiny synthetic cache.
   It also re-exports the current year into a `.data-prices` worktree when one exists, so `/v6/` keeps getting fresh
   prices without new years.
4. **Monthly schedule.** ERCOT often refuses GitHub runner addresses (see `refresh.yml`), and scheduled workflows only run
   on `main`. So the schedule is a monthly Claude scheduled task in this project, not a GitHub workflow. Write
   `docs/data-refresh.md` with: the one command, the follow-up commands (Step 2's rebuild once it exists), the deploy
   trigger, and the exact prompt for the scheduled task ("On the 3rd of each month at 06:00 Central: run
   `python -m scripts.refresh_live` and `python -m scripts.build_reports --current-year`, push `data-live`, run the
   deploy, report the new Data through date"). The coordinator creates the task after v7 is live.
5. Report per year: locations, megabytes, dates covered, and what was found for nodes before 2024.

**Tests:** refresh on a synthetic cache (dry run and real), index merge keeps other years, 2022 hub export layout.

**Done when:** `/data/prices/nodes/index.json` lists 2022 and 2023 (hubs and zones at least) and 2026 through the latest
day, and `docs/data-refresh.md` exists.

---

## Step 2: node runs, premiums, ranks and ranges (Sonnet 5.5, high; starts when Step 1 is done)

**Why.** The report's numbers, computed once for every location so the page opens instantly.

**Do**

1. **Run from price files.** Add `--prices-dir <path>` to `scripts/run_all_nodes.py`: read locations from the EBP files in
   `prices/nodes/<YEAR>/` (via `data.price_files.decode`) instead of the raw monthly caches, so this step needs no ERCOT
   download. Existing behaviour without the flag is unchanged. Add `--out <path>`. Write `meta.partial`, `meta.through`
   and `meta.monthsComplete`.
2. **Benchmark** one year at 2 h with `--limit 20`, write the timing, then run every year on file (2022 to 2026) at 1, 2
   and 4 h. Write `runs/nodes_<YEAR>_<DUR>h.json` and `runs/index.json` on `data-live`. Commit and push after each year.
3. **Ranges.** `model/ranges.py`: `mulberry32` and `month_block_range(values, n=10000, seed=20261212)` exactly as in
   Shared contracts. Tests: the test vector, the `null` rules, determinism.
4. **Reports.** `scripts/build_reports.py`: reads `runs/`, writes `reports/nodes/<CODE>.json`, `reports/top.json` and
   `reports/index.json` as in Shared contracts. Option `--current-year` rebuilds only what the current year touches
   (for the monthly refresh). Tests on a 3-node synthetic `runs/` folder: premium, percentile, null months, top list.
5. **Sanity checks** in the progress note: for HB_WEST and two built-in nodes, the 2025 2 h `pf` total matches
   `results/<LOC>_2025_2h_0.85_10.json` within 1%; the share of nodes with a range; the five highest 2 h P50 nodes.
6. Update `meta.json` (`through.nodeRuns`) and push `data-live`. Run the deploy.

**Done when:** `/data/reports/nodes/HB_WEST.json` loads on the live site and the sanity checks are written.

---

## Step 3: shell, removals and the latest year (Sonnet 5.5, high)

**Why.** Shorter navigation with plain names, and nothing that only a student would open.

**Do**

1. **Routes.** Rewrite the tab table in `web/src/shell/route.ts` to the Navigation table above. Redirects, query kept:
   `#/atlas...` to `#/nodes...`; `#/studio`, `#/studio/day`, `#/studio/economics` to `#/battery...`; `#/markets`,
   `#/markets/trends` to `#/market...`; `#/markets/today`, `#/home/live`, `#/live` to `#/market`; `#/learn/site-guide`
   and `#/learn/about` to `#/learn`; `#/learn/limits` to `#/learn/method`; `#/learn/findings` and `#/research` to
   `#/market/trends`; every v6 redirect keeps working by chaining to its new home. `#/site?...` keeps working and is
   handled in Step 7. Update `route.test.ts` with one line per old address.
2. **Placeholders** for the other steps: `web/src/v7/report/ReportPage.tsx` (wired to `#/nodes/report`) and
   `web/src/v7/range/RangeCard.tsx` (exports `RangeCard` with the props `{ code: string; dur: 1 | 2 | 4 }`).
3. **Removals**, one commit each: the Today page (`pages/Live.tsx` and its parts; keep `components/shell/Ticker.tsx` and
   whatever it needs), the Home live strip and live chip, the Findings page (`pages/Research.*`, the Research charts no
   other page uses), the Trends top-10-day chart, Learn's separate views. Delete their tests, search entries, glossary
   links and tour steps.
4. **Learn.** Guide = Basics, then Site guide, then About (with Book a call). Method = Method, then Limits. Glossary
   unchanged plus: premium over hub, percentile, P90 / P50 / P10, month-block resampling, queue.
5. **Latest year by default.** Studio, Day, Economics, Prices, Atlas and Trends default to the latest year in the node
   index (2026 YTD today). Nothing pins 2025.
6. **Data through.** `web/src/v7/ui/DataThrough.tsx` from `useMeta()`, shown in every page header that shows market data,
   and in the footer.
7. **Tour.** Three steps: search, the report's range, the map. Fix any target that moved.
8. **Header.** Five tabs, search, Book a call, theme. Check at 360 px.

**Tests:** route table and every redirect; header shows the five tabs; removed pages have no links left (grep test over
`web/src` for `#/markets/today`, `research`, `site-guide`); default year follows the index.

---

## Step 4: batteries nearby (Sonnet 5.5, high)

**Why.** "How many batteries are coming near me?" is half of "will the premium last?".

**Do**

1. **EIA-860M** to the latest monthly release with the existing `data/fetch_eia860m.py` (it reads the file named in
   `results/v5/batteries/tx_batteries.json`; find the newest month on eia.gov).
2. **ERCOT queue.** `data/fetch_queue.py`: ERCOT's monthly Generator Interconnection Status (GIS) report (public, report
   PG7-200-ER on ercot.com). Keep storage projects (fuel or technology "Other" with storage, or "Battery" / "ESR"):
   project name, interconnecting entity, county, MW, projected COD, status (IA signed or not). Exclude projects already
   in EIA-860M as operating (match on name and county, plus `scripts/` overrides file for misses). If the report cannot be
   fetched or parsed, write why, keep EIA planned units, and continue.
3. **Build** `scripts/build_assets.py` writes `assets/batteries.json` as in Shared contracts, with county centroids from
   `results/v4/geo/county_index.json` for queue rows. Deterministic. Push to `data-live`, update `meta.json`
   (`through.queue`).
4. **Helper** `web/src/v7/assets/nearby.ts` and `useBatteries()` (lazy, from `liveUrl('assets/batteries.json')`).

**Tests:** parsing a tiny GIS sheet fixture; dedupe against EIA; `nearby` totals and the county-approximate flag.

---

## Step 5: the report page (Sonnet 5.5, high)

**Why.** This is the product of v7. It must read in 30 seconds and survive being forwarded.

**Build** `web/src/v7/report/ReportPage.tsx` at `#/nodes/report?loc=CODE&rd=2`. Data: `reports/nodes/<CODE>.json`,
`assets/batteries.json`, `meta.json`. Top to bottom:

1. **Header.** Code, kind, load zone, hub, county, nearest city (reuse the Atlas place data), Data through. Buttons: Copy
   link, Download CSV (every number on the page), Print (a print stylesheet that fits two A4 or Letter pages), Run in
   Battery (`#/battery?loc=...`), Replay its best day (`#/battery/day?loc=...`), Book a call.
2. **Verdict** sentence (Shared contracts) and four tiles: P50 plan ($/kW-yr), P90 (downside) plan, premium over hub
   (mean of the last 12 complete months, $/kW-month), percentile in the latest year. Duration pills 1 h, 2 h, 4 h (`rd`).
3. **Range.** `<RangeCard code dur />` (Step 6).
4. **Premium over hub by month**, from the earliest month on file: bars above and below zero, RTC+B (Dec 5, 2025) marked
   with a vertical line and a label from config. One line under it: months above the hub out of months on file.
5. **Rank by year:** a slope chart of the percentile for each year at 1, 2 and 4 h; the chosen duration in strong colour.
6. **Batteries within 50 miles:** the Atlas map zoomed to the node with a 50-mile ring, operating (filled), planned
   (hollow) and queue (dashed, "approximate location" where `approx`); a table with name, owner, MW, MWh, status, online
   or COD, distance, source. Totals feed the verdict.
7. **Method and sources:** five lines (strategies, premium, percentile, resampling, what the slider does), each source with
   its as-of date, and a link to Learn > Method.
8. **Missing data:** a node without a report file shows "No report for this node yet" and offers the nearest node that
   has one. A hub shows no premium section and says why.

Every chart sits in a `ChartCard`. Every number comes from the files. Extend `numbers.test.ts` to `web/src/v7/report/`.

**Tests:** renders from a fixture report; verdict text for each tier and the "in 2 of 3 years" case; CSV holds every
tile and chart; missing node and hub cases; `rd` round-trips in the address; print stylesheet hides the header and tabs.

---

## Step 6: the range simulator (Sonnet 5.5, high)

**Why.** A range people can watch being made is a range people trust. It is also the most visual part of the report.

**Build** in `web/src/v7/range/`:

1. `ranges.ts`: `mulberry32` and `monthBlockRange(values, n = 10000, seed = 20261212)`, exactly as in Shared contracts,
   returning the totals too (sorted) for the chart. Test with the test vector (equal to 2 decimals) and the `null` rules.
2. `RangeCard.tsx` (`{ code, dur }`):
   - **Quantile dot plot**: 100 dots, each a resampled year (every 100th of the sorted totals), stacked into columns by
     $/kW-yr. On first view the dots fall into place over about 1.5 s; with reduced motion they are drawn in place.
     Markers for P90 (downside), P50 and P10 (upside); the actual past years drawn as labelled ticks below the axis.
   - Two rows: Plan and Perfect foresight. Plan first.
   - When the node's own history starts later than its hub's (nodes start in 2024 unless Step 1 found older node
     prices), a third, lighter row shows the hub's plan range over all its years (2022 to 2026), labelled "Hub <code>,
     <first year> to <last year>", years taken from the file. No modelled node values for years without node prices.
   - A table: P90, P50, P10 for both strategies, $/kW-yr and $/kW-month.
   - **"More batteries nearby"** segmented control: 0%, 10%, 20%, 30% spread cut (`rs`). Off zero, rerun every year of
     the node through `runYear` with `spreadScale` (the v6 pool; show progress per year), rebuild the monthly values,
     recompute the range, and animate the dots from the old to the new positions. Banner: "What-if on past prices: daily
     spreads cut by 20%. Not a forecast."
   - One line under the chart: "Each dot is one year built by picking each calendar month from a random year on file
     (2024 to 2026). Months after RTC+B and before it are mixed."
3. The base range must equal the file's range for the same node and duration (to 2 decimals). Test it.

**Tests:** test vector; base range equals file range; `rs` reaches `runYear` with the right `spreadScale` (mock the
pool); reduced motion draws without animation.

---

## Step 7: Nodes map, screener and Home (Sonnet 5.5, high)

**Why.** Every path should end at a report: the map, the table, the search box and the front page.

**Do**

1. **Nodes map** (was Atlas): add metrics "Premium over hub", "P50 range (plan)", "Years in top 25%" from `runs/` and
   `reports/top.json`-style summaries (compute in the browser from the run files already loaded; no new data file).
   Durations 1, 2, 4 h when run files exist. The node card's first button is "Open report". Keep month play and the
   battery layers; add the queue layer from `assets/batteries.json`.
2. **Screener table:** columns Premium (12 months), P50, P90, Percentile, Years in top 25%, Batteries within 50 miles
   (MW operating / planned and queued). Row click opens the report. CSV includes them.
3. **Search:** a node's default action is "Open report"; others are "Run battery", "Show on map", "Prices". A county, city
   or coordinate opens the report of the nearest node with a report, with "Nearest node to <place>, <distance> miles" on
   top. `#/site?...` does the same.
4. **Home**, top to bottom: hero with the Texas map animation and a search box ("Type a node, county or city"), the three
   headline figures (computed as today, latest year), "Top nodes now" (the 10 first of `reports/top.json`, each a row
   with P50, percentile and a sparkline of monthly premium, clicking to the report), Book a call band. Nothing else.

**Tests:** node card and table rows build the right report address; search on a county lands on its nearest node's report;
`#/site?...` redirect; Home renders top nodes from a fixture and loads no run file.

**From Step 3 (shell):** the tour's second step ("Range") points at an element with `data-tour="home-range"` on Home. Put that attribute on the top-nodes
list you add to Home (until it exists the step points at the Nodes tab). The search actions in `v6/search/search.ts` still say "Open site report" for
a place; make that open the node report. `route.ts` and `App.tsx` are done: the Report page is `v7/report/ReportPage.tsx`.


---

## Step 8: final review (Opus 5.5, high or extra high)

Follow "The final review step" in `docs/PLAN_RULES.md`. Also, for v7:

- The same node, year and duration must show the same revenue on the report, the Nodes map, the screener and Battery
  (Battery is solved live; allow 1%). Check five nodes, including one hub and one 2026 YTD case.
- Every P90 / P10 label follows the finance convention. "Range", never "forecast".
- `/v6/` and the root are unchanged (open both).
- Pick three report links (one West, one Rio Grande Valley, one Houston-area node) that read well, and list them in the
  report to the user for the customer calls.
- Ask the coordinator to create the monthly refresh task from `docs/data-refresh.md`.
