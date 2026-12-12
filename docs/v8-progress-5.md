STATUS: done

V8 Step 5 (shell and removals), Dec 12, 2026. Branch `v8-5-shell`, merged into `v8`.

What changed
- Tabs are Home, Nodes, Fleet, Battery, Market. The old Learn tab is the **Help menu** in the header (`components/shell/HelpMenu.tsx`):
  Guide, Method, Glossary at their unchanged `#/learn...` addresses. In code the tab id is still `learn`; `TabDef.help` marks it, `navTabs()` is
  the tab row, `tabsFor()` still lists all six (search, ViewBar, titles use it). Help is highlighted when a Help page is open.
- `#/fleet` and `#/fleet/asset?id=...` route to placeholders: `web/src/v8/fleet/FleetPage.tsx` (Step 3 replaces it) and `AssetPage.tsx`
  (Step 4 replaces it; it already reads `id` from the address). `View.hidden` keeps the asset view out of the sub-nav and out of search; Fleet
  therefore shows no view bar. Step 3 should add `fleet` to `SHOWS_DATA` in `App.tsx` when it wants the Data Through chip.
- Tour: still three steps, now Search, Range, Fleet (`tab-fleet`; the Range step still falls back to `tab-nodes`).
- Search: "fleet", "scorecard", "batteries", "operators" find the Fleet page; "learn" still finds Help > Guide. Guide gets a fifth start path for Fleet.
- Removed (one commit each): the Trends "Revenue and the battery fleet" card with its chart, CSV, revenue-to-fleet join and sentence helpers;
  the Battery "Try one" chips with the example builder, the all-node file load that only fed them, and their tests.
- Not removed because already gone: the Nodes map "Top-10-day share" metric (V7 Step 7 dropped it; the menu has five metrics). The measure
  still lives in Battery (Ten best days, summary tile) and in the glossary.

Gotchas for later steps
- Tests that list tabs: `shell/route.test.ts`, `components/shell/shell.test.tsx`, `copy/terms.test.ts`, `v6/search/*.test`, Tour tests.
- A new hidden view needs `hidden: true` in `TABS`; `PAGES` still lists it, so it needs a round-trip address.
