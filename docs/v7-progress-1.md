STATUS: done

V7 Step 1 (prices), Dec 12, 2026. Data is on branch `data-live` (served at `/data/` after the next deploy).

## What is on `data-live` now (`prices/nodes/index.json`)

| Year | Through | Locations | Nodes | Hubs | Zones | MB |
|---|---|---|---|---|---|---|
| 2022 | 2022-12-31 | 477 | 464 | 5 | 8 | 46.1 |
| 2023 | 2023-12-31 | 521 | 508 | 5 | 8 | 47.6 |
| 2024 | 2024-12-31 | 585 | 572 | 5 | 8 | 53.0 (unchanged) |
| 2025 | 2025-12-31 | 655 | 642 | 5 | 8 | 60.9 (unchanged) |
| 2026 | 2026-12-10 | 788 | 775 | 5 | 8 | 68.2 (was through 12-05) |

`meta.json`: `through.prices` 2026-12-10 (Dec 10 is the last complete Central-time day; the run was Dec 11, 23:5x Central).
`prices/` is now 270 MB (was 173 MB). The site-size check in `deploy.yml` warns at 900 MB; watch it as versions pile up.

## Finding: nodes exist before 2024 (the plan assumed they did not)

The plan said the API serves resource nodes only from mid-December 2023. The probe found the archive API lists **and
downloads** every 15-minute RT file (`NP6-905-CD`) and day-ahead file (`NP4-190-CD`) back to at least January 2021, with
the same columns and resource-node rows (type `RN`: 429 in Jun 2021, 468 in Jan 2022, 549 in Jun 2023, 578 in Jan 2024).
So 2022 and 2023 were fetched with the existing `data.fetch_all_nodes` and exported with the same exporter as every
other year: no separate hub archive reader, no 30-minute probe fallback, nothing special in `docs/data-refresh.md`
except this note. I built an annual-archive reader for hubs first (`NP6-785-ER`), found the API covered it, and deleted it.
2021 is available the same way but was not fetched (Winter Storm Uri, +45 MB).

Checks against ERCOT's own annual hub archive (NP6-785-ER, independent source), 2022: timestamps match on all 35,040
intervals for HB_WEST; 15 intervals differ by more than one cent (HB_WEST on 2022-07-08 13:30 to 14:30 Central, and two
more); the archive holds ERCOT's later corrected prices, the API archive holds the prices as first posted. 2022 stats
are therefore as-posted. Not material for a range; stated here so nobody is surprised.

Nodes that did not run the whole year are left out of that year by the 99% rule (2022: 60, 2023: 84, 2026: 73), so a node
that came online in mid-2023 starts its history in 2024.

## What changed in the repo

- `scripts/refresh_live.py` (new): one command to refresh a year into `.data-live` (or `--out`), merge the index, update
  `meta.json` (`generated` = today Central, `through.prices` only moves forward, other keys such as `queue` kept),
  re-export the current year into a `.data-prices` worktree when one exists (so `/v6/` stays fresh), and print what
  changed. `--year`, `--out`, `--dry-run` (computes in a scratch folder, writes nothing), `--no-v6`.
- `scripts/export_node_prices.py`: the fetch-and-partial-month block of `main()` is now `load_year(year, partial)`
  so `refresh_live` reuses it. Behavior unchanged.
- `tests/test_refresh_live.py` (7 tests): real run, second run is a no-op with identical bytes, extending a year,
  dry run changes nothing, dry run on an empty folder, other years kept and meta never moves back, `.data-prices` copy.
- `docs/data-refresh.md` (new): the one command, follow-ups, the deploy trigger, the scheduled-task prompt for the coordinator.
- `pytest`: 154 pass (147 before + 7). No web code changed, no test removed.

## Decisions

- `meta.json` keeps the contract shape `{generated, through}` only (no `source`/`asOf` keys); it is a control file, not a data file.
- A refresh rewrites every file of the current year (the year grows), so a monthly refresh adds about 70 MB to the git
  history of `data-live`. That is fine for months; if it grows heavy, a later step can export only the changed tail.
- `generated` is the Central-time date of the run, so the same inputs on another day give a new `?v=` (intended: a
  fresh cache key). Price files themselves are deterministic.
- Data is pushed to `data-live` first, the code PR into `v7` second. The push to `v7` re-runs the deploy, which
  publishes the data.

## Unverified

- The deploy after this merge was not yet seen at the time of writing; check `/data/prices/nodes/index.json` lists 2022 to 2026.
- A GitHub-runner refresh was not tried (ERCOT often refuses runner addresses); the schedule is a Claude task.

## Next

Step 2 (node runs, premiums, ranks, ranges) can start: years 2022 to 2026 are all in `prices/nodes/`.
