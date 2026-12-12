STATUS: done

# V8 Step 1: disclosure data (Dec 12, 2026)

Branch `v8-1-disclosure`, merged into `v8`. No app code, nothing on `main`. Plan: `docs/PLAN_V8.md`.

## What exists now

| What | Where |
|---|---|
| Fetch and normalize 60-day battery data, cache by month | `data/fetch_disclosure.py` (`python -m data.fetch_disclosure`, resumes; `--max-minutes 9` stops between months) |
| Real-time ancillary prices (15 min, five products), cache by month | `data/fetch_ancillary.py`: `fetch_rt_mcpc_month("2026-03")` (additive; existing functions unchanged) |
| Resource to node and EIA unit map | `scripts/build_resource_map.py` writes `results/v8/fleet/resource_map.json` (committed, 342 rows) |
| Hand overrides, each with a source | `scripts/fleet_overrides.json` (37 resources) |
| Tests (18 new, no network) | `tests/test_fetch_disclosure.py`, `tests/test_build_resource_map.py` |
| The caches themselves (380 MB, `data/raw/` is gitignored) | `/mnt/project-files/v8/disclosure/` with a README; copy into `data/raw/` and skip the 40-minute download |

Months cached: **Dec 2025 to Sep 2026** (10). Oct 2026 is complete on Dec 31, 2026 (operating day + 60). Re-run
`python -m data.fetch_disclosure` then; `complete_months()` knows. Re-fetch takes about 18 min (SCED) plus 4 min (DAM) plus 12 min (RT MCPC).

## Facts Step 2 needs

**Sources (all through the ERCOT public API archive, same download path as `fetch_all_nodes`).** NP3-965-ER file
`60d_ESR_Data_in_SCED`, NP3-966-ER file `60d_DAM_ESR_Data`, NP6-331-CD (RT MCPC by 15-minute settlement interval). ERCOT posts
operating day D on D + 60. SCED battery rows start Dec 5, 2025; DAM battery rows start Dec 6, 2025 (so Dec 2025 is a partial month: SCED 27 days, DAM 26).

**SCED cache** `disclosure_sced_YYYY-MM.parquet`: `resource, qse, t_utc, net_mw, base_point_mw, soc_mwh, hsl_mw, lsl_mw,
as_regup_mw, as_regdn_mw, as_rrs_mw, as_ecrs_mw, as_nspin_mw`. About 2.4 to 3.0 million rows a month, 313 to 344 resources.
- **Intervals are SCED runs, about every 5 minutes (288 a day), not 15 minutes.** Sum MW x (5/60) h, or average to the 15-minute settlement interval first. Gaps between rows are not uniform (median 300 s, mean 319 s): weight by the time to the next row if exactness matters.
- `net_mw` is telemetered net output, discharge positive. `soc_mwh` is telemetered state of charge and is present in every month (the plan feared it was late-2026 only). `as_rrs_mw` is primary plus fast plus ultra-fast frequency response (one RRS price).
- AS award columns are blank-to-zero (no award is 0, never NaN). Rows are ESR only. Local-time stamps were converted with the repeated-hour flag, so the Nov 1 fall-back hour is handled (test), though Nov 2026 is not published yet.

**DAM cache** `disclosure_dam_YYYY-MM.parquet`: `resource, qse, hour_utc, settlement_point, energy_award_mw, da_price,
hsl_mw, lsl_mw, as_<p>_mw, as_<p>_price` for p in regup, regdn, rrs, ecrs, nspin. One row per resource-hour. `da_price` is the day-ahead
price at the resource's settlement point (so day-ahead energy revenue needs no price file); `as_<p>_price` is the day-ahead MCPC and is NaN
when the resource had no award (never zero-filled). Hour numbering: wall clock, HE3 absent on the spring-forward day, HE 1 to 25 from midnight on the fall-back day (verified on Nov 2, 2025 data; tested).

**RT MCPC cache** `ANCILLARY_RT15_YYYY-MM.parquet`: `interval_start_utc` plus `REGUP, REGDN, RRS, ECRS, NSPIN` ($/MW-h), 15-minute. Dec 2025 starts Dec 5.
Missing intervals: 1 in Jan (28 Jan 21:30 UTC), 4 at the end of Mar, 1 in May (16 May 23:15 UTC; the archive refuses that file with HTTP 400, the fetch now skips such files and says so). Never zero-filled.

## Gaps and risks (read before building the revenue estimate)

