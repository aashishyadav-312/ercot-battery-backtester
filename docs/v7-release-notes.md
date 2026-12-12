# Chargeline v7 release notes

v7 gives every ERCOT node one link that answers three questions: is this node worth a battery, will its edge over the
hub last, and how bad can a year get. Every figure is a backtest on past prices; a range rearranges past months and is
never a forecast.

See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v7/ (the bare link still opens `/v6/`).
Branch `v7`; data on branch `data-live`, served at `/data/` and shared by every version from v7 on.

## New

- **Node report** (`#/nodes/report?loc=CODE&rd=2`) for 811 resource nodes, 5 hubs and 8 load zones: a one-line verdict
  (tier by percentile and whether it held each year), four tiles (P50 and P90 of the day-ahead plan, premium over hub
  for the last 12 months, rank this year), the range as a dot plot with a "More batteries nearby" rerun at 10, 20 or 30%
  smaller daily spreads, premium over hub by month since 2022 with RTC+B marked, rank by year for 1, 2 and 4 hours,
  batteries operating, planned and in the queue within 50 miles, CSV download and a two-page print.
- **History from 2022.** Prices for every node, hub and zone from Jan 2022 to Dec 10, 2026 (ERCOT public API
  archive), solved for every location at 1, 2 and 4 hours with both strategies.
- **2026 year to date everywhere**, with a "Data through" chip on every data page (yellow after 45 days).
- **Monthly refresh**: one command (`python -m scripts.refresh_live`, then `scripts.build_reports --current-year`), see
  `docs/data-refresh.md`.
- **Nodes map and screener** gain P50, P90, premium, rank, years in the top quarter and MW within 50 miles; a place search
  opens the nearest node's report.
- **Home** leads with search and "Ten nodes worth a look" (by P50), each row opening its report.

## Moved or simplified

- Five tabs: Home, Nodes (Map, Report), Battery (Run, Day, Economics), Market (Prices, Trends), Learn (Guide, Method,
  Glossary). Every older address redirects with its query kept.
- `#/site?lat=&lon=` opens the report of the nearest node, naming the place on top.
- Tour is 3 steps: search, top nodes, map.

## Removed

Today page and Home live strip (the header ticker stays), Learn > Findings, four of seven Learn views (merged into
Guide and Method), Home tool cards and hub ranking, Trends "ten best days" chart, the top-10-day share on both maps, the
separate 10-location site report, six Atlas metrics.

## Final review (Step 8) fixes

- Hub figures on Home, Battery, Day, Economics and Prices stopped at Oct 24 or Oct 31 for 2026 while reports ran to
  Dec 10. Hubs now use the refreshed price files, so Home's West hub figure ($42.2/kW-yr) equals Battery's.
- Counties for 253 more node reports (from the plant geocodes), so the report header and Home list name them.
- Home scrolled sideways on a phone (the Top nodes table); fixed.
- Method: a Node reports part in the Technical notes (premium, percentile, range, P90/P50/P10, stress rerun, batteries nearby).
- First load: the default year now comes from `meta.json`, so Home no longer downloads the 206 kB price index.
- Removed unused code (Findings Markdown renderer, old site report next steps).

## Known gaps

- 478 of 811 nodes have no map position (no plant match); their reports open, but they are not drawn on maps and have
  no batteries-nearby section.
- 147 nodes show "Not enough history for a range" (fewer than six calendar months with two years on file).
- 35 nodes have no hub, so no premium over hub.
- Market > Trends still reads the detailed hub runs, which stop at Oct 24, 2026 for 2026 (the footer says so).
- Hub prices in the refreshed files are as first posted by ERCOT; the detailed hub runs use the corrected annual
  archive. Full-year hub figures can differ by up to about 2.5%.
- Queue projects without coordinates sit at their county's centre. Operating units commissioned after the latest
  EIA-860M release are not counted yet.
- `/v7/` still shows the Preview pill and `noindex`.

## Numbers checked

Same node, year and length on the report, the Nodes map, the screener and Battery (solved live in the browser):
BRP_PBL1_RN 2026 YTD $52.9 / $25.6, KNAPP_RN 2026 YTD $106.7 / $36.3, SIL_SILAS_10 2025 $51.9 / $20.6,
ANSON1_ALL 2025 $47.4 / $31.9 (perfect foresight / day-ahead plan, $/kW-yr), and HB_WEST 2026 YTD $42.2 on Home and
Battery: all equal to the run files to the cent shown. Screener P50 and P90 equal the report's range. Tests: npm 1,292
pass, pytest 194 pass, build passes.
