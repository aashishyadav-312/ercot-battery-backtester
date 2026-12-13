STATUS: done

V12 Step 1 (Dec 13, 2026): constraint data. Branch `v12-1-constraints`. Owns `data/fetch_constraints.py`, `tests/test_fetch_constraints.py`.

What changed
- `data/fetch_constraints.py`: downloads NP6-86-CD (real-time, SCED runs) and NP4-191-CD (day-ahead) through the existing archive helpers; monthly caches `data/raw/CONSTRAINTS_<RT|DA>_<yyyy-mm>.parquet`, current month as `.partial`. CLI `python -m data.fetch_constraints --from 2022-01 [--market RT|DA|both] [--summary]`.
- Columns: t_utc, constraint, monitored, contingency, shadow_price, limit, flow, from_station, to_station, from_kv, to_kv. `constraint` is ERCOT's ConstraintName (itself the monitored element); `monitored` is "FROM_TO" stations, empty for interfaces like WESTEX.
- Helpers for Step 3: `read_cached()`, `binding_hours()` (distinct SCED runs x 5 min), `binding_by_interval()` (15-minute `runs`, `shadow_mean`, `shadow_max`), `summarize()`.
- Downloaded Jan 2022 to Dec 12 2026: 1,812,119 real-time rows, 59 months, 29 min (about 25 s a month real-time, 3 s day-ahead). Caches (58 MB) and `summary.txt` are in `/mnt/project-files/v12/constraints/`; copy into `data/raw/` to skip the download.

Decisions
- Start Jan 2022, not Dec 2023: the archive lists both products back to 2021 and V7 prices start in 2022, so Step 3 can associate every price year.
- Rows with ShadowPrice 0 are dropped (ERCOT lists monitored, non-binding constraints with 0). Binding = ShadowPrice > 0.
- Fall-back hour: RepeatedHourFlag Y is the second pass (tested). A constraint binding under two contingencies in one run counts once.
- Top by binding hours, 2025: HMLTN 1,695, 15060__B 1,580, NELRIO 1,268, HAINE__LA_PAL1_1 1,161, 6437__F 1,147. 2026: NELRIO 1,460, 6437__F 884, NE_LOB 762, WESTEX 744. WESTEX is present (630 h in 2025, rank 13).

Tests: 9 added (parse, DST, repost, cutoff, partial cache, helpers). `pytest` 271 pass (262 + 9). Web untouched.
Unverified / caveats
- Some hourly NP6-86-CD files are absent (2022-01 has 669 of 744, 2025 about 99%). Treated as hours with no constraint rows; hours can undercount if ERCOT really lost files.
- SCED sometimes runs more often than every 5 minutes (4 to 9 runs in a 15-minute interval about 4% of the time), so hours = runs x 5 min is approximate; `binding_by_interval` gives Step 3 the exact runs per interval.
- Dec 2026 is through Dec 12 only (partial).
