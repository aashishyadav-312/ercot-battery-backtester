STATUS: done

What changed
- Atlas page (`web/src/pages/Atlas.tsx`) now takes its files from `data/v4/nodes_index.json`. One pill per year (2026 reads "2026 YTD"); a pill loads that year's all-node file and keeps the old one on screen until it arrives. A duration pill group appears only when files for more than one duration exist (today none). Any year or duration added to the index later shows up without code. Without the index it falls back to `nodes_2025_2h.json`.
- One metric menu (native select, "Map metric") replaces the metric pills and the Advanced switch (`adv=1` is ignored now): Revenue, Day-ahead plan, Capture rate, Versus hub, Top-10-day share, Mean price, plus Volatility and Negative-price share when `data/prices/nodes/stats_<YEAR>.json` exists for the year (std and negShare). The Energy | Full stack switch stays for Revenue on the full year.
- Month play: slider "Full year" then January to December and a Play button (900 ms a month, stops after December). Dots take size and colour from `monthly` (`monthly_da` for the day-ahead plan). One scale for all twelve months, so a quiet month shows small dots. Off for the other metrics (the slider is disabled and says why). With reduced motion there is no Play button.
- Layers: Operating batteries and Planned batteries (`data/v5/batteries/tx_batteries.json`), small hollow squares sized by MW (dashed for planned) drawn behind the node dots. Tooltip: name, MW, MWh, online month. The legend lists them with count, MW, source and as-of date from the file.
- Filters: load zone kept; new minimum revenue slider. Lower nodes are dimmed on the map and left out of the ranked list and table.
- Node card: buttons "Run in Studio", "Replay its best day", "Prices", "Add to compare". Addresses keep the scenario in the address (battery size, efficiency and so on) and set `loc`, `year`, `dur` from the node and the Atlas file. A node with no price file opens its hub and the card says so. The "Studio opens the nearest of 10" text, the Study sites link and the "Full results" link are gone.
- Site Value card (`v4/site`): the list of locations with price files now comes from `listLocations()` (built-in ten plus every node), so "Open in Studio" opens the nearest node itself. The note shows only when that node has no file: "X has no price file yet, so Studio opens Y, the nearest place that does."
- Compare tray: up to three pinned nodes under the map, kept in the address as `cmp=LOC:YEAR:DUR,...` (so a link back from Studio shows them). "Compare in Studio" opens Studio with `cmp` filled in; the main scenario keeps the place already in the address.
- Screener table (`v6/atlas/Screener.tsx`): added County, Nearest city, Operating MW and Planned MW within 25 km (existing `nearbyBatteries`), a filter box (node, county, city, zone) and every old column always shown. The CSV has the same columns.

New files: `web/src/v6/atlas/` (`years`, `metrics`, `stats`, `layers`, `links`, `screener`, `Screener`, `Controls`, `useAtlasSources`, `Atlas6.module.css`). `AtlasMap` takes a `tone`, an optional `dimmed` set and `batteries` marks.

Decisions
- Did not write year or duration into the address: the site card's address writer clears `year` and `dur` when no site is pinned. The year is page state; the node card links carry it explicitly.
- Month play and the stack basis do not mix (the stack file has no months): choosing a month hides the Full stack switch and shows Energy.
- Minimum revenue uses perfect-foresight revenue of the energy run in every metric, so the slider means the same thing whatever the map shows.
- Replay its best day links to Day with no `date`: Step 5's page opens the best day of the year when `date` is missing.
- The data for 2026 and other durations (D1) is not part of this step; the pills will show them once the files and index entries exist.

Tests: `v6/atlas/atlas.test.ts` (manifest and picking, metrics, month scale, stats parse, layers, links, compare cap, screener columns and CSV), `pages/Atlas.v6.test.tsx` (year switch loads the other file, metric menu, stats metrics, month slider and play, layers, min revenue, node card addresses, compare tray cap of three, screener filter and CSV), SiteCard tests for the new note. Updated `Atlas.test.tsx` and `Atlas.v4.test.tsx` for the menu. Removed `Atlas.v5.test.tsx` (the Advanced switch is gone).

Unverified: the dark theme of the new controls beyond tokens; touch behaviour of the month slider; Atlas with a 2026 or 4-hour all-node file (none exist yet); the compare tray on a phone width.

How to see it: preview `#/atlas`, for example `#/atlas?mw=50` (the battery size carries into the node card links).
