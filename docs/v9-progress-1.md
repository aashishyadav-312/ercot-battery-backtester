STATUS: done

V9 Step 1 (Dec 12, 2026): weekly digest data and feed. Branch `v9-1-digest`. Live: https://aashishyadav-312.github.io/ercot-battery-backtester/data/digest/latest.json (no page uses it until Steps 2 and 4 merge).

What changed
- `scripts/run_all_nodes.py`: `--from` / `--to` (with `--prices-dir`) and `solve_range()`: daily 2 h LP revenue ($/kW) and 2 h spread per day for every location, any date range (may cross a year). Additive.
- `scripts/export_node_prices.py`: `day_spreads_dated()` (same rule as `day_spreads`, which now calls it).
- `scripts/build_digest.py` + `tests/test_build_digest.py` (12 tests; pytest 251 pass). Writes `digest/<Monday>.json`, `latest.json`, `index.json`, `feed.xml`, `digest/assets/<Monday>.json`; moves `meta.json` `through.digest`.
- `docs/data-refresh.md`: weekly schedule, the digest section, the new weekly task prompt (see below).
- data-live commit 7c79226: first digest, week Nov 30 to Dec 6 (file 2026-12-07.json, 149 KB, 788 locations); deploy run 49024111514 succeeded; /data/digest/ serves.

Shapes (also sent to the Step 2 thread): see `scripts/build_digest.py` docstring and the `fields` block in each file. index.json = `{generated, source, asOf, weeks:[{date,from,to,file}]}` newest first. spreadChange is a fraction; spread28 is the 28 days BEFORE the week; spreadWeeks = 5 weekly means (sparkline).

Decisions
- File date = the Monday after the week. Week end override: `--week-end`.
- Revenue windows (month to date, 30 days) need every day solved, else null. Spread means need 80% of days.
- Battery identity = name + county, so a planned project that comes online is a status change, not an addition. First digest has no earlier snapshot, so assetsAdded is empty (`assetsSince` null); the next monthly assets refresh fills it.
- Movers use the mean daily spread (the plan's rule), so one or two $3,000+ spike days can dominate (OLMITO_RN this week: Dec 3, 5 and 6). Step 3's email should say "spike days" if it quotes these; a median-based mover list is an option later.

Checks: HB_NORTH recomputed by hand from the price file: spread7 34.35, spread28 61.81, month to date 0.249: same as the digest. The method also reproduces Oct 2026 monthly revenue in `runs/nodes_2026_2h.json` (3.02). Rerun gives identical bytes.
Timings (4 cores): 6 days x 788 locations 10 s; the whole digest (60 days + last year's month to date) 98 s.
Unverified: Monday scheduled run end to end (first one Dec 14 if the task is changed); feed.xml in a feed reader.

NEW SCHEDULED TASK PROMPT: the weekly prompt is in `docs/data-refresh.md` under "The scheduled task" (schedule `CRON_TZ=America/Chicago 0 5 * * 1`). A thread cannot edit the old task; the coordinator should replace it with that text or make it say "follow docs/data-refresh.md on the newest vN branch".
