STATUS: done

V9 Step 0 (Dec 12, 2026). Branch `v9` from `v8` (529a6cf); step branch `v9-0-foundation`.

What changed
- `docs/PLAN_V9.md` saved. `docs/v9-baseline.md` written (code map for Steps 1 to 4, data-live state, Buttondown check, numbers).
- `docs/PLAN_INDEX.md`: V9 status set to in progress.

Decisions
- Env var names are mixed case (`Buttondown_API_Key`); Step 3 reads those first, then the upper-case name from the plan.
- Buttondown key verified with read-only GETs (newsletters 200; 0 subscribers, 0 emails). No write calls.

Baseline: npm test 1396 pass (229 s), pytest 239 pass, main chunk 1,091.55 kB.
Unverified: whether Buttondown's embed form accepts subscriber metadata (Step 3 tests with a throwaway address).
See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v9/
