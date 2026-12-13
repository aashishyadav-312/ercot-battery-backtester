STATUS: done

V12 Step 4 (Dec 13, 2026): Constraints view and the report section "What drives this premium". Branch `v12-4-ui` off `v12`.

What changed
- `web/src/v12/constraints/` (new screens): `ConstraintsView.tsx` (year tiles, month player, map, table, chart, projects, method note), `CongestionMap.tsx`, `ConstraintsTable.tsx`, `ProjectList.tsx`, `Sparkline.tsx`, `WhatDrives.tsx` (the report section), `LocationDrives.tsx` (the same section above the basis charts for the page's location), `model.ts` (tolerant parsers and helpers), `hooks.ts`, `charts.ts`, `config.ts`, `Constraints.module.css`, tests and `fixture.ts` (tests only).
- `ConstraintsPage.tsx`: intro, ScenarioBar, `ConstraintsView`, then the location's constraints and `<BasisPanel />` (kept from Step 5). The scenario's year picks the congestion year; a year with no file falls back to the latest and says so.
- `v7/report/ReportPage.tsx`: one added line, the section after "Premium by month". Hubs and zones get a sentence saying why they have none.
- `pages/Learn.tsx`: Constraints line. `shell/numbers.test.ts`: scans `v12/constraints/` (all screens, including the page).

Behaviour
- Address: scenario `year`, `m=YYYY-MM` (month, like Fleet), `c=<constraint>` (chosen constraint; absent means the year's busiest). Report links open `#/market/constraints?loc=<node>&year=<y>&c=<id>` so the basis charts below show the same node.
- Month play: Play steps a month every 1.1 s; under reduced motion there is no Play button, only the slider (same player as Fleet). The map glow brightens with how much the chosen constraint bound that month (hours over its busiest month) and has a floor so a quiet month still shows the nodes. Orange = node earned above its hub when the constraint bound, blue = below. Nodes are also listed beside the map (strongest 6, linked to their reports), so the map is never the only source.
- Table: the constraints that bound in the month, hours, mean shadow price, a 12-bar sparkline with the month marked; the chosen constraint is pinned at the bottom when it did not bind that month.
- Projects: element matches first, then county, soonest date first. Wording: "Expected Mar 2027", "In service Jan 2026" (Completed sheet or `in_service`), and "<date>, date passed, not confirmed" when the file flags `datePassed` or the date is before the TPIT report's month. "Associated with" everywhere; a test fails on "caused by".
- Part month: the last month says its data stops on the `through` date.
- Missing files (index, a year, nodes, projects) each give a plain "not published yet" note; nothing shows zeros.

File shapes
- Read exactly what Step 3 published (`congestion/index.json`, `constraints_<Y>.json`, `nodes_<Y>.json`, `projects.json`); checked against the real files on data-live. Used extras: constraint `interface` (says "An interface: several lines under one limit"). Node `hours` (15-minute based) is not shown beside the constraint's `hoursYear`, as Step 3 warned.

Decisions
- Reused: `Card`, `ChartCard`, `Kpi`, `DataThrough`, Fleet's `useMonth` and `usePlayer`, `useGeo`, `reportHash`. No new dependency.
- Map marks fade over 300 ms (the motion test allows 300 ms for UI; the longer allowance is only for the Home and Atlas maps).
- Highest-shadow-price tile uses the highest monthly mean; one-off cap-hitting hours (35100__A in Aug 2026 at $4,500) can top it. Step 6 may prefer the median of months or a minimum-hours rule.
- The report print sheet was not changed; the new section prints as a normal card. Step 6 should check the two-page fit.

Gates (Dec 13): `tsc` clean; `npx vitest run src/v12 src/shell src/v7 src/pages src/v4/method` 557 pass; full `npm test` 1,520 pass before the last edits (3 files failed only because `prepare-data` had not run, fixed by running it); `npm run build` main chunk 1,232.42 kB (baseline after Step 5 1,232.19 kB); `check-no-fixture` passes. Browser check on the built app with the real data-live files and 360 px width: no console errors, no horizontal scroll.
