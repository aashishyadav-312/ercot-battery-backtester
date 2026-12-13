STATUS: done

V13 Step 3 (Dec 13, 2026): removals. Branch `v13-3-remove` off `v13` (f7c55a0).

What changed
- `Remove before and after RTC+B chart and the Trends view`: Market > Trends is gone. `RtcbCard`, `rtcbPair`, `rtcbOption`, `rtcbCsv`, `trendPlaces`, `loadRtcb` and their tests were deleted. The research helpers that read `rtcb.json` (`data/research.ts`, Learn findings) are untouched.
- The one chart that stays, "Revenue by year at the five hubs", moved with `git mv` to `web/src/v13/track/`: `PastYears.tsx` (exports `PastYears`, props `index`, `durationH`, `degCost`, `strategy`), `years.ts` (was `trends.ts`), `yearCharts.ts` (was `trendCharts.ts`) and their tests.
- New route key `track`, `#/market/track`, label "Track record" in `shell/route.ts` and `App.tsx` (`TrackPage` lazy, in `SHOWS_DATA`). Placeholder page `web/src/v13/track/TrackPage.tsx`: header, ScenarioBar, `<PastYears />`.
- Redirects, query kept: `#/market/trends`, `#/markets/trends`, `#/learn/findings`, `#/learn/research`, `#/research` and `#/research/<unknown>` all open `#/market/track`.
- Copy: Learn Market line for Track record; Method paragraph about the RTC+B stack no longer points to Trends (it says where the RTC+B date is marked); Footer note says "Revenue by year uses hub runs"; search aliases (trends, findings, research, accuracy, hit rate) point to Track record.
- The RTC+B marker stays on the report, Fleet and Method (not touched).

Handoff to Step 2 (owns `web/src/v13/`)
- Replace the body of `TrackPage.tsx` (keep the default export and the route). Put `<PastYears ...>` under the section "How past years compare". Update the page intro (it is a placeholder sentence), the Learn line if needed, and the RTC+B marker on the new charts.
- `numbers.test.ts` lists `v13/track/TrackPage.tsx` and `v13/track/PastYears.tsx`; add the new screen files there.
- The card title is still "Revenue by year at the five hubs".

Decisions
- Trends had no view of its own left worth keeping, so the page key `trends` is retired outright (no alias page); old addresses redirect through `RETIRED_VIEWS`.
- `Rtcb` types and `rtcb.json` stay because the findings code still reads them.

Removed tests: `trends.test.ts` "offers the five hubs..." (trendPlaces) and "RTC+B pair" (rtcbPair); `TrendsPage.test.tsx` "before and after RTC+B reads the matched-day run" and "a node scenario adds its own place" (replaced by a check that the RTC+B chart is gone).

Gates (Dec 13): `tsc` clean; `npm test` 1,539 pass, 1 skipped (baseline 1,542); `npm run build` main chunk 1,235.72 kB (baseline 1,235.64 kB); `check-no-fixture` passes.
