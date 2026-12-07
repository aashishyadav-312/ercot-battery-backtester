STATUS: done

What changed
- `web/src/v6/markets/PricesPage.tsx` (replaces the placeholder): KPI row, hour-by-month heatmap with a Real-time / Day-ahead / Real-time minus day-ahead switch, price duration curve (full range or clipped at the 99th percentile, with the shares above $100 and $1,000), daily spread (line and histogram, N = the scenario's battery length), hours below $0 by month, and a basis section (heatmap, monthly bars, correlation) when a second location `b` is set. Links: Studio, and the widest-spread day in Day replay.
- `web/src/v6/markets/stats.ts`: all statistics as pure functions on a `Grid` (local month, hour, day worked out once, date range from the scenario). `config.ts` holds the $100 and $1,000 levels, the 99th percentile, bin count and the load-zone to hub fallback table.
- `TrendsPage.tsx`, `trends.ts`, `trendCharts.ts`: five charts (revenue by year at the five hubs; fleet and revenue; before and after RTC+B; revenue stack by year; top-10-day share), each with its own controls and a one-line caveat. The stack chart reuses `buildStackOption`, `useStackSet`, `yearStacks` from v4; the others reuse `findRow`, `yearsOf`, `joinFleetRevenue`, `describeFleetRevenue`.
- Small edits outside my folder: `v6/ui/ChartCard.tsx` got an optional `controls` slot (additive); `pages/Live.tsx` method link now `#/learn/method`. `route.ts` and `App.tsx` untouched.

Decisions
- `b`: missing means the hub of the node's load zone (node_index.json `hub`, then the table in config.ts); `b=` (empty) means none; a hub has no default.
- The scenario's from/to range limits every Prices statistic. Daily spread uses N hours of 15-minute intervals (same as `spread2h` in the node stats files).
- Trends controls start from the scenario (nearest length and wear cost the results have) and keep the visitor's pick. Places offered: the five hubs plus the scenario's own location.
- Trends use the existing hub results (10 locations), so a node with no result files shows a plain "no results" line, never zeros.

Tests: `stats.test.ts` (hand-checked 48-hour series), `trends.test.ts` (synthetic index plus a check against results/index.json), `PricesPage.test.tsx` (mocked prices; basis only when `b` set), `TrendsPage.test.tsx` (mocked results).

Unverified: node price files are not in this build, so Prices was only seen for the built-in ten locations; dark theme beyond tokens; Today page unchanged apart from one link.
See it: `#/markets` and `#/markets/trends` on the preview.
