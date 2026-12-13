STATUS: done

V11 Step 4: final review (Opus 5.5). Branch `v11-4-review` off `v11` (3d2da38). Release notes: `docs/v11-release-notes.md`.

What changed
- Deal maths: merchant loan = the smaller of the P50-after-haircut and P90 tests by default (`sz` = min|p50|p90, finance.json
  `debt.sizedCase.default = "min"`); `bindingCase` is now the merchant test that sets the merchant loan, never `tolled`.
- Deal copy read as a lender: no "better", break-even stated as an NPV equality, debt line names the merchant test and the tolled loan.
- Large load and V4 Method copy: capital charge uses the battery defaults, not "Deal defaults".
- Method page: new "Deal: tolls and debt" part.
- Removed unused: `tollPerKwMonth`, `cumulative`, `bandOption`, `economicsVerdict` (+3 tests).
- PLAN_INDEX: V11 live.

Checks (numbers in the release notes)
- Debt by hand (HB_NORTH 2 h, P90): $63.95/kW = page. Beat share by brute count: 9,248 / 10,000 = page 92%.
- Walk: 14 views x 1280/360 x light/dark, no overflow or errors; redirects for economics and wd checked.
- npm test 1,512 pass (1 skipped), pytest 262, build clean, initial JS 1,330 kB.

Tests changed: deal.test (binding is a merchant test; lesser loan), model.test (debt line), address.test (sz default).
Removed: sizing.test "toll equivalent" and "cumulative", notes.test "economics verdict" (code gone).
Unverified: no lender model comparison (see Known gaps).
See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v11/#/battery/deal
