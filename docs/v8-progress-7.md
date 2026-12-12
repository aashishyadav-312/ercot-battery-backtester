STATUS: done

# V8 Step 7: final review (Dec 12, 2026)

Branch `v8-7-review`, merged into `v8`. Nothing on `main`; the root still opens `/v6/`; `/v8/` keeps the Preview pill and `noindex`.

## Checked against the real files (Steps 3, 4 and 6 were built on fixtures)

| Check | Result |
|---|---|
| Fleet tiles against `index.series` (assets, ranked, MW, median $/kW-month, median capture, days), every month | Equal, all 10 months |
| `perKw` = total / (MW x 1,000) x daysInMonth / days, every row of Mar and Sep 2026 | Equal (0 of 534 rows off) |
| Units: `capture` a share, `perKw` and `opportunity` $/kW-month, money fields $ over counted days | As the page reads them, except the two fixes below |
| One battery-month by hand: Connolly BESS (CNLY_ESS_RN), Sep 2026, separate code over the raw SCED, DAM and RT MCPC caches and the node's price file | Energy $427,377 vs file $426,666 (0.17%); AS $78,195 vs $78,189 (0.01%); $/kW-month 4.041 vs 4.036. The gap is the interval averaging, not a rule |
| Real-time AS rule, (RT award minus DA award) x RT MCPC | Matches the resource part of ERCOT's real-time AS imbalance settlement (Protocols 6.7.5; ERCOT's 2026 AS settlement training writes RTxxIMBAMT as the sum over resources of RT AS revenue minus 1/4 x DA award x RT MCPC, plus QSE self-arranged and trade terms). The QSE terms are not public. Assumption text updated in `model/fleet.py` and in `fleet/index.json` on `data-live` |
| Fleet at 77 to 93% of Modo | Expected: Modo includes deployment energy and settlement items the disclosure lacks; same month shape; nothing tuned. Now on the Method page |
| 4 battery-months over 110% capture | All small or part-month; two unranked; the table tags them "check", the chart holds them at the edge. Left as is |
| `docs/data-refresh.md` for V8 | Correct. `refresh_live --fleet-only --dry-run` prints "up to date" today; October 2026 completes Dec 31, so the Jan 3 run builds it |
| Home first load | No fleet, solver, map or report files. Main chunk 1,087.97 kB before, 1,091.56 kB after (Method text) |
| "Revenue" without "estimated" on Fleet screens | Two asset-page captions fixed; the rest already say estimate |
| `/v7/` | Unchanged (no app code outside `v8` touched; live `/v7/` checked) |

## Fixed

1. **Fleet table energy and AS columns were not scaled to the whole month** while the total was. In March 2026 (25 of 31 days)
   energy plus AS came to 81% of the total beside it. `energyPerKw` / `ancillaryPerKw` now scale by daysInMonth / days (also the CSV
   and the bubble tooltip). Test added.
2. **Battery length came from MWh / MW instead of the file's `duration`.** Telemetry gives odd MWh (Mesquite: 9.9 MW, 297 MWh, shown
   as "30 h"; the build solved it at 8 h). Table, filter, CSV and the asset page's replay link now use `duration`.
3. **Asset page "rank 13 of 280"** counted every row; now the ranked count (265).
4. **Asset page coverage box** repeated one sentence per part month (five times for Connolly); now one sentence listing them.
5. **Header scrolled sideways at 360 px** (by 5 to 21 px) since the Help button joined it. Tighter gaps under 430 px.
6. **Bubble chart x axis** ran to $45 for one outlier while the median node offers about $3.50; now stops at the 99th percentile
   ($15) and holds the few beyond on the edge (tooltip has the real value), as the y axis already did.
7. **Method page** had nothing on Fleet: new "Fleet scorecard" part (sources, formulas, counted days, size and length, opportunity,
   capture, rank, matching, the hand check and the Modo comparison). Removed the stale "Market Trends (battery fleet capacity)".

## Gates

`npm test` (all), `npm run build`, `pytest` (all) pass. Walked every tab at 1440 and 360 px, dark and light, with the real
`data-live` files (Playwright): no sideways scroll, no console errors apart from the local-only live ticker.

## Known gaps (for the release notes)

- 157 of 280 batteries (45% of MW) have no confident EIA match: ERCOT name, no owner, no county, not on node reports or the map.
- Ten SCED operating days missing from ERCOT's archive; those months are scaled from the days posted.
- Capture uses a telemetry lower bound for length on 162 batteries, which can lift their capture a little.
- The stored "Monthly data refresh" task prompt still lists the V7 steps; it follows this file's doc, which has the Fleet step.
