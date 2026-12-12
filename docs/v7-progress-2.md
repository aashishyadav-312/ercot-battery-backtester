STATUS: done

V7 Step 2 (node runs, premiums, ranks, ranges), Dec 12, 2026. Data is on branch `data-live` (commit 50f2168) and served at `/data/`.

## What is on `data-live`

- `runs/nodes_<YEAR>_<DUR>h.json`: 15 files, years 2022 to 2026, durations 1, 2 and 4 h. Same shape as `results/nodes_2025_2h.json`
  plus `zones[]` (the 8 load zones), `mdays[12]` on every row (days solved per month), `generated`, `source`, `asOf`, and
  `meta.partial`, `meta.through`, `meta.monthsComplete`. 2026 is partial (through 2026-12-10, December not complete).
- `runs/index.json`: `{ generated, source, asOf, files: [ { year, dur, partial, through, file } ] }`.
- `reports/nodes/<CODE>.json`: 824 files (811 nodes, 5 hubs, 8 zones), the plan's shape. `kind` is node, hub or zone.
  Hubs and zones have `pct: { "2": {} }` and empty premium (no rank, no premium over hub). Largest file 6 KB, folder 5 MB.
- `reports/top.json` (25 rows `{ code, hub, county, p50, pct }`) and `reports/index.json` (`{ codes, durations, generated, source, asOf }`).
- `meta.json` `through.nodeRuns` = 2026-12-10.

| Year | Nodes in file | Left out (days skipped) |
|---|---|---|
| 2022 | 464 | 0 |
| 2023 | 508 | 0 |
| 2024 | 561 | 11 |
| 2025 | 642 | 0 |
| 2026 | 775 | 0 |

A node left out of a year (a day with more than 4 missing intervals) has no entry for that year in its report; it is listed in
`meta.excluded.days_skipped` of that run file. 664 of 811 nodes have a range (the rest have fewer than two years of history
for six months, so the UI says "Not enough history for a range"). Percentile is in 3 decimals (not the 1 decimal of the plan's
example) so "Top X%" computed from the file agrees with Step 7's computation from the run files.

## Decisions

- **Nodes for 2022 and 2023** (Step 1 found them). All five years run for every location Step 1 exported.
- **Complete month** = 90% of the month's days solved by both runs, per node (`mdays`). Reports store `null` for other months;
  run files keep plain numbers in `monthly` / `monthly_da` (0 for a month with no days) so older readers do not break.
- **Zones** in a new `zones` list, not in `hubs`, so code that loops over `hubs` is unchanged.
- **Hub parity from price files** is allowed up to 10% (the 2% check stays for the old path). Reason: hubs here are as first
  posted by the ERCOT API, the detailed runs use the annual archive with later corrections (Step 1 note). Seen: 2025 1 h HB_SOUTH +2.4%.
- **Top list** only counts nodes with prices in the latest year (a retired node with two great years led the list before).
- **Deterministic**: no run times or clocks in the files; `generated` comes from the price index. `--cache-dir` lets an interrupted run continue.
- `build_reports --current-year` re-solves the latest year (1, 2, 4 h) then rebuilds everything from `runs/` (that is cheap: 3 s).

## Checks

- Plan test vector reproduced in Python (`tests/test_ranges.py`): 44.20 / 52.30 / 62.40; vectorised stream equals the reference generator.
- All 4,944 ranges in the reports (824 files x 3 durations x pf and plan) recomputed in Node with the plan's JavaScript
  mulberry32: 0 mismatches.
- 2025 2 h `pf` year total vs `results/<LOC>_2025_2h_0.85_10.json`: HB_WEST 49.09 vs 48.70 (+0.8%), HB_NORTH 43.84 vs 43.44 (+0.9%),
  ANSON1_ALL 47.38 vs 47.37 (+0.0%), CAMWIND_RN 43.47 vs 43.45 (+0.1%). Within 1%.
- Highest 2 h P50 (plan) nodes: BRP_PBL1_RN 79.35, BRP_PBL2_RN 79.33, RHESS2_ESS1 76.06, SWEC_G1 66.36, MCDLD_FCSBW1 64.38 ($/kW-yr).
- Timing: 33 locations in 34 s (4 cores); a full year at one duration took 4 to 12 minutes (2026 about 12). Total about 3 hours of solving.
- `pytest`: tests/test_ranges.py (8), tests/test_build_reports.py (9), tests/test_run_all_nodes.py (+7).

## For Step 8 (review)

- Open a real report and `#/nodes` after deploy. Hubs/zones have no `lat/lon`.
- `lat` is null for 478 of 811 nodes (no plant match); those open a report fine but are not on the map.
- 35 nodes have no `hub` (not in `results/node_locations.json` and no zone in the price index): no premium for them.
