# V13 baseline (v12 as of Dec 13, 2026, branch `v12` at 9f277ee)

Written by V13 Step 0. Later steps read this instead of exploring. Rules: `docs/PLAN_RULES.md`. Plan: `docs/PLAN_V13.md`.

## What Step 3 removes or moves

| Thing | Where |
|---|---|
| Trends view | `web/src/v6/markets/TrendsPage.tsx` (158 lines; `TrendCards` line 65 renders `RevenueByYear` then `RtcbCard`); mounted from `web/src/App.tsx` (`SHOWS_DATA` line 47, page map line 51) |
| "Revenue by year at the five hubs" card (the one chart that stays) | `RevenueByYear` in `TrendsPage.tsx` (line 86; controls Length, Wear cost, Strategy; uses `revenueByYear`/`yearBarsOption` from `trends.ts`/`trendCharts.ts`) |
| "Before and after RTC+B" card (removed) | `RtcbCard` in `TrendsPage.tsx` (line 126); data `rtcb.json` via `loadRtcb` in `web/src/data/loader.ts:42`; helpers in `v6/markets/trends.ts` and `trendCharts.ts`; `RTCB_GO_LIVE` in `v4/config.ts`; types/fixtures `web/src/data/research.ts`, `research.fixtures.ts` |
| Route | `web/src/shell/route.ts`: `PageKey` has `'trends'` (line 15); `TABS` market views Prices, Trends, Constraints (line 109 to 114); legacy aliases that land on trends: `''` (line 49), `findings`, `research` (line 62); `route.test.ts` and `v6/search/search.test.ts` mention it; `pages/Learn.tsx` and `pages/Method.tsx` link to it |
| Keep the RTC+B marker | report premium chart (`v7/report/charts.ts`, `config.ts` `RTCB`), fleet charts, `v4/method/methodFacts.ts` paragraph |

New code goes in `web/src/v13/`. The new route key is `track` (address `#/market/track`); `#/market/trends` and the old aliases must redirect there, query kept.

## Data Step 1 builds on

- `data-live` today (meta.json, Dec 13): `through` prices 2026-12-10, nodeRuns 2026-12-10, fleet 2026-09-30, digest 2026-12-06, congestion 2026-12-12. No `track/` folder yet.
- Hub revenue: `runs/nodes_<year>_<1|2|4>h.json` hold `hubs[]` with `monthly` and `monthly_da` ($/kW per month) but **no per-day revenue**. Per-day perfect-foresight revenue exists as code: `solve_days` and `solve_range` in `scripts/run_all_nodes.py` (line 324, from V9; returns `$/kW` per date for any location, net of degradation, 100 MW, RTE 0.85, wear $10/MWh). **There is no per-day output for the day-ahead plan strategy**: `model.forecast.run_da_schedule` (line 94) returns `dar["daily"]["da_rt_revenue"]`, which Step 1 must wire in for hubs (hubs only, 6 hubs x 5 years x 3 durations x 2 strategies: small).
- The 2026 year is partial (through Dec 10); a month is scored only when its prices are complete (the plan's "late" rule).
- Range code to reuse: `model/ranges.py` (Python twin of `web/src/v7/range/ranges.ts`): `mulberry32`, `stream(seed, count)`, `SEED = 20261212`, `DRAWS = 10_000`, nearest-rank percentile `q`. V13 uses seed `YYYYMM` and 7-day blocks over a +/-15 day window, so it is a new function in `model/track.py`, not a change to `ranges.py`. Reuse `stream`.
- The refresh hook pattern is `scripts/refresh_live.py`: `--fleet`/`--fleet-only` and `--congestion`/`--congestion-only` (line 335 to 338). Add `--track` the same way, and update `docs/data-refresh.md`.
- Weekly task: v9 weekly refresh prompt lives in `docs/data-refresh.md`; the stored scheduled task was **not** replaced by the user (it still runs the older monthly prompt). Step 1 must give the coordinator the new prompt text in its final message.

## Tests, build, size (Dec 13, 2026, Step 0; v12 plus docs only)

- `npm test` (from `web/`): 1,542 pass, 1 skipped, 217 s.
- `pytest` (repo root, after `pip install -e ".[dev]"`): 299 pass, 24 s.
- Main chunk `dist/assets/index-*.js`: 1,235.64 kB (406.26 kB gzip). `check-no-fixture` passes.

## What Steps 1 to 4 can rely on

- Branch `v13` from `v12`; `/v13/` is built from the branch name by `deploy.yml` on `main` (no change to `main` needed); Preview pill and noindex carry over.
- Step branches: `v13-1-track`, `v13-3-remove` (wave 1, in parallel), `v13-2-ui` (wave 2), `v13-4-review` (wave 3).
- Route contract between Steps 2 and 3: key `track`, slug `track`, label "Track record", file `web/src/v13/` (page `TrackPage`). Step 3 owns `route.ts` and `App.tsx` and registers a placeholder page that Step 2 replaces; Step 2 owns everything under `web/src/v13/`.
- Gotcha: `gh pr` and GraphQL are blocked; use `gh api`. Run Python from the repo root after `pip install -e ".[dev]"`.
