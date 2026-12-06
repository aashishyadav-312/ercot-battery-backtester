STATUS: done

What changed
- `scripts/export_node_prices.py`: reads the all-point monthly caches, writes `nodes/<YEAR>/<LOC>.ebp`, `nodes/index.json`, `nodes/stats_<YEAR>.json` (contract in PLAN_V6). Deterministic output. `--partial` adds the current month up to yesterday (not cached).
- `tests/test_export_node_prices.py`: 3 tests (layout and index, hand-checked stats, determinism and year merge, short last day).
- `web/scripts/copy-data.mjs`: copies `.data-prices/nodes` to `public/data/prices/nodes` when `nodes/index.json` exists; only index and stats files join the data-version hash. Missing folder: no-op (checked). `.gitignore`: `.data-prices/`.
- Branch `data-prices` (orphan, data only) holds all three tiers. No preview deploy was run (Step 0: owner decision, nothing goes to main yet).

Numbers (benchmark and result)
- ERCOT archive download: DA about 1 min per year, RT about 2 to 3 min per month (about 25 to 35 min per year).
- 2025: 655 locations (642 nodes, 5 hubs, 8 zones), 60.9 MB, through 2025-12-31. 2024: 585 (572 nodes), 53.0 MB. 2026: 788 (775 nodes), 67.3 MB, through 2026-12-05.
- Left out for RT coverage under 99%: 134 (2025), 93 (2024), 73 (2026). None lacked DA.
- Build with 2025 only: dist 88 MB. All three years add 173 MB to dist (GitHub Pages limit is 1 GB).

Decisions
- Kept: type RN nodes, the 5 HB_ hubs, the 8 LZ_ zones. Left out PCCRN, LCCRN, PUN, HB_BUSAVG, HB_HUBAVG, LZ_DC ties (same RN rule as run_all_nodes).
- Completeness is the cheap rule of run_all_nodes (DA present, RT at least 99%). Its "every day solves" check needs the LP and is not repeated.
- `zone` is the load zone from results/node_locations.json (null if unknown or a hub). `generated` in index.json is the newest data day, not the clock, so output stays deterministic.
- `spread2h` skips short days and days missing more than 4 prices.

Check against built-in files (2025)
- 5 nodes (RUSSEKST_RN, CAMWIND_RN, ANSON1_ALL, WIPOPA_3_4, RHESS2_ESS1): identical, RT and DA.
- 5 hubs: 24 to 37 of 35,040 RT and 19 to 22 of 8,760 DA prices differ (largest RT gap 1,595.73): the built-in hub files come from ERCOT's annual archive, which carries later corrections.
- 2026: built-in files end 2026-10-31. Nodes differ in 29 RT prices, hubs in about 430 (reposts and corrections since the Nov 3 download).

Unverified
- The preview deploy of `nodes/` (parked with Step 0). `nodes/index.json` loads from `public/data/prices/nodes/` in a local build.
- Late 2026 prices can still be corrected by ERCOT; re-run the exporter to refresh.

Refresh
- `python -m data.fetch_all_nodes --year 2026` then `python -m scripts.export_node_prices --year 2026 --out .data-prices --partial`, commit and push in the `.data-prices` worktree.
