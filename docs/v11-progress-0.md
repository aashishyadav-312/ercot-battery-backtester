STATUS: done

V11 Step 0 (Dec 13, 2026). Branch `v11` from `v10` (e7894fe, after PR #107); step branch `v11-0-foundation`.

What changed
- `docs/PLAN_V11.md` saved. `docs/v11-baseline.md` written: where Economics, best length, range across years, fade, toll tile, `wd` and the revenue sources live, their tests, how the v7 range is read, numbers.
- `web/src/v11/config/finance.json` + `finance.ts` + test: merchant haircut (30 to 50%), coverage ratios (tolled 1.20x P90; merchant 1.40x P50 and 1.15x P90), debt tenor, SOFR base and spreads, gearing cross-check, tax credit and the "before income tax" simplification, toll term and market note, toll price rule, equity discount rate, form bounds. Every entry has `source`, `asOf` and `checked`; picks and placeholders say `assumption: true`; the test enforces both.
- `docs/PLAN_INDEX.md`: V11 set to in progress.

Decisions
- Sources reopened Dec 13: SunRaise Capital underwriting note (2026-06-24: haircut, coverage, tenor, spreads, gearing, credit, IRR targets, 7-year toll on 20-year debt), Morgan Lewis (March 2026: credit eligibility, lenders finance merchant with less leverage), Modo (toll count, shorter tolls price lower; prices paywalled), sofrrate.com (SOFR 3.91 to 4.15% Dec 1 to 10). Milbank and Advaklim gave no numbers used.
- Not found: any public ERCOT toll price. Config says so; the toll starts at the node's P90 year-one revenue / 12 as a placeholder (assumption).
- SunRaise does not say whether its 1.40x P50 applies before or after the haircut. Config applies it to P50 after the haircut (stricter) and marks it assumption.
- Defaults are picks inside published ranges (haircut 40%, P90 coverage 1.15x, tenor 15 years, spreads 240 and 425 bps, base 4.0%, discount 10%) and are all labelled assumption.
- Most numbers rest on one adviser article; the config caveat tells the visitor they are conventions, not a lender quote.
- No change to `main`: the deploy from earlier versions already builds `/v11/` from the branch name.

Tests: 6 added (config). Baseline in `docs/v11-baseline.md`. Unverified: nothing runs yet; only config exists. `/v11/` serving is checked after merge.
Waves for later steps (from the plan): 1 = Step 1 (deal maths) and Step 3 (removals) in parallel; 2 = Step 2 (Deal view); 3 = Step 4 (Opus review). Step branches `v11-1-maths`, `v11-3-remove`, `v11-2-deal`, `v11-4-review`.
See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v11/
