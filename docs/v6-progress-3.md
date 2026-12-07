STATUS: done

What changed
- `web/src/shell/route.ts`: five tabs (Home, Atlas, Studio, Markets, Learn) with the views and slugs of PLAN_V6. All V5 branching removed (the v6 line is unconditional). Every old address redirects with its query kept, including `#/research` to `#/learn/findings`, `#/research/{revenue,charging,reality}` to `#/studio`, `#/home/live` and `#/live` to `#/markets/today`, `#/atlas/sites` to `#/atlas`. `#/site` unchanged.
- Retired page ids (`revenue`, `dispatch`, `realism`, `map`) stay in the `Page` type so their card components, hero copy and `go()` calls still compile. No route opens them; `pathOf` sends them to Studio or Atlas (`LEGACY_HOME`).
- `App.tsx`: new views wired. Day, Prices, Trends are placeholder pages (`v6/day/DayPage.tsx`, `v6/markets/PricesPage.tsx`, `TrendsPage.tsx`), each with the scenario bar. Today is the Live page, Findings is Research, Method is Method.
- Header: tabs, search button, Book a call, theme toggle. Tab and view links are `ScenarioLink`s carrying the full scenario query (`formQuery` plus `ws`, `wd`, `cmp`), re-read from the address on hover, focus and click because Studio rewrites the address without a navigation.
- New: `v6/scenario/` (`scenario.ts`, `ScenarioLink`, `ScenarioBar`, `LocationPicker`, `catalog.ts`, `useScenario.ts`), `v6/search/` (global search), `v6/ui/` (`ChartCard`, `Placeholder`, `chartCsv`, `png`).
- Small edits elsewhere: `data/format.ts` (additive `csvText`), `components/tour/steps.ts` (Markets stop replaces Research), Learn and Research links and Site guide lists, Home hrefs to `#/studio` and `#/markets/today`.

Decisions
- The Selectors row stays for Economics only (it still has no inputs of its own, Step 9). Every other page dropped it.
- `go()` and `buildHash` in `state.tsx` are unchanged (many tests pin their output); only the header and view bar use the full scenario.
- `ChartCard` keeps the Card's own CSV icon and adds a footer with the caveat and Download PNG. Rows are objects; keys become the header.
- The picker and search read `listLocations()` from Step 2 plus `node_index.json` for counties. Without `nodes/index.json` they offer the built-in ten.
- On phones the Preview pill is hidden below 430 px so search, Book a call and the theme toggle fit at 360 px (checked, no horizontal scroll).
- Search: Enter runs a result's first action; the other actions are links in the row.

Tests: `shell/route.test.ts` rewritten (one line per old address, with and without query), `components/shell/shell.test.tsx` (header, view bar, tour; `shell.v5.test.tsx` removed with the parked four-tab layout), new `v6/scenario/*.test`, `v6/search/*.test`, `v6/ui/ChartCard.test.tsx`; `terms`, `Tour`, `Learn`, `Research` tests updated. Full web suite: 80 files, 924 passed.

Unverified: the picker and search against the real node list (no `nodes/index.json` in this build); PNG download in a browser; dark theme of the new parts beyond tokens.
Next: Step 4 (Studio) replaces `LocationPicker`'s 10-item list use; Steps 5 and 6 replace the three placeholder files. Nobody else edits `route.ts` or `App.tsx`.
