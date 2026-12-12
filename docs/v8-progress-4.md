STATUS: done

V8 Step 4 (asset page and actual vs optimal day), Dec 12, 2026. Branch `v8-4-asset`, merged into `v8`. No change on `main`.

## What exists now

| What | Where |
|---|---|
| Asset page `#/fleet/asset?id=<ID>` (head, four tiles, monthly bars with node opportunity, capture, rank, calendar, caveat) | `web/src/v8/fleet/AssetPage.tsx`, `AssetCalendar.tsx`, `assetCharts.ts`, `Asset.module.css` |
| File readers and hooks (tolerant parsers, safe ids) | `web/src/v8/fleet/assetData.ts` |
| Pure rules (monthly rows, headline, calendar, replay address, alignment of actual output) | `web/src/v8/fleet/assetModel.ts` |
| Day replay `asset=<ID>` overlay | `web/src/v6/day/` : `useAssetReplay.ts`, `AssetBar.tsx`, `dayChart.ts` (optional `actual` line), `DayPage.tsx`, `YearStrip.tsx` (optional title) |
| Tests (49 new) | `web/src/v8/fleet/assetModel.test.ts`, `AssetPage.test.tsx`, `web/src/v6/day/AssetDay.test.tsx` |

## File shapes this code reads (Step 2 must write these; sent to the Step 2 thread)

- `fleet/index.json`: `{ months: ["2025-12", ...], latest, generated, source, asOf }`. The output window is the last 3 `months`.
- `fleet/assets/<ID>.json`: `{ id, name, owner, county, node, mw, mwh, matched, online ("YYYY-MM"), months: [ { month, energy, as, total, perKw, opportunity, capture, rank, rankPrev, daysCovered, daysInMonth } ], daily: { "YYYY-MM-DD": { energy, as, mwhOut, mwhIn } } }`. `months` may also be an object keyed by month. Dollar fields are $ for the month or day; `perKw` and `opportunity` are $/kW-month; `capture` is a fraction (0.62 = 62%). Unposted days are left out of `daily` (never zero).
- `fleet/output/<YYYY-MM>/<ID>.json`: `{ id, month, t0 (UTC of the first 15-minute interval, local midnight of the 1st), stepMin: 15, netMw: [...], socMwh: [...] }`, index i is t0 + i x stepMin, discharge positive, null for no data.
- `fleet/<YYYY-MM>.json`: only `assets.length` is read (for "rank 12 of 190").
- Any field that is not a finite number reads as null, so a missing value shows as a dash or a gap, never as zero.

## Decisions

- The replay's optimal day is solved for the asset's node, MW and duration (MWh over MW rounded to 0.25 h; 2 h and a note when MWh is unknown), RTE 85, wear $0: the same setup as the opportunity. `assetDayHash` builds the address; `asset=<ID>` is kept when stepping days.
- With `asset` the page skips the year run (no solver cost beyond the one day), replaces the scenario bar with an asset bar (changing node or size would no longer be that battery), and builds the day strip, "best days" chips, date limits and Previous/Next from the days that have an estimate in the last 3 months.
- Actual (estimate) in the comparison table is the battery file's daily energy estimate. Ancillary services are shown as a separate sentence, because the optimal schedule is energy only. The dashed lines are telemetry, drawn on the replay's own 15-minute intervals by time; the chart axes grow to fit telemetry above the rated size.
- A day with no actual line says why (outside the 3 months, no output file, or not posted by ERCOT) and still draws the optimal day. A battery with no node gets a page but no replay links. If the battery file is missing the Day replay falls back to the plain replay with a note.
- Every screen carries the "estimate" wording and the "Not included" list; "Report a wrong match" is a mailto to the site email.

## Gaps and notes

- The 22 battery nodes with no price file (Step 1 note) have no optimal day, so their replay says there are no prices for the day; the page itself works. Step 2 is expected to price them.
- Partial months: bars are scaled by daysInMonth/daysCovered so they add up to the file perKw (Step 2 said perKw and opportunity are full-month, energy/as dollars cover the days with data). Rank, rankPrev and capture may be null (read as dashes).
- Online date comes from `online` in the asset file; the page shows nothing if it is absent.
- Checked on screen with a synthetic battery (HB_HOUSTON prices, made-up output): page and replay render, dashed lines line up. Not checked against real Step 2 files, because they did not exist yet.
- Checks: `tsc` clean, full `npm test` 1,328 pass before the last chart tweak; the affected folders (v6/day, v8, copy, shell) pass after it.
