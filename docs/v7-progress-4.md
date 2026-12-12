STATUS: done

V7 Step 4 (batteries nearby), Dec 12, 2026. File: https://aashishyadav-312.github.io/ercot-battery-backtester/data/assets/batteries.json (live after the next /v7/ deploy).

What changed
- EIA-860M refreshed to the 2026-10 release (264 operating, 139 planned in ERCOT; was 2026-09). `fetch_eia860m.py` unchanged.
- `data/fetch_queue.py` (new): reads ERCOT's public GIS report (PG7-200-ER, no login). File list from `IceDocListJsonWS?reportTypeId=15933`, newest `GIS_Report_<Month><Year>`. Keeps technology "BA" rows of the Large and Small Gen sheets; skips 0 MW "SLF" rows and the rail "OT" rows. Writes `results/v7/assets/queue.json` (789 projects, 155 GW, as of 2026-11-30, no timestamp so it is byte-repeatable). A failure keeps the old file and writes `queue.error.json`; build_assets shows the reason in `sources[].note`.
- `scripts/build_assets.py` (new) writes `assets/batteries.json` and `through.queue` in `meta.json` on `data-live` (pushed, fe40a4c). 264 operating (19,152 MW), 139 planned (22,624 MW), 702 queue (141,296 MW, of which 165 projects / 27,564 MW have a signed interconnection agreement).
- `web/src/v7/assets/`: `nearby.ts` (`nearby`, `nearbyUnits`, `parseBatteries`, `loadBatteries`, `useBatteries`), `config.ts`.

Decisions
- Queue rows carry `inr`, `stage` (ERCOT study phase) and `ia` (agreement signed). Added to the plan's shape, additive. Step 5 should show queue MW with and without `ia`: the raw queue is 141 GW and mostly speculative.
- Queue vs EIA: same county plus matching name words. Phase marks ("2", "II") must agree. Match to operating drops the queue row (3), but only when COD is within 12 months of the unit's online month (later = expansion, stays). Match to planned (84) keeps the EIA unit (real coordinates) and copies `inr`, `stage`, `ia` onto it. Hand fixes: `scripts/assets_overrides.json` (`match`, `keep`, `drop`), empty today.
- Queue positions are county centres (`approx: "county"`), from `results/v4/geo/county_index.json`. No queue project had an unknown county.
- `nearby()` returns per status `{mw, mwh, units, mwhUnits, approxUnits, signed}`. `mwh` is null when no unit reports it (planned and queue almost never do): do not print MWh totals for those.
- `generated` in batteries.json is the newest source date, so the file is deterministic. `meta.json` `generated` is untouched (Step 1 owns it).

Tests: pytest `tests/test_fetch_queue.py` (7), `tests/test_build_assets.py` (8); vitest `v7/assets/nearby.test.ts` (13, one reads the real file when `.data-live` exists). Edited two existing tests that hard-coded "September 2026": `test_fetch_eia860m.py` (release now any YYYY-MM) and `v5/site/SiteReport.test.tsx` (release text comes from the file).

Unverified: the 84 planned and 3 operating name matches were eyeballed, not checked against ERCOT. Units that ERCOT commissioned after the EIA release (GIS "Commissioning Update" sheet) are not in the operating count until EIA catches up. The "Co-located Battery Identification Report" is not used.
Refresh: monthly, run `python -m data.fetch_eia860m`, `python -m data.fetch_queue`, `python -m scripts.build_assets --out-dir .data-live`, commit `assets/` and `meta.json` to data-live (Step 1's refresh job can call these three).
