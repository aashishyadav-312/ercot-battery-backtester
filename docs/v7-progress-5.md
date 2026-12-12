STATUS: done

V7 Step 5 (the node report page), Dec 12, 2026. Address: `#/nodes/report?loc=CODE&rd=2` on https://aashishyadav-312.github.io/ercot-battery-backtester/v7/ (shows "No report for this node yet" until Step 2 publishes `reports/nodes/<CODE>.json`).

What changed
- `web/src/v7/report/` (all new except `ReportPage.tsx`, which replaces the Step 3 placeholder): `config.ts` (durations, tiers, RTC+B, print and map settings, events), `params.ts` (`loc`, `rd`, `rs`), `model.ts` (report file types, defensive parse, year tags, tiers, premium stats), `verdict.ts`, `csv.ts`, `charts.ts` (premium by month, rank by year), `hooks.ts`, `mapGeom.ts`, `NearbyMap.tsx`, `BatteryTable.tsx`, `ReportPage.tsx`, `Report.module.css`, tests and `fixture.ts` (test data only).
- Page, top to bottom: head (code, kind, zone, hub, county, nearest city, Copy link, Download CSV, Print, Run in Battery, Replay its best day, Book a call, a "Switch node" picker); verdict sentence with 1 h, 2 h, 4 h pills and four tiles (P50 plan, P90 downside plan, premium over hub, rank); `<RangeCard code dur />` (Step 6); premium by month with the hatched hub-and-zone-only block and the RTC+B line; rank by year (slope chart with tier guide lines); method and sources; batteries within 50 miles (totals, map with ring, table).
- Also: `shell/numbers.test.ts` now checks every `.tsx` in `v7/report/` (extended, not weakened).

Decisions
- Tiles and verdict use the base range in the report file. The "more batteries nearby" slider belongs to the range card (Step 6, reads `rs` itself); the tiles do not move with it.
- Verdict tier = tier of the latest year; "in each of ..." when every year is at least as good, else "in K of N years (...)". Second sentence sums planned and queue MW and says how much of that has a signed interconnection agreement (`ia`), because the raw queue is mostly speculative.
- A hub or zone (`kind` not "node") shows no premium, no rank and no batteries, and says why. A node with no report shows "No report for X yet" plus the nearest node that has one (from `reports/index.json` and the v4 node index).
- Premium chart: the months before a node's first month (back to 2022-01, config `HISTORY_START`) are a hatched block labelled "Hub and zone prices only". The note under it says ERCOT's API has node prices from mid-December 2023 (from the Step 1 probe, config `NODE_PRICES_FROM_NOTE`). If Step 1 finds older node prices the block shrinks by itself.
- Queue units that share a county centre are spread in a small spiral on the map (`spreadMarks`) so they do not draw on top of each other. Their distance shows with "~".
- CSV is one long table (`section, item, period, duration_h, strategy, value, unit, status, owner, mwh, miles, online, source`) holding the tiles, the range for every length, every premium month, every rank point, the monthly revenue and every battery in the ring.
- Print: the Print button holds the page at sheet width for 350 ms so charts redraw at that width, then calls `window.print()`. The CSS layout for the sheet is written twice (screen copy while waiting, print copy) and a test keeps the two equal. The sheet hides the ticker, header, tabs, footer, every button and the range card's method paragraph, forces light colours, draws charts 180 px high, lists the nearest 5 batteries (the CSV has all) and uses `zoom: 0.62`. Verified with Chromium `page.pdf()` including the real Step 6 range card: 2 pages on A4 and on Letter, light and dark. If a card is added or grows, re-run that check (sheet is tight).
- The pulse on the node marker runs 3 times (shell/motion.test.ts allows only listed infinite animations); reduced motion shows it still.
- Analytics: `report-view`, `report-csv`, `report-print`, `report-call` (the Book a call click also fires the existing `book-call`).

Tests: `npx vitest run src/v7/report` (6 files, 45 tests): address round trip, parse, tiers, verdict for each tier and the "2 of 3 years" case, CSV contents, chart options, map geometry, page render from a fixture (tiles, links, hub, missing node, no batteries file, analytics), print stylesheet rules. Full `npm test`: see the PR. Bundle: ReportPage is its own chunk (35.0 kB, 12.2 kB gzip); main chunk 1,091.00 kB (was 1,092.76).

For Step 8 (final review)
- Re-check the 2-page print after any change to a card (`page.pdf()` on A4 and Letter; the sheet is tight).
- The page was built against a fixture (a node and a hub in `web/public/data/live/reports/`, not committed). Open a real report after Step 2 publishes, check the verdict, tiles and premium chart against the file, and check a node whose premium starts in Dec 2023.
- Same node, year and length must show the same revenue here, on the map and in Battery (the plan's check).
- `reports/index.json` is used only for the "nearest node with a report" suggestion.
