STATUS: done

V8 Step 3 (Fleet overview), Dec 12, 2026. Branch `v8-3-fleet`, merged into `v8`. See it at `/v8/#/fleet`.

What changed (all in `web/src/v8/fleet/`, replacing the Step 5 placeholder)
- `FleetPage.tsx`: month picker (address `#/fleet?m=2026-07`, latest month has no `m`), four tiles (median estimated $/kW-month, median capture,
  MW reporting, where the top quarter starts, each with the change from last month), then bubble chart, ranked table, Fleet by month, caveat box.
- `BubbleCard.tsx` + `charts.ts`: x opportunity, y energy capture, size MW (area), colour load zone, same axes every month, 100% line. Play steps
  one month a second and the bubbles glide (800 ms); stops on the last month; Play from the end restarts. Slider scrubs. Reduced motion: no
  Play button, slider only, no animation. Click a bubble opens `#/fleet/asset?id=ID`.
- `RankedTable.tsx`: sortable, filters (zone, length bucket, owner, search), rank move arrow, energy / AS / total $/kW-month, node offered,
  capture, CSV of the rows on screen. Capture above 110% shows a "check" tag.
- `ByMonthCard.tsx`: MW reporting bars + median line by month; the chosen month is picked out and a bar click chooses it. Replaces the Trends chart.
- `Caveats.tsx`: "What these estimates leave out", on every Fleet screen (also when the data is missing). `FleetThrough.tsx`: "Data through <end of latest month>".
- Tests: `model.test.ts` (22), `FleetPage.test.tsx` (15). `shell/numbers.test.ts` now also scans `v8/fleet/*.tsx` (not `Asset*`, Step 4's).

Decisions
- Built to the plan's file shape and these unit assumptions (sent to the Step 2 thread): `energy`, `as`, `total` are dollars for the month, `perKw` and
  `opportunity` are $/kW-month, `capture` is a share (1 is 100%). Extra optional fields I read if present: `zone` (else the battery goes in "Other") and `days`
  (days with SCED data; below the month's length shows a yellow note). If Step 2 differs, change `types.ts` `parseAsset` only.
- Did not add `fleet` to `SHOWS_DATA`: that chip shows the prices date. Fleet draws its own chip (`FleetThrough`): the 45-day rule starts after the 60-day lag
  (config `DISCLOSURE_LAG_DAYS`, `STALE_AFTER_DAYS`), otherwise every month would look stale.
- Load every month file (10 small files) in the background, newest first; the bubble chart waits for them, tiles and table show as soon as the chosen month arrives.
- The "wrong match" link is a mailto to the owner's address already used by Book a call.

Checks: tsc, full `vitest run` (1337 pass; the "Capture" alone label is retired, so the column says "Energy capture"), build, check-no-fixture pass. Looked at it in a browser with 333 synthetic
batteries over 10 months (desktop dark and light, 360 px, Play to the end), no console errors. Synthetic files were not committed.
Main chunk 1,087.9 kB (Fleet is a lazy chunk). Unverified: real files from Step 2 (shape assumed), the page with real owners and zones.
Step 7: confirm units against `fleet/*.json`; `coverageNote` wording must match whatever Step 2 does with missing SCED days.
