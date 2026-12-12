STATUS: done

V7 Step 3 (shell, removals, latest year), Dec 12, 2026. See it at https://aashishyadav-312.github.io/ercot-battery-backtester/v7/

What changed
- Five tabs: Home, Nodes (Map, Report), Battery (Run, Day, Economics), Market (Prices, Trends), Learn (Guide, Method, Glossary). `route.ts` resolves every older address with its query kept (84 route tests, one line per old address). Sections open with `s=`: `#/learn?s=site-guide`, `#/learn?s=about`, `#/learn/method?s=limits`.
- Placeholders for the other steps: `v7/report/ReportPage.tsx` (wired to `#/nodes/report`), `v7/range/RangeCard.tsx` (props `{ code, dur }`). `route.ts` and `App.tsx` are done; nobody edits them again.
- Removed (one commit each): Today page + Home live strip and chip, Findings page, Trends "ten best days" chart, Learn's separate views (Site guide and About are now sections of Guide, Limits is a section of Method).
- Latest year by default: `v7/config/latestYear.ts` (fallback 2026, then the latest year in the node index). Used by the address default, `FORM_DEFAULTS`, `START_DEFAULTS`, `yearLabel` and the Nodes map file pick.
- `v7/ui/DataThrough.tsx`: "Data through <date>" from meta.json, yellow after 45 days. Shown under the header on every data page, and in the footer.
- Tour is 3 steps: Search, Range, Map. Step 2 points at `data-tour="home-range"` (Step 7 adds it to Home) and falls back to the Nodes tab.
- Glossary: premium over hub, percentile, P90/P50/P10, month-block resampling, interconnection queue (`v7/glossary.ts`).
- Copy: user-visible Atlas, Studio and Markets became Nodes, Battery and Market. Site guide pictures regenerated (`npm run site-guide-images`).

Decisions
- Kept internal page ids (`atlas`, `studio`) so Step 5 to 7 files did not need renames.
- `copy/retired.ts`: "Top 10%" (the report's rank tier) no longer counts as the retired "Top 10 days" label. Step 5 needs this.
- The Nodes map opens on the latest year that has an all-node file (2025 today); it moves to 2026 YTD when Step 2 publishes that file.
- Studio opens on 2026 to date: the address default is the full year, cut to the last day with prices.

Tests: added `v7/config/latestYear.test.ts`, `v7/ui/dataThrough.test.ts`, `v7/ui/DataThrough.test.tsx`, `shell/removed.test.ts`; rewrote `shell/route.test.ts`; updated tour, shell, Learn, Guide, Home, search, Studio, Atlas tests for new names and the 2026 default. Removed: `pages/Research.test.tsx` (page removed), the top-ten-days chart test and `topTenShareByYear` test, the Home live-section tests. Full `npm test`: pass.
Bundle: main chunk 1,125.64 kB to 1,092.76 kB (373.64 to 361.83 kB gzip).

Unverified: Home's own copy still says "In 2025, a battery at the West Hub..." (Step 7 rewrites Home). The Guide's "A report shows..." line describes the node report before Step 5 builds it.
