STATUS: done

V12 Step 0 (Dec 13, 2026). Branch `v12` from `v11` (4e7d55d, after PR #112); step branch `v12-0-foundation`.

What changed
- `docs/PLAN_V12.md` saved. `docs/v12-baseline.md` written: where the Prices basis section, `b` parameter and Trends revenue stack live and what depends on them; where the report section and Constraints view go; the shape of both ERCOT constraint products; the TPIT source; numbers.
- `docs/PLAN_INDEX.md`: V12 set to in progress.
- No app code changed, no config added (the plan has no Step 0 config).

Decisions
- Probed NP6-86-CD and NP4-191-CD for one day at each end of the range (Dec 15, 2023 and Jun 10, 2025): both list and download with the existing archive helpers. Columns are in the baseline. NP6-86-CD includes rows with shadow price 0, so Step 1 must keep only positive shadow prices as "binding".
- TPIT is a public monthly workbook linked from the ERCOT planning page; Step 2 discovers the newest link.
- No change to `main`: the earlier deploy already builds `/v12/` from the branch name.

Tests: none added. Baseline: `npm test` 1,512 pass, `pytest` 262 pass, main chunk 1,231.84 kB.
Unverified: the full history of both products (only two days probed); TPIT workbook layout (page fetched, workbook not opened).
Waves (from the plan): 1 = Steps 1, 2, 5 in parallel; 2 = Steps 3, 4 in parallel; 3 = Step 6 Opus review.
See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v12/
