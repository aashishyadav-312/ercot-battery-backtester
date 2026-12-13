STATUS: done

V13 Step 1 (Dec 13, 2026). Branch `v13-1-track` from `v13`. Range builder, scorer, backtest, first publication.

What changed
- `model/track.py`: the range (month +/- 15 days in every earlier year, 10,000 synthetic months of 7-day blocks, mulberry32 seed YYYYMM, last block cut), month total, pinball loss, scoring, hit-rate summary.
- `scripts/build_track.py`: `--daily`, `--backtest`, `--publish YYYY-MM`, `--score`, `--auto`, `--rebuild-check`. `refresh_live --track` / `--track-only` call it.
- `data-live` `track/` (7b846c5): `daily_2022..2026.json` (5 hubs x 1/2/4 h x pf/plan, $/kW per day), `backtest.json` (2025-01 to 2026-11, 690 cells), `2027-01.json` (published Dec 13), `scores.json` (empty until Feb), `index.json`; `meta.json` through.track.
- `docs/data-refresh.md`: new weekly prompt (steps 7 congestion, 8 track, renumbered 9 to 11) and a "track record" section.

Decisions
- Hubs: the five on file (HB_HOUSTON, HB_NORTH, HB_PAN, HB_SOUTH, HB_WEST), not six. Strategy keys `pf` (perfect foresight) and `plan` (day-ahead plan settled real time); daily plan revenue added via `model.forecast.run_da_schedule`, hubs only.
- Windows are anchored in years before the month's year, so no day on or after the month can enter (also enforced per run). Cells need 2 past years with a full 7-day run.
- Publish from the 22nd (plan says 25th) so a Monday run always falls inside the window, even in February; history cannot change between the two dates. The first month (2027-01) was published by hand on Dec 13.
- Scoring: a cell is scored once its month is over and >= 90% of its days solved (actual scaled to the full month, `daysSolved` kept); `late` if scored more than 14 days after the month ended. Pinball names follow the P label: pinball90 = P90 value at level 0.1.
- "The commit link" is the GitHub commit-history URL of the file on `data-live` (`index.json` `published[].url`), because a file cannot contain its own commit hash.

Result to know before Step 2 shows it: backtest hit rate inside P90 to P10 is 62.5% overall (1 h 49.6%, 2 h 60.9%, 4 h 77.0%); 0% above P10, 37.5% below P90. Every miss is a revenue shortfall: the method uses 2022 to 2025 history and ignores battery fleet growth. Reported as is; the method was not tuned on the backtest.

Tests: `tests/test_track.py` (14), `tests/test_build_track.py` (7), two in `tests/test_refresh_live.py`. `pytest` 322 pass (was 299). No web code touched.
Timings: daily solve 75 hub-years in 75 s on 4 workers; backtest 2 s; publish under 1 s. `--rebuild-check 2027-01` says byte-identical.
Unverified: the weekly task has not run `--track-only` end to end against live prices (dry run and tests only). The stored task still has the older prompt.
