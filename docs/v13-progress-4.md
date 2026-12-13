STATUS: done

V13 Step 4 (Dec 13, 2026): final review (Opus 5.5). Branch `v13-4-review` off `v13` (ce99ea4). Full notes: `docs/v13-release-notes.md`.

What changed
- Track record page: a warning beside next month's range while the record runs more than 5 points under target (`model.caution`,
  `NextMonth` `warn`), reading published months once scored and the backtest until then. `model.reading` says "sat too high/low"
  when misses fall on one side and "too narrow" only when they fall on both.
- `PastYears`: dropped the "Finding N" link (it redirected to this page) and says where the year to date stops (`years.ts` `through`).
- Help > Method: "Track record: next month's range" in the technical notes (`TARGET_HIT_RATE`, `TRACK_DRAWS` from `v13/track/config.ts`).
- `scripts/build_track.py`: `PUBLISH_FROM_DAY` 22 -> 1 (first run of a month publishes next month; bytes do not depend on the day).
  `docs/data-refresh.md` updated, plus a note that the stored task has no track step.
- `scripts/track_proposal_check.py` + `docs/v13-method-proposal.md`: a level-scaled method, backtested, NOT applied.

Checks: `--rebuild-check 2027-01` from data-live 7b846c5 byte-identical; look-ahead poison test 0 of 690 cells changed; walk at
1280/360 light/dark, redirects, Home first load. No data-live change.

Tests: `model.test.ts` +1, `TrackPage.test.tsx` +1, `Method.test.tsx` +1, `years.test.ts` extended, `tests/test_track_proposal_check.py`
(2); `test_build_track.py` publish-day test rewritten for the new rule. No test removed.
Needs the user: the scheduled task (no track step today), and a yes or no on the method proposal.
