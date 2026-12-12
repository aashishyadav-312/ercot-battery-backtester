STATUS: done

# V8 Step 2: scorecard build (Dec 12, 2026)

Branch `v8-2-scorecard`, merged into `v8`. Nothing on `main`. Plan: `docs/PLAN_V8.md`. Step 1 notes: `docs/v8-progress-1.md`.

## What exists

| What | Where |
|---|---|
| Revenue estimate, intervals, duration rule, opportunity, capture, rank (pure) | `model/fleet.py` |
| Build, ranks, files, resume | `scripts/build_fleet.py` (`python -m scripts.build_fleet [--month YYYY-MM] [--out .data-live] [--generated D] [--jobs 4] [--no-meta]`) |
| 13 tests, no network (hand-checked 2-hour example, DST month grid, determinism, unmapped batteries) | `tests/test_fleet.py` |
| The data (Dec 2025 to Sep 2026, 287 batteries, 31 MB) | `data-live` at `fleet/` (served at `/data/fleet/`), `meta.json` `through.fleet` = 2026-09-30 |

Timing: 10 months from the caches, about 25 min cold (opportunity LPs 1 to 2 min a month, settlement 20 s a month);
one month about 1 to 3 min. Opportunity per node, duration and month is cached in `data/raw/fleet_opp_<M>.parquet`.

## Files (shapes Steps 3, 4 and 6 read)

- `fleet/index.json`: `format, months (oldest first), latest, generated, source, asOf, series[{month, assets, ranked, mw, days, medianPerKw, medianCapture, weightedPerKw}], missingDays{month: [dates]}, assumptions[]`.
- `fleet/<M>.json`: `month, generated, source, asOf, daysInMonth, fleetDays, missingDays, ranked, assets[]` sorted by rank. Asset: `id` (settlement point), `name` (EIA unit name if matched, else ERCOT node), `owner, county, lat, lon, zone, node, mw, mwh, duration, durSource (eia|telemetry|assumed), matched, online, energy, as, total` ($ over counted days), `perKw, opportunity` ($/kW-month scaled to the whole month), `capture` (fraction), `days, daysInMonth, rtMissing, rank, rankPrev`.
- `fleet/assets/<ID>.json`: asset header + `months[]` (same money fields, `daysCovered`) + `daily{date: {energy, as, mwhOut, mwhIn}}`; days not counted are absent, never zero.
- `fleet/output/<M>/<ID>.json`: `id, month, t0 (local midnight of the 1st, UTC), stepMin 15, netMw[], socMwh[]`, null where there is no data; newest 3 months only (Jul to Sep 2026 now).

## Method (every rule in `model/fleet.py`)

