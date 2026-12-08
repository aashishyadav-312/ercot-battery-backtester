STATUS: done

Step 11: release check. Branch v6-11-release. Release notes: docs/v6-release-notes.md.

What changed
- Review fixes: a what-if headline starts with "What-if"; the stack and duration cards say they are on real prices. Part years read "2026 YTD" in the Studio year menu and the scenario bar (with the last price day); compare rows say "annualized". Atlas node card names the battery its figures use. Day replay links back to Studio and Prices.
- Walk (desktop and 360 px, light and dark, 17 views each, axe): fixed Method overflow (Modo list, long source links), the Day strip month names on phones, and the unnamed search dialog (axe, every page). Final walk: 68 views, no overflow, console errors or axe findings.
- Cleanup in one commit (7592e57, about 2,400 lines): retired pages, old map, Ancillary and ContextSection cards, v5/advanced, Placeholder, custom/worker.ts, dead helpers, icons and CSS classes.
- First load: search loads its location list when it opens; the price loader reads the node index only for a node. Home fetches about 205 kB less. No page loads the solver or wasm before a run.
- Method: browser solves, start charge, pool, what-ifs, own prices, range, node coverage, context layers.
- numbers.test also scans every v6 screen; chartColors.test names the v6 chart files.

Decisions
- Kept on purpose: support/api requestSupport (Step 0), runYear (contract), v4 fixtures, retired page ids in route.ts (old links resolve through them).
- No change to the Atlas hub figures: they follow the documented hub-source rule (about 1% off Studio presets).

Tests
- web npm test: 94 files, 1,158 passed (baseline 1,158: minus 10 removed tests, minus 14 chartColors cases for deleted files, plus 24 new). Build OK. pytest 147 passed.
- Main bundle 1,128.50 kB before, 1,125.10 kB after (373.4 kB gzip).

Unverified
- No preview deploy exists, so nothing was checked on GitHub Pages. Real phones not tried; 360 px in Chromium only.

How to see it
- See "How to see it" in docs/v6-release-notes.md.
