STATUS: done

V13 Step 2 (Dec 13, 2026): Market > Track record view. Branch `v13-2-ui` off `v13` (0f55dca). See it at `/v13/#/market/track`.

What changed (all under `web/src/v13/track/`, plus one list in `shell/numbers.test.ts`)
- `TrackPage.tsx`: new body. Order: intro, Length and Strategy switch, "Range for <month>", the method in three lines, hit-rate tiles, "Every past month", "How past years compare" (the moved `PastYears`).
- `NextMonth.tsx`: one bar per hub from P90 (downside) to P10 (upside), P50 marked; "Published <date>, before the month began, and never changed", link to the file's commit history (`index.json` `published[].url`); method lines come from the published file.
- `HitTiles.tsx`: inside, below P90, above P10, months scored, plus a one-line reading (`model.reading`: too narrow, too wide or about right, and which side the misses fell). Backtest and months published in advance are never mixed: separate rows. Until a published month is scored the page says so and names the first one.
- `PastMonths.tsx` + `charts.ts`: bars for the range, a tick for the P50, a dot for the actual (green inside, triangle in the miss colour outside). Backtest bars are pale and dashed, published months are blue. Months appear one at a time (120 ms each), Replay button, reduced motion draws all at once. RTC+B marker (`RTCB_GO_LIVE`) as a dashed line.
- `model.ts`, `hooks.ts`, `config.ts`: parsing the Step 1 files (`index.json`, newest published month, `backtest.json` `cells`, `scores.json` `scores`), tallies, hooks (`useTrack`, `useReveal`). Target hit rate 80% and the 5-point "about right" band are in `config.ts` with the source.

Decisions
- Dropped `ScenarioBar` from this page: the track record has its own Length and Strategy switch (starting from the scenario's battery), and `PastYears` has its own controls. Fewer control sets.
- Tiles follow the chosen length and strategy across the five hubs; the all-lengths hit rate sits in the reading line so the weak 1 h result is not hidden.
- Honest framing kept: backtest hit rate is shown as is (62% at 2 h perfect foresight in the data, 62.5% overall), every miss below P90, method not tuned. The reading says "too narrow ... too high as well".
- Learn line and Method page left as they were (Step 4 reviews the Method page). `numbers.test.ts` now also checks every new screen file; `TrackPage.tsx` left the style-only list (line heights use the "md" token).

Tests: `model.test.ts`, `charts.test.ts`, `TrackPage.test.tsx` new (17 + 8 tests, plus a numbers check per screen). No tests removed.
Gates: `tsc` clean, `check-no-fixture` passes, `npm run build` main chunk 1,235.70 kB (Step 3 had 1,235.72 kB), TrackPage is its own lazy chunk.
Checked in a browser against the live `/data/track/` files at 1280 and 360 px (dark and light), no console errors.
Unverified: a month published in advance and scored (scores.json is empty until Feb 2027); that branch of the UI is covered by tests with fake rows only.
