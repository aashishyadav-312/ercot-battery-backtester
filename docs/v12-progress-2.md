STATUS: done

V12 Step 2 (Dec 13, 2026): planned transmission projects. Branch `v12-2-projects` off `v12`.

What changed
- `data/fetch_tpit.py` (new): finds the newest public TPIT workbook link on ercot.com/gridinfo/planning, reads the Planned, Future and Completed sheets (header on row 2, columns by header text), writes `results/v12/congestion/tpit_projects.json`. `--file` takes a hand-downloaded workbook; on any failure the old file stays and `tpit_projects.error.json` says why (same pattern as `data/fetch_queue.py`).
- `tests/test_fetch_tpit.py`: 10 tests on a tiny synthetic workbook (keep rules, duplicates, flags, counties, station names and matching, link choice, deterministic output, failure keeps old file).
- `results/v12/congestion/tpit_projects.json`: built from the October 2026 report (as of 2026-10-01): 1,918 projects (Future 1,505, Planned 249, Completed 164; 741 kB). 44 are 765 kV, 72 are `datePassed`.

Decisions
- "This month" is the report's own as-of month, so the same workbook always gives the same bytes.
- Planned sheet rows whose projected date is before the as-of month with no actual date (about 72 within a year) are kept and flagged `datePassed`, not dropped: ERCOT leaves them on that sheet and they may already relieve a constraint. UI wording: "date passed, not confirmed".
- 9999-01-01 and 1900-01-01 in a date cell mean no date (17 Future rows had a 9999 actual date).
- A project number on several sheets keeps Completed, then Planned, then Future (5 duplicates). Cancelled and RTPProjects sheets unused: RTP only lists regional-plan numbers that point back at TPIT.
- Station names: `normalize_station`, `station_keys`, `station_matches(code, keys)`. A constraint code (`MULBER1`) matches a project station when its letters (digits and anything after `_` cut) are a prefix of the key (`MULBERRY`) and 5+ letters long; 4 letters must equal a key; shorter never match. This is a lead only: Step 3 should store `match: element` vs `county` and say so. `HARGRO` (Hargrove) found nothing, `BLUF_C` is cut to `BLUF` and does not match; both fall to the county rule.

Step 3 hooks
- Project fields: `id, title, description, owner, status, inService, dateKind, datePassed, kv, counties, from, to, stations, sheet`. Constraint side needs FromStation, ToStation (and the monitored name) from Step 1.
- County match needs each constraint's counties, which the constraint files do not carry. Step 3 must derive them (for example from the stations of projects, or from `assets/` coordinates) or fall back to `element` matches only. Unresolved here.
- Refresh hook (`scripts/refresh_live.py`) is Step 3's: call `python -m data.fetch_tpit` monthly (the report is monthly).

Not verified: other months' workbooks (only October was opened); the layout is read by header text, so small changes should survive.
Timing: download 0.6 MB and parse about 3 s.
See it: no UI yet. Step 4 shows projects on `/v12/`.
