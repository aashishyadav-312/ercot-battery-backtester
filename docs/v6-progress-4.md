STATUS: done

What changed
- Studio (`#/studio`) is now live and runs anywhere. `pages/Studio.tsx` keeps the Battery | Data Center switch and loads the new view from `web/src/v6/studio/`: `StudioView.tsx` (state, address, run path), `Inputs.tsx`, `Sections.tsx`, `parts.tsx` (the old totals, trade-off, operating figures and "Compare presets", moved unchanged), `model.ts` (pure parts).
- Location: `LocationPicker` replaces the 10-item list; "Pick on the map" is a `ScenarioLink` to Atlas. Years come from the price coverage of the chosen location (built-in files plus `nodes/index.json`; `buildCoverage`).
- Run path: the ten built-ins still load their precomputed file when the inputs match a preset. Everything else goes through `useRun` at 100 MW and is scaled to the power in the form (`scaleRun`), so power never re-solves. First run fills in as chunks finish; later runs keep the last result, dimmed, with a thin progress line.
- Inputs: slider plus number field for duration, round-trip efficiency, degradation cost and start charge (bounds from `LIMITS`). Duration and degradation preset chips stay. Copy about 10 locations removed.
- Try one: three chips built from data (best hub of the latest full year at 4 h, top node of `nodes_2025_2h.json` that has prices, current location at 1 h and $0/MWh).
- Results as six sections with a sticky anchor row: Summary (headline from the Research Revenue hero, totals, operating figures, duration trade-off), Months (new chart, both strategies), Days (cumulative card, ten best days each linking to `#/studio/day?date=`, new calendar chart that opens Day on click), Operation (heatmap, typical day, prices paid and received), Plan vs perfect (day-ahead KPIs and monthly comparison), Stack (precomputed stack or one line saying where it exists).
- Address: `studioQuery` writes the full scenario (CustomForm plus `ws`, `wd`, `cmp`, other keys kept) with `replaceState`; reloading reproduces the page. A `ws`/`wd` in the address is passed to `useRun`.
- `ChartCard` gained an optional `onClick` (three lines), used by the calendar.

Decisions
- New charts (months, calendar) sit in `ChartCard`. The reused cards (cumulative, heatmap, typical day, prices paid and received, realism) are the existing `Card` + `Chart` and were not converted, so they have CSV but no PNG button.
- Removed: the manual Run button and the "Check it: solve in your browser" parity button (inputs are live now). `pages/Studio.test.tsx` is replaced by `v6/studio/*.test`.
- Strategy switch (perfect foresight or day-ahead plan) moved to the Stack section, the only place it still changes anything.
- Compare presets and Hub vs the nodes near it are untouched for Step 8.

Tests: `v6/studio/model.test.ts` (coverage, address round trip, chips from data, calendar cells, headline), `v6/studio/StudioView.test.tsx` (preset skips the pool, node calls the pool at 100 MW and renders partial then final, dimmed while running, anchors and sections, ten-day links, calendar click, sliders, address round trip, Compare presets). 26 tests.

Unverified: dark theme of the new sections; 360 px layout beyond the existing Studio rules; behaviour on the live site (`nodes/index.json` is on the preview deploy only).
See it: `#/studio?loc=KEECHI_U1&year=2025&dur=3&deg=5` on the preview (a node with no preset; about 4 s on 4 cores in a local build).