1. **Ten SCED operating days are not in ERCOT's public archive** (the postings are missing; DAM has none missing; mis.ercot.com is not reachable from this environment): 2026-03-03, 03-04, 03-05, 03-07, 03-14, 03-29, 2026-04-21, 2026-06-04, 2026-07-09, 2026-07-11. `data.fetch_disclosure.gap_days("sced", month)` lists them. For those days real-time energy cannot be computed. Step 2 should report a month's coverage (days with data) and either scale or flag; do not treat missing days as zero revenue silently. March has 6 of 31 days missing.
2. **22 battery nodes have no file in `prices/nodes/2026`** (1,775 MW; `export_node_prices.py` drops nodes with under 99% RT coverage for the year, which removes batteries that came online in 2026): APCH_BES_RN, APPLE_ESR_RN, BCNV2_ES_RN, BIRD_ESR1, BKBN_RN, BRAN_ESS_RN, C5_RN, CARA_ESS_RN, CLT_RN, DRAK_ESS_RN, DUF_RN, GUNR_RN, HNY_COMB_RN, KEG_RN, LEAKEY_RN, LK_RN, LYNX_ESS_RN, MEDINA1_RN, RVN_RN, SADLBACK_RN2, SAH_RN (Sahara, 408 MW, the biggest), UTOPIA_RN. Checked: the RT archive does carry them (1,123 points per interval). Step 2 must price them for the months they existed (real-time energy and opportunity), for example a fleet-only price build with a lower coverage rule, and say so.
3. **Do not multiply SCED `as_*_mw` by the RT price and add the DAM award at the DAM price** (the plan's wording). The SCED AS columns are the interval's total obligation, which already includes the day-ahead-awarded part, so that double counts. My reading of RTC+B settlement: real-time AS pays (RT obligation minus DA award) x RT MCPC. Not verified against the protocols; Step 2 should confirm or keep AS as a simple estimate and label it.
4. Resource names can change nodes: APPLE_ESR1 and GZ_ESR2 moved once (the map uses the most common node).
5. The disclosure has no owner or county. Both come from EIA-860M via the map, so unmatched resources have neither (show the ERCOT resource name).

## Resource map

342 batteries in the DAM file (347 in SCED; the five extras, DA_ESR2, EB_ESR1, KLEIMA_ESR1, PAVLOV_ESR2 and PG_ESR1, have no day-ahead rows and are not in the map) and 22,011 MW of HSL. **146 resources (11,917 MW, 54%) are matched to an EIA-860M operating unit**: 109 by
the name rule, 37 by hand overrides. Rule (`scripts/build_resource_map.py` header): the plant's resource prefix starts a word of the unit name or is that word with vowels dropped, capacity within 2x, one unit per plant, ties left unmatched. The 196 unmatched resources (10,094 MW, 171 plants) keep their ERCOT name; many have no EIA unit that
resembles them or are not in `assets/batteries.json` operating list.

Cross-check with telemetry (`socToEiaMwh` = peak telemetered SOC of the plant over the EIA MWh): median 1.08, 10th to 90th percentile 0.93 to 1.41 over 126 matched plants, so the matches and the EIA energy sizes agree. Outliers to look at in Step 2 or 7: Madero Grid (5.2), Wizard (3.3), Shamrock Wind (3.2), Blue Summit II (3.0), Vertus (2.5), Platinum (2.4), Crossett (0.52).
`socMaxMwh` and `maxDischargeMw` are on every resource, so **duration can come from telemetry for unmatched plants** (peak SOC / peak discharge, rounded to 0.25 h, is a lower bound).

20 largest unmatched plants (node, resources, MW, county if known, peak SOC MWh): TDWLPR_1_RN 4, 400, 471 (likely Tidwell Prairie Storage 1, but EIA says 200 MW) · RN_QTUM_SLR 2, 320, Haskell, 663 · RN_SOLC_SLR 2, 320, Haskell, 894 · JAR_RN 2, 303, 552 · CLO_RN 3, 300, 408 · HEN_RN 2, 300, 1,107 · PHO_ALL 2, 300, 508 · BCK_RN 2, 250, Fort Bend, 640 · DRAK_ESS_RN 2, 250, 0 (peak SOC 0: no telemetry) · HLY_RN 2, 204, 341 · CAST_ESS_RN 1, 200, 461 · CLT_RN 2, 200, 0 · CORAZON_RN 1, 200, Webb, 261 · PINEFRST_RN 1, 200, 417 · RN_RHN_ESR 1, 200, 481 · SLK_BESS_RN 1, 200, 501 · WAL_RN 1, 200, Austin, 409 · TURQ_BESS1 1, 190, 414 · ARY_BESS_RN 1, 180, 179 · ANDMDSLR_ALL 2, 160, Scurry, 328.
I did not guess these: no public file I could reach links an ERCOT resource name to a plant, and matching by name alone for them would be a coin flip.

## Decisions

- Cached `float32` for SCED MW and SOC (0.001 MW precision is plenty, files 31 to 44 MB a month); DAM kept `float64` so price x MW keeps cents.
- Archive gaps do not block a month (a month with more than half its days missing still raises). The gap list is derived from the cache, not stored twice.
- RT AS prices come from the archive (NP6-331-CD), not the annual workbook `fetch_as(year, "RT")`, which needs www.ercot.com (hangs here).
- The resource map is committed (`results/v8/fleet/`, 342 rows, deterministic, no clock) so Step 2 does not need the DAM cache just to read it. It needs `.data-live/assets/batteries.json` to rebuild.
- Added `socToEiaMwh`, `maxDischargeMw`, `socMaxMwh` to the map beyond the plan, to let Step 2 pick durations and spot bad matches.

## Checks

`pytest tests/test_fetch_disclosure.py tests/test_build_resource_map.py`: 18 pass. DAM revenue sanity (not a result): July 2026 day-ahead energy only, median across 320 resources $0.16 per kW-month, 75th percentile $0.68; most batteries earn in real time and ancillary services, so this is expected to be small.
