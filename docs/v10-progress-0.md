STATUS: done

V10 Step 0 (Dec 12, 2026). Branch `v10` from `v9` (d99645d, after PR #101); step branch `v10-0-foundation`.

What changed
- `docs/PLAN_V10.md` saved. `docs/v10-baseline.md` written (47 lines: where Data Center mode, 4CP, 12CP and `datacenter.ts` live, their tests, what Step 4 must watch, numbers).
- `web/src/v10/config/largeload.json` + `largeload.ts` + test: SB 6 threshold and backup share, ERCOT curtailment authority, PCLR, co-location bar, battery cost range, generator stand-in, gas price, 4CP rate, the 177-hour proxy, input defaults and bounds, the honest-frame sentence. Every entry has `source` and `asOf`; the test enforces that and the `assumption: true` flags.
- `docs/PLAN_INDEX.md`: V10 set to in progress.

Decisions
- Sources reopened Dec 12 (Modo capex and benchmark, BNEF, Foley, White & Case, GridLab, Utility Dive, NPRR 1234, EIA, UTA gas chapter). Battery $200 to $375/kWh is a derived range from Modo medians (4 h $201, 2 h $325 plus 15% US), flagged assumption; BNEF $109/kWh is global turnkey, noted as context only.
- Not found: a sourced reciprocating-engine cost. Generators use the simple-cycle turbine figures ($1,150 to $1,450/kW, 8,000 to 10,000 Btu/kWh, O&M) from a UTA guide that cites Lazard June 2025, flagged assumption. No 2027 gas price confirmed; $4/MMBtu is flagged assumption. Value of earlier power ($/MW-month) has no public source: a flagged placeholder.
- The Duke 177 hours is study-wide, not ERCOT: config says so.
- PCLR is draft language (GridLab July 2026); NPRR 1234's page does not mention it. Marked "proposed".
- No change to `main`: the deploy from earlier versions already builds `/v10/` from the branch name.

Tests: 6 added (config). Baseline in `docs/v10-baseline.md`. Unverified: nothing runs yet; only config exists.
See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v10/
