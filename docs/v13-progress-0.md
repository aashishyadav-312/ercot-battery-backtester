STATUS: done

V13 Step 0 (Dec 13, 2026). Branch `v13` from `v12` (9f277ee, after PR #119); step branch `v13-0-foundation`.

What changed
- `docs/PLAN_V13.md` saved. `docs/v13-baseline.md` written: where Trends, its two cards, the RTC+B data and the route aliases live; what hub revenue data exists (monthly only; per-day PF via `solve_days`, no per-day day-ahead plan output yet); the range code to reuse; the refresh hook pattern; numbers.
- `docs/PLAN_INDEX.md`: V13 set to in progress.
- No app code changed, no config added.

Decisions
- No change to `main`: the earlier deploy already builds `/v13/` from the branch name.
- Route contract: key `track`, address `#/market/track`, label "Track record". Step 3 (wave 1) registers the route with a placeholder page and redirects Trends; Step 2 (wave 2) replaces the placeholder in `web/src/v13/`.
- New range code goes in `model/track.py` (seed `YYYYMM`, 7-day blocks); `model/ranges.py` stays untouched and its `stream` is reused.

Tests: none added. Baseline: `npm test` 1,542 pass, `pytest` 299 pass, main chunk 1,235.64 kB, `check-no-fixture` passes.
Unverified: whether `scripts/refresh_live.py` runs without secrets for a track-only step (Step 1 decides).
Waves (from the plan): 1 = Steps 1 (`v13-1-track`) and 3 (`v13-3-remove`) in parallel; 2 = Step 2 (`v13-2-ui`); 3 = Step 4 Opus review (`v13-4-review`).
See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v13/
