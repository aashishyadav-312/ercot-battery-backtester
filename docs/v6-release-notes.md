# Chargeline v6 release notes

v6 turns the site from a report on ten locations into a set of tools that run a battery anywhere ERCOT publishes
prices. Every figure is still a backtest on past prices. A what-if changes past prices; it is never a forecast.

Status: Steps 0 to 11 of `docs/PLAN_V6.md` are on branch `v6`. Nothing is on `main` yet (owner rule, Dec 6), so the
live site still shows v5.

## New

- **Prices for every node.** Price files for every hub, load zone and resource node with full real-time coverage:
  585 locations in 2024, 655 in 2025, 788 in 2026 to date, on branch `data-prices` (Step 1). Studio, Day replay,
  Markets and Economics can run any of them.
- **Solves in the browser on a worker pool.** A year is split into months and solved by up to six workers, so charts
  fill in as months finish and moving a slider back is instant (Step 2).
- **New layout.** Five tabs: Home, Atlas, Studio (Battery, Day, Economics), Markets (Prices, Trends, Today), Learn
  (Basics, Site guide, Findings, Method, Limits, Glossary, About). A global search opens with `/` or Ctrl+K on any
  page. The scenario (place, year, battery) travels in the address from tool to tool (Step 3).
- **Studio** runs any location and year, with sliders for length, efficiency, wear cost and start charge, and six
  result sections: Summary, Months, Days, Operation, Plan vs perfect, Stack (Step 4).
- **Day replay** shows one day of prices and what the battery did, hour by hour, for either strategy (Step 5).
- **Markets**: Prices (heatmap, duration curve, spreads, basis to a hub) and Trends (revenue by year, fleet, before and
  after RTC+B, revenue stack, top-10-day share). Today is the old Live page (Step 6).
- **Atlas**: one metric menu, month play, operating and planned battery layers, a minimum revenue filter, a node card
  with links into the tools, a compare tray and a wider screener table (Step 7).
- **What-ifs in Studio**: scale daily price spreads, remove the best days, upload your own prices, compare up to three
  scenarios, and save scenarios in the browser (Step 8).
- **Economics**: best battery length, range across past years, capacity fade, toll equivalent; reads the shared
  scenario (Step 9).
- **Home**: search first, four tool cards, hub ranking, a five-step tour, Book a call (Step 10).
- **Part years are labelled** (Step 11): the Studio year menu and the scenario bar say YTD, with the last price day;
  compare rows say annualized. A what-if headline starts with "What-if", and the cards it does not change say so.

## Moved

Every old address still works and keeps its query. Checked in a browser for all 34 old addresses in Step 11.

| Old | Now |
| --- | --- |
| `#/research/overview`, `/revenue`, `/charging`, `/reality`; `#/overview`, `#/revenue`, `#/dispatch`, `#/realism` | Sections of Studio (`#/studio`) |
| `#/research` | Learn > Findings (`#/learn/findings`) |
| `#/research/method`, `#/method` | Learn > Method (`#/learn/method`) |
| `#/home/live`, `#/live` | Markets > Today (`#/markets/today`) |
| `#/atlas/sites`, `#/atlas/detailed`, `#/map` | Atlas (`#/atlas`) |
| `#/studio/custom`, `#/studio/compare`, `#/custom`, `#/compare` | Studio (`#/studio`) |
| `#/economics`, `#/research/economics` | Studio > Economics (`#/studio/economics`) |
| `#/start`, `#/guide/...`, `#/learn?s=...` | The matching Learn page |
| `#/about` | Learn > About |

## Removed

- The separate run pages (Run overview, Revenue, Charging pattern, Reality check) and the ten-location study sites
  map. Their charts live on in Studio and Atlas.
- Atlas Advanced switch (`adv=1` is ignored; the metric menu has every metric) and the metric pills.
- Home sections "What a schedule keeps", "The gap that matters" and "Longer earns more per kW".
- The energy plus ancillary strategy card on the run pages. Findings keeps the ancillary chart.
- Daily temperature on the ten best days (it was on the Revenue page only).
- Step 11 cleanup, one commit: the retired page files, the old Texas map components, the Ancillary and
  ContextSection cards, `v5/advanced.ts`, the Placeholder page, the single-worker `custom/worker.ts`, and helpers,
  icons and CSS classes nothing used. About 2,400 lines.

Tests removed with that code, because the behaviour is gone on purpose (10 tests):

- `v5/v5.test.ts`: Atlas Advanced switch in the address (2).
- `data/ancillary.test.ts`: solver gap bounds, rounding uncertainty and paired windows for the removed stack card (3).
- `data/atlas.test.ts`: the old ranked list (2). The load zone test was kept.
- `data/home.test.ts`: the "Longer earns more" story (1).
- `data/notes.test.ts`: the study sites subhead (1).
- `data/studio.test.ts`: the old all-locations compare table (1).

Changed, not removed: `theme/chartColors.test.ts` lists the v6 chart files in place of the deleted ones;
`shell/numbers.test.ts` now also scans every v6 screen for typed result numbers.

## First load

Home no longer fetches the node price index (about 140 kB) or the node county index (about 66 kB); search loads them
when it opens. No page loads the solver, its worker or the HiGHS wasm before a run. Atlas loads its map files on Atlas
only. Main bundle: 1,128.50 kB before Step 11, 1,125.10 kB after (373.4 kB gzip).

## Known gaps

- **No preview yet.** The `/v6/` preview deploy waits on branch `v6-0-deploy` (Step 0). When v6 replaces main, the
  root build in `deploy.yml` must also check out `data-prices`; without it the live site offers only the ten built-in
  locations.
- **Main bundle is still large** (1.1 MB). It carries Mantine and ECharts; splitting ECharts out of the first load is
  the next step.
- Atlas hub figures come from the all-node run and differ by about 1% from Studio's hub presets, which use the archive
  prices (documented hub-source rule).
- Day replay applies the spread scale but shows a removed best day as it was solved.
- Step 5 has no progress note.
- The monthly refresh PR #37 is still open, so the results data ends in late October 2026.

## How to see it

```
git checkout v6
git worktree add .data-prices data-prices   # optional: without it only the ten built-in locations run
cd web && npm ci && npm run build && npm run preview
```

Then open http://localhost:4173/ercot-battery-backtester/.
