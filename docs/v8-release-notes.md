# Chargeline v8 release notes

v8 adds the Fleet scorecard: every operating ERCOT battery, every month since RTC+B, with what it is estimated to have
earned, what its own node offered a battery of the same length, and the share of that it captured. Every dollar figure is
an estimate from ERCOT's public 60-day disclosure, not a settlement statement.

See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v8/#/fleet (the bare link still opens `/v6/`; `/v7/`
is unchanged). Branch `v8`; data on branch `data-live` at `fleet/`, served at `/data/fleet/`.

## New

- **Fleet** (`#/fleet`, `#/fleet?m=YYYY-MM`): Dec 2025 to Sep 2026, 233 to 280 batteries a month (21.8 GW in Sep 2026).
  Four tiles (median estimated $/kW-month, median energy capture, MW reporting, where the top quarter starts), a bubble
  chart of capture against node opportunity sized by MW that plays month by month, a ranked, filterable table with energy,
  AS and total $/kW-month, node opportunity, capture and rank change (CSV download), Fleet by month, and a caveat box.
- **Battery pages** (`#/fleet/asset?id=<settlement point>`): monthly estimated revenue split into energy and ancillary
  services against the node's opportunity, capture and rank by month, and a calendar of every day.
- **Actual against optimal day replay**: from a battery page, Battery > Day draws the battery's real output and state of
  charge (from the disclosure) over the perfect-foresight schedule for the same node, size and length (latest three months).
- **Node reports and the Nodes map** show the latest month's estimate and capture for operating batteries that have a
  Fleet page, and link to it.
- **Monthly refresh** builds each newly complete month (`python -m scripts.refresh_live --fleet-only`, see
  `docs/data-refresh.md`). October 2026 completes on Dec 31, 2026.
- **Method** has a Fleet scorecard part: sources, formulas, counted days, size and length, opportunity, capture, rank and
  the checks below.

## Moved or removed

- Learn is no longer a tab: Guide, Method and Glossary are in a Help menu in the header (same addresses).
- Removed: Market > Trends "Revenue and the battery fleet" chart (Fleet replaces it) and Battery's "Try one" chips.

## Checks

- One battery-month recomputed from the raw files with separate code (Connolly BESS, Sep 2026) agrees within 0.2%.
- The real-time ancillary rule, (real-time award minus day-ahead award) x real-time clearing price, is the resource part
  of ERCOT's real-time AS imbalance settlement after RTC+B; QSE-level self-arranged AS and trades are not public.
- The MW-weighted fleet figure runs 77% to 93% of Modo Energy's public monthly ERCOT battery average, with the same month
  to month shape. Nothing was tuned to close the gap.

## Final review (Step 7) fixes

- Fleet table: energy and AS $/kW-month now scale to the whole month like the total (March 2026 has 25 of 31 days).
- Battery length uses the length the build solved for (a 9.9 MW battery showed "30 h" from odd telemetry MWh).
- Battery page: "rank N of M" counts ranked batteries only; the part-month notice is one sentence.
- Header no longer scrolls sideways on a 360 px phone; the bubble chart's x axis is no longer stretched by one outlier.

## Known gaps

- Battery names (follow-up, docs/v8-progress-8.md): 261 of 280 batteries (94% of MW) are named from EIA-860M or ERCOT's own
  records (substation unit list, CDR, queue reports); 207 (79% of MW) link to an EIA unit and so appear on node reports and the
  map. 19 batteries (6.5% of MW) still show the ERCOT code. "Report a wrong match" is on every Fleet screen.
- Ten SCED operating days are missing from ERCOT's public archive (six in March 2026); those months are scaled up from
  the days posted, and the page says so.
- 162 batteries use the metered peak state of charge for length (a lower bound), which can lift their capture a little.
  Four battery-months show capture above 110% (small or part-month batteries); they are tagged "check".
- Not included: tolls, hedges and bilateral deals, uplift and fees, energy delivered when ancillary services were
  deployed, and other settlement adjustments.
- `/v8/` shows the Preview pill and `noindex`, like `/v7/`.
