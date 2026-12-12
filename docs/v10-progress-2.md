# V10 Step 2 progress: curtailment and sizing maths

STATUS: done (Dec 12, 2026). Branch `v10-2-sizing`, PR into `v10`.

Code: `web/src/v10/sizing/` (`curtail.ts`, `size.ts`, `fourcp.ts`, `verdict.ts`, `index.ts` re-exports all). Pure functions, no UI, no data
loading; each has a test file next to it (41 tests with the config tests, `npx vitest run src/v10`).

## What Step 3 gets

| Need | Function |
|---|---|
| Curtailed hours, events, longest, energy short for one year | `curtailYear(series, { trigger, lmw, fmw })`; `series` is `PriceFile.rt` of the node's load zone (`startMs`, `stepMs`, `price`). `DEFAULT_TRIGGER` is the top 177 hours |
| Range across years for the tiles | `summarizeYears(years)` gives min, mean, max of hours, events, energy short, plus pooled `spans` |
| Event duration that covers `cov` | `coverDuration(spans, cov)` (nearest rank) |
| Battery P, E, cost range, which rule binds | `sizeBattery({ lmw, fmw, bh, bs, coverH })` (cost range from config unless given) |
| Must-serve series for Step 1's engine | `mustServeMw(year, lmw, fmw)`; reserve floor MWh: `reserveFloorMwh(E, rf)` (`rf` is the percent, 0 to 100) |
| Animation: which events the battery covers, SOC at each event | `coverage(year, { curtailedMw, mw, mwh })` (simple drain and refill, not the solver) |
| 4CP avoided from a dispatch | `fourCpAvoided(fourCpYear, { startMs, stepMs }, netDischargeMw, loadMw, rate?)` |
| Verdict and the input that matters most | `configCosts('low'|'mid'|'high')` fills the cost parts, `verdict(inputs)`, `swings(inputs)` (first row is the answer) |

## Decisions (one line each)

- **Top N hours is exactly N hours.** Highest price first, earlier interval first on ties. A price cap makes many ties; "at or above" would pick far more than N. Price mode is "at or above".
- **Event length is the span, gap included** (the load stays off through a gap of 1 h or less). `curtailedHours` counts only curtailed intervals. Energy short sums curtailed intervals only, as the plan says. D_cov uses spans.
- **Missing prices (NaN) are never curtailed**, in both modes.
- **E is usable energy.** `coverage` charges the round-trip loss (default 0.85, as Studio and Data Center) on the way in, so a battery sized by the plan rule serves a D_cov event exactly.
- **4CP import is isolated.** `fourcp.ts` is the only file importing `custom/datacenter.ts` (`countedSpan`, `FourCpYear`). Step 4 must keep those two or move them into this folder and change that one import line. Cut rule is the engine's: min over counted intervals of min(load, net discharge), floored at 0.
- **CRF = 1 / `annuityFactor(rate, life)`** from `data/economics.ts`, defaults 8% and 20 years (the Economics defaults). The generator uses the same life; there is no sourced generator life in config, so this is an assumption the page should name.
- **Wait cost is `vom x months`, treated as one year**, as the plan says (not annualised). With the default $100,000 per MW-month and 24 months it is $2.4M per MW, so waiting only wins when earlier power is cheap. It is a one-off total beside yearly costs: Step 3 and Step 5 should say so beside the bar.
- **Generators:** capital on P, fixed O&M on P, fuel and variable O&M on the curtailed energy a year (`genEnergyMwh`, pass the year's average energy short). Fuel $/MWh = heat rate / 1000 x gas $/MMBtu.
- **Swing:** each input moves down and up 20%; `swing` is how far the base winner's margin over the best other option moves; `flips` is true when the winner changes. Rows come back largest first. Inputs at zero are skipped; nothing to cover returns no rows.

## Arithmetic checked in the tests (hand values)

- 2 days of 15 min prices at $30 with 40..51 (10:00 to 13:00) at $1,000: 12 intervals, 3 h, one event, energy short (100 - 25) x 3 = 225 MWh. Top 3 hours gives the same event, trigger $1,000. A spike at 14:00 to 14:30 joins it (gap 1 h): span 4.5 h, curtailed 3.5 h, 262.5 MWh. A spike 1 h 15 min later stays separate.
- Backup binds: P = max(75, 50) = 75 MW; curtailment 75 x 2 h = 150 MWh; backup 4 x 0.5 x 100 = 200 MWh; E = 200, cost $40.0M to $75.0M at $200 to $375/kWh. Curtailment binds at 5 h: 75 x 5 = 375 MWh, $75.0M to $140.6M.
- Coverage: a 225 MWh battery serves 12 x 18.75 MWh and ends empty; at 200 MWh it is 25 MWh short. Refill over a 1 h 15 min gap is 5 x 75 x 0.25 x 0.85 = 79.69 MWh, so the second event starts there and is 145.31 MWh short.
- 4CP: June interval ending 22:00 UTC counts the 21:45 and 22:00 intervals; discharge 75 and 60 MW, load 100: cut 60 MW x 1000 x $17.14 = $1,028,400.
- Verdict at 100 MW load, 25 MW firm, 75 MW / 200 MWh battery, 8% over 20 years (CRF 0.1018522): battery $57.5M x CRF = $5.857M a year, $78,087 per MW; generators $9.931M + $36,000 fuel + $1.0125M fixed + $4,250 variable = $10.983M, $146,444 per MW; wait $2.4M. Battery wins by $68,358. At $600/kWh generators win; at $1,000 per MW-month and 24 months waiting wins ($24,000). Top swing is generator cost (generator capital is $132,408 per MW, so +/-20% moves the margin $52,963).

## Smoke run on real data (not committed)

HB_NORTH, real-time, 100 MW load, 25 MW firm, top 177 hours: 2024 trigger $92/MWh, 145 events, longest 21 h; 2025 trigger $110/MWh, 119 events, longest 13.75 h; energy short 13,275 MWh a year; D95 = 4.75 h; battery 75 MW / 356 MWh, $71M to $134M; it covers 94% of 2025's events. Note for Steps 3 and 5: at a hub the top 177 hours sit near $100/MWh, not at scarcity prices, so the proxy gives many short events. The page already says the trigger is a proxy; a price trigger of a few hundred dollars gives fewer, rarer events.

## Gates run

`npx tsc --noEmit`, `npx vitest run src/v10 src/copy src/shell/numbers.test.ts`, `npm run build`, `node scripts/check-no-fixture.mjs`: all pass. No file outside `web/src/v10/sizing/` and this note changed.
