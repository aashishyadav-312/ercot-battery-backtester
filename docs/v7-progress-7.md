STATUS: done

V7 Step 7 (Nodes map, screener, search, Home), Dec 12, 2026. See it at https://aashishyadav-312.github.io/ercot-battery-backtester/v7/#/nodes

What changed
- Nodes map metrics: Revenue, Premium over hub, P50 range, Years in top 25%, Capture. Durations 1/2/4. Node card opens with "Open report"; month play, battery layers kept; new "ERCOT queue" layer from assets/batteries.json (dashed).
- Screener columns: $/kW-yr, Premium (12 mo), P50, P90, Rank, Years in top 25%, MW operating nearby, MW planned and queued (50 miles). Row click opens the report; CSV has every column.
- Premium, years in top 25% and the plan range are computed in the browser from the run files (`v7/nodes/summary.ts`); ranges use Step 6's `monthBlockRange` (same 10,000 draws and seed as a report) in slices, so the map shows a wait note until they finish.
- Search: a node's first action is "Open report"; a county, city or coordinate opens the nearest node with a report (reports/index.json), with a "Nearest node to <place>, <n> miles" note on top. `#/site?...` does the same (`v7/nodes/SiteRedirect.tsx`, `NearestNote.tsx`).
- Home: hero search ("Type a node, county or city"), three figures for the latest year, "Top nodes now" (first 10 of reports/top.json: P50, percentile, 12-month premium sparkline, link to report), Book a call. `data-tour="home-range"` is on the top-nodes list.

Removed
- Atlas metrics: Day-ahead plan, Versus hub, Top-10-day share, Mean price, Volatility, Negative-price share; "How far nodes stray from their hub".
- Home: Pick a tool cards, Hub ranking. v5 SiteReport page (and its test); "site report" copy now says node report.

Decisions
- Until Step 2 publishes runs/ and reports/, Home lists year-to-date leaders from the all-node file with a note, and the map uses the built-in file list. Both switch to the published files with no code change.
- Same range draws as a report so a node shows one P50 everywhere.

Unverified / for review
- Step 2 files not yet on data-live, so top.json, reports/index.json and runs/index.json paths are tested against fixtures only.
- "Top X%" is ceil(100 - percentile), min 1; confirm Step 5's verdict.ts rounds the same way.
- Possible orphans after removals: data/atlas.ts helpers (ratioBuckets, percentileRows, strayStory), v5/site/nextSteps.ts, v5/nearby.ts.
- Main chunk 1,130 kB (baseline 1,126).
