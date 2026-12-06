# v6 baseline

Written Dec 6, 2026 (Step 0) from the code on `main`, not from older notes.

## Commit and flags

- `main` at `785a56704d87` ("Turn V5 on for production"), 2026-11-17.
- `web/src/config/features.ts`: `V4_DEFAULT_ON = true`, `V5_DEFAULT_ON = true`. Both on in production already, so Step 0 item 3 changed nothing.
- `web/src/shell/route.ts`: `V5_RESEARCH_IN_LEARN = false`, so the shell has five tabs (Research is still a tab).
- Unit tests run with V4 and V5 off unless `VITE_V4` / `VITE_V5` are set (`web/vite.config.ts` test env). CI runs them three ways (jobs `web`, `web-v4`, `web-v5`).

## Routes today (`web/src/shell/route.ts`)

| Tab | Views (slug: label) |
|---|---|
| Home | `''`: Overview, `live`: Live prices |
| Atlas | `''`: All nodes, `sites`: Study sites (Map.tsx, the 10 locations) |
| Studio | `''`: Your battery, `economics`: Economics |
| Research | `''`: Findings, `revenue`, `charging` (Dispatch), `reality` (Realism), `method` |
| Learn | `''`: Basics, `site-guide`, `limits`, `glossary`, `about` (page `author`) |

Plus `#/site?lat=&lon=&dur=&year=` (V5 site report, not a tab view; marks Atlas).

Redirects, query kept:
- Old bare pages: `#/map` to Atlas, `#/custom` and `#/compare` to Studio, `#/start` and `#/guide` to Learn, `#/about` to Learn > About, `#/overview` to Research > Revenue. `#/live`, `#/revenue`, `#/dispatch`, `#/realism`, `#/economics`, `#/method` open their page in its tab.
- Retired views: `#/studio/custom`, `#/studio/compare` to Studio; `#/learn/start` to Learn.
- Renamed: `#/guide/...` is `#/learn/...`; `#/atlas/detailed` to `sites`; `#/research/dispatch|realism|overview` to `charging|reality|revenue`; `#/learn/basics` to Learn.
- `#/learn?s=read|left-out|glossary|about` opens that sub-page.
- Unknown path opens Home. `TABS_V5` (Research inside Learn) exists but is parked.

## File map (web/src)

**pages/** Atlas.tsx (30 KB, all-node map and place search), Studio.tsx (36 KB, custom run, Battery / Data Center switch), Home.tsx (21 KB, V4 home with stat sections), HomeV5.tsx (V5 front door wrapper), Economics.tsx (20 KB), Research.tsx (16 KB, findings), Revenue.tsx, Dispatch.tsx, Realism.tsx (Research views), Method.tsx (17 KB), Live.tsx (17 KB, live prices), Map.tsx (Study sites), Learn.tsx (12 KB, Basics and the Learn sub-pages incl. About), Guide.tsx (old), RunHeader.tsx (PageHeader).

**components/** (files) Card.tsx, Chart.tsx (ECharts wrapper), Section.tsx, Kpi.tsx, Info.tsx, Icons.tsx (inline SVG icons), Selectors.tsx, cards.tsx (38 KB, shared result cards), realism.tsx (25 KB), Ancillary.tsx, ContextSection.tsx, DataQuality.tsx, Markdown.tsx, ScrollBox.tsx, Skeletons.tsx, StartBanner.tsx, SelectorNotes.tsx. (folders) atlas/, home/, live/, map/, research/, shell/ (Header, Footer, ViewBar, Ticker, SchemeProvider), start/, tour/.

**v4/** config.ts, flag.ts, stack.ts, useStack.ts, useEconStack.ts, StackByYear.tsx, StackNote.tsx, Parts.tsx, revenueSource.ts, glossary.ts, fixture.ts; folders dc/ (Data Center mode), geo/, learn/ (Screening), map/ (Atlas view and layers), method/, site/ (Site Value card).

**v5/** TcosBlock.tsx (4CP vs 12CP), tcos.ts, nearby.ts, advanced.ts, siteTarget.ts, glossary.ts, config.json; folders method/ (V5Method), site/ (SiteReport, loadBatteries, report).

**custom/** params.ts (`CustomForm`, `LIMITS`, `parseForm`, `formQuery`), runner.ts, worker.ts, client.ts (one solver worker), dispatch.ts, prices.ts (EBP reader), datacenter.ts (34 KB), twelvecp.ts (16 KB); config/ (rule JSON with sources).

**data/** loader.ts, types.ts, format.ts, site.ts (SITE author/contact), studio.ts, economics.ts, research.ts, home.ts, hero.ts, atlas.ts, context.ts, method.ts, walkthrough.ts, notes.ts, markdown.ts, analytics.ts, ancillary.ts, start.ts; JSON: locations.json (10 built-in locations), glossary.json, data-notes.json; research.fixtures.ts.

Also: support/ (Support popover and api), live/, shell/ (route.ts, numbers.test.ts), theme/, styles/ (tokens.css), copy/, config/features.ts.

## Where things live

| Thing | File |
|---|---|
| Atlas place search | `pages/Atlas.tsx`, `v4/map/view.ts` |
| Site Value card | `v4/site/SiteCard.tsx`, `v4/site/siteValue.ts`, `v4/site/SiteParts.tsx` |
| Site report page | `v5/site/SiteReport.tsx`, `v5/site/report.ts` |
| 12CP switch | `v5/TcosBlock.tsx`, `v5/tcos.ts`, `custom/twelvecp.ts` |
| Nearby batteries | `v5/nearby.ts`, `v5/site/loadBatteries.ts`, shown in `v4/site/SiteCard.tsx` and `v5/site/SiteReport.tsx` |
| Support button | `support/Support.tsx` (`SupportButton`), opened by `requestSupport` in `support/api.ts` |
| Tour steps | `components/tour/steps.ts` (anchors are `data-tour` attributes) |

## Data under results/ (22 MB)

- 361 detailed run files `<LOC>_<YEAR>_<DUR>h_0.85_<DEG>.json` (16 MB): 10 locations x 2024, 2025, 2026 x 1, 2, 4 h x degradation 0 and 10, plus one extra 2025 2 h file.
- Index and context: index.json, locations.json, context.json, walkthrough.json, rtcb.json, ancillary.json, ancillary_share_0.5.json, node_selection.json, FINDINGS.md.
- All-node files: `nodes_2024_2h.json` (5 hubs, 561 nodes, 242 KB) and `nodes_2025_2h.json` (5 hubs, 642 nodes, 276 KB). 2 h only, no 2026. `node_locations.json` (171 KB).
- `prices/` 2.6 MB, 31 files: EBP price files for the 10 locations x 3 years plus index.json.
- `v4/` 1.3 MB: `stack/` (24 files, 2023 to 2026 x 1/2/4 h x foresight/realistic, plus index), `fourcp/` (2023 to 2026), `geo/` (counties topojson, county_index, node_index, places, SOURCES).
- `v5/` 224 KB: `batteries/`, `twelvecp/`. `parity/` 12 KB.

## Tests on main (run once, Dec 6, 2026)

- Web, `npm test` (V4 and V5 off): 70 files, 828 passed, 8 skipped, 0 failed (215 s).
- Python, `pytest`: 144 passed, 0 failed, 525 warnings (22 s).
- No test fails on `main`.
