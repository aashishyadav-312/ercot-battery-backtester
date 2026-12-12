STATUS: done (see "Open until Step 2 lands")

# V8 Step 6: links and refresh (Dec 12, 2026)

Branch `v8-6-links`, merged into `v8`. No change on `main`.

## What changed

- **Node report, "Batteries within 50 miles"** (`web/src/v7/report/BatteryTable.tsx`, `ReportPage.tsx`): when the scorecard is on the site,
  operating batteries that have a Fleet page get a "Latest month (Sep 2026)" column with the estimated $/kW-month and energy capture,
  linked to `#/fleet/asset?id=<ID>`. The column appears only if at least one battery in the ring is in the scorecard, so a node with
  none (or a site without `fleet/`) shows the V7 table. A footnote says the figures are estimates, not reported revenue.
- **Nodes map, operating layer** (`web/src/v6/atlas/layers.ts`, `components/atlas/AtlasMap.tsx`, `pages/Atlas.tsx`): an operating square the
  scorecard knows gets "Estimated $x/kW-month, y% capture (Sep 2026). Click to open it in Fleet." in its tooltip, a pointer cursor and a
  click that opens the asset page. Others are unchanged. The fleet files are read only while the Operating switch is on.
- **Join** (`web/src/v8/links/fleetLinks.ts`, `useFleetLinks`): reads `fleet/index.json` (`latest`, else the newest of `months`) and
  `fleet/<latest>.json`, then matches an operating EIA unit to a row by **name (case and spacing ignored) and, when the row has a
  position, within 2 km** (nearest wins if two plants share a name). Unmatched ERCOT-named batteries (no EIA unit, no position) can
  never appear in a node report, so they have no link there. Missing files give nothing and no error.
- **Refresh** (`scripts/refresh_live.py`): `--fleet-only [--max-minutes N]` and `--fleet`. A plain run is still prices only, so the
  stored scheduled-task prompt (written for V7) keeps working. The step lists complete months not in `fleet/index.json`, fetches the
  SCED, DAM and RT MCPC caches that are missing, runs `python -m scripts.build_fleet --month M --out .data-live`, checks the month is
  listed afterwards, sets `meta.json` `through.fleet` (last day of the newest month; never moves back) and `generated`. The time
  limit is checked before each stage that has work, so it stops cleanly and the next run resumes.
- **Docs**: `docs/data-refresh.md` has the Fleet step and the V8 monthly order. **The stored scheduled task prompt could not be
  changed from a thread** (the tool refuses a routine that starts a new thread per run). The prompt says "follow
  docs/data-refresh.md on the newest vN branch", so the doc is the authority and says to run the Fleet step after the assets step.
  The user or the coordinator can paste the V8 text from the doc into the task to make it explicit.

## Tests

`web/src/v8/links/fleetLinks.test.tsx` (8), one new ReportPage test, `tests/test_refresh_live.py` (+7). Web: 1,296 pass (1 skipped), `tsc` clean.

## Open until Step 2 lands

- `build_fleet` flags are assumed to be `--month YYYY-MM --out <data-live dir>`; fleet row fields assumed `id, name, lat, lon, perKw,
  capture` with `capture` a fraction. If Step 2 differs, `_build_month` (refresh_live) and `FleetAssetLite` (fleetLinks) are the two places to change.
- A fresh container has no `data/raw` caches and the committed `results/v8/fleet/resource_map.json` is from Dec 2025 to Sep 2026.
  A battery that appears in a later month is not in the map; Step 2's build should place it as unmatched (node from the DAM file)
  rather than skip it, and the map should be rebuilt when the disclosure caches are all present.