- **Intervals.** SCED runs (about every 5 min) are held until the next run (at most 10 min) and averaged to the 15-minute settlement interval. An interval with no run is absent. Check: fleet MWh discharged over MWh charged = 0.84, the physical round trip, so the integration is right.
- **Energy.** Day-ahead: award MW x DA price x 1 h per hour. Real-time: (average net MW minus that hour's DA award) x RT price x 0.25 h per interval. Prices: DA from the DAM disclosure at the resource's settlement point; RT from the all-point real-time cache (`RT15_ALLSP`).
- **Ancillary services (decision, assumption).** Day-ahead: award x DA MCPC. Real-time: (SCED award minus DA award, same product) x RT MCPC x 0.25 h per interval; a shortfall is a charge. The SCED AS columns are the interval's total obligation (they already include the day-ahead part, and they are below the DA award in 80% of awarded hours, so batteries do buy out DA awards in real time). Multiplying them by the RT price and also paying the DA award would count it twice, so the plan's wording was not used. This follows the public description of RTC+B (NPRR1010); I could not open the protocol text (ercot.com documents did not load here), so it is `RT_AS_ASSUMPTION` in the code and in `index.json` `assumptions`. RT AS is small next to DA AS for most batteries (Jan 2026, 125 MW battery: DA AS +$2,590 and RT imbalance -$848 on one day).
- **Counted days.** A day counts for a battery when SCED has at least 250 of 288 runs, the DAM file has at least 23 hours, the battery could operate (HSL above 0 or net output above 0.5 MW), and its node's real-time prices solve (at most 4 missing intervals). Everything (money and opportunity) is summed over the same counted days, so capture compares like with like. `perKw` and `opportunity` are then scaled by `daysInMonth / days`. The 10 days ERCOT never posted are never filled: March has fleetDays 25 of 31, Dec 2025 starts Dec 6 (26), April, June, July have 1 to 2 missing days.
- **Size.** `mw` = sum over the plant's resources of the larger of the map's HSL and the telemetered maximum discharge (the EIA nameplate is not in the map; this is what settles). Duration = EIA MWh over MW when the unit fits telemetry (peak SOC over EIA MWh up to 1.5), else telemetered peak SOC over MW (a lower bound), else 2 h, rounded to 0.25 h, 0.5 to 8 h. Sept 2026: 111 eia, 162 telemetry, 7 assumed. `mwh` follows the same rule. Plants: one asset per settlement point (295 in the map; two EIA units at Blue Summit share one plant).
- **Opportunity.** Perfect-foresight energy revenue at the node, real-time 15-minute prices, same duration, RTE 0.85, wear $0, each day starting and ending empty, with `optimize_day` (the v7 runner's solver), $ per kW. Capture = (DA + RT energy) / opportunity dollars (counted days, battery MW). AS is never inside capture.
- **Rank.** By `perKw` among batteries with days >= max(7, half the fleet's best-covered days); the rest are shown with `rank: null`. `rankPrev` is last month's rank or null. Ties break by id.
- **Prices for the 22 nodes** with no `prices/nodes/2026` file: `build_fleet` does not read `prices/nodes` at all. It reads the all-point real-time cache for every node (one source for all 295), so those batteries are priced like the rest. Sahara (SAH_RN, 403 MW): Sept $2.46/kW-month, capture 0.67, rank 72. 16 of the 22 report in Sept (6 have no operating days yet).
- **Batteries not in the resource map** (new after Sep 2026, or mapped with size 0): placed as unmatched assets with the node from the DAM file and sized from that month's telemetry (`with_unmapped`, tested). Six resources are sized this way today.
- Not included, said on every Fleet screen: tolls, hedges and bilateral deals, uplift and fees, AS deployment energy adjustments.

## Check by hand (CNLY_ESS_ESR1, Connolly 125 MW, 2026-01-02)

A separate loop (no `model.fleet` code) over the raw parquet files gives energy $4,173.48 (DA $0.00, RT $4,173.48) and AS $1,741.83 (DA $2,589.66, RT -$847.83). The file `fleet/assets/CNLY_ESS_RN.json` has energy 4173.48, as 1741.83. They match to the cent. The 2-hour arithmetic is in `tests/test_fleet.py::test_two_hour_example_by_hand`.

## Sanity against Modo Energy's public ERCOT BESS monthly average ($/kW-month; their pages are paywalled, so only the text a search shows; Feb and Mar are partly forecasts or nowcasts; not tuned)

| Month | Median battery | MW-weighted | Modo |
|---|---|---|---|
| 2025-12 | 0.87 | 1.24 | n/a |
| 2026-01 | 3.02 | 3.42 | 3.94 |
| 2026-02 | 0.86 | 1.01 | 1.08 |
| 2026-03 | 1.28 | 1.69 | 1.88 (1.52 forecast) |
| 2026-04 | 2.42 | 2.69 | 3.12 |
| 2026-05 | 1.17 | 1.30 | 1.67 |
| 2026-06 | 0.74 | 0.86 | 1.11 |
| 2026-07 | 1.01 | 1.30 | 1.42 |
| 2026-08 | 1.82 | 2.29 | n/a |
| 2026-09 | 1.64 | 2.01 | n/a |

The MW-weighted fleet runs 77% to 93% of Modo's figure, and the shape month to month matches (Jan and Apr high, Jun low).
Expected gaps: Modo includes AS deployment and other settlement items that are not in public disclosure data, and our fleet includes batteries still ramping up. I did not adjust anything to close the gap. Say "estimate" with this table's caveat if a screen shows a fleet average.
Capture: median 0.22 in Dec 2025 rising to 0.37 in Jul; typical batteries capture a third of perfect-foresight real-time energy, which is also an answer: the best ones capture 0.85 to 1.0.

## Flags

- Capture above 110% (4 of 2,584 battery-months), all small or partial: PALACIOS_RN (9.9 MW, Jan 2026, 2.60, one spike day), MDWPK_RN (10 MW, 5 days, Dec 2025), C5_RN (10 MW, 5 days, Sep 2026), LANTANA_RN (12 MW, 19 days, Dec 2025). Not trimmed. The two with 5 days are unranked.
- 4.6% of Sept battery rows have negative total (commissioning, or charging without discharge in the month). Shown as is.
- Capture is only as good as the duration: 162 batteries use telemetered peak SOC, a lower bound, so their opportunity can be a little low and capture a little high.
- AS imbalance assumption above is the largest unverified item. If Step 7 (or the user) finds the protocol says otherwise, `RT_AS_ASSUMPTION` and `settle()` are the one place to change.
- Outliers from Step 1 (Madero Grid, Wizard, Shamrock Wind, Blue Summit II, Vertus, Platinum) use telemetry duration because their EIA MWh does not fit; Crossett keeps EIA (peak SOC 0.52 of EIA, battery never full).

## Decisions

- `id` = settlement point name (unique, URL safe), `name` = EIA unit name (Step 6 matches by it), `matched` is a boolean.
- Monthly refresh is Step 6's (`refresh_live` calls `build_fleet --month`); this step adds no scheduled-task text.
- `generated` in the files is the build date (`--generated`), the only clock; same inputs plus the same date give the same bytes.
- JSON written compact, no NaN (strict parse checked over every file).
