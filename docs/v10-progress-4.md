STATUS: done (Dec 12, 2026)

# V10 Step 4: removals and redirects

Branch `v10-4-removals`, PR into `v10`. Data Center mode, 12CP and their tests are removed in one commit; Battery gets a Large load view.

## Removed
- **Data Center mode:** all of `web/src/v4/dc/` (page, form and link parser, charts, worker and client, `ModeSwitch`, case memory, css, 3 test files), `web/src/custom/datacenter.ts` and its test, `web/src/custom/client.ts` (only Data Center read prices through it).
- **12CP:** `web/src/custom/twelvecp.ts` and test, `custom/config/twelvecp_rules.json`, `v5/tcos.ts`, `v5/TcosBlock.tsx` and css, `loadTwelveCp` in `data/loader.ts`, the "12CP in Data Center mode" Method section, the `twelvecp` glossary term, `data/fetch_twelvecp.py` and `tests/test_fetch_twelvecp.py` (the fetcher read the deleted rules file).
- **Economics "Data Center site" revenue source:** `rev=dc`, `dc`, `dcd`, `tcos` in `v4/revenueSource.ts`, `Economics.tsx`, `economicsVerdict`; `Economics.v5.test.tsx` deleted, the dc tests in `revenueSource.test.ts` and `Economics.v4.test.tsx` replaced by one "old link opens Energy" test.
- **Method:** the Data Center assumptions list (`dataCenterAssumptions`) is gone. The section is now "Large load" and keeps the 4CP and SB 6 parts, read from `datacenter_rules.json` as before.
- Result files stay on disk and are still copied to `public/data` (`results/v5/twelvecp/`, `results/v4/fourcp/`). Nothing loads 12CP any more.

## Kept or moved
- `web/src/custom/config/datacenter_rules.json` stays: the 4CP and SB 6 glossary terms, the Method section and `v10/config/largeload.test.ts` read it.
- `FourCpInterval`, `FourCpYear` and `countedSpan` moved to `web/src/v10/sizing/fourcpTypes.ts` (re-exported from `v10/sizing`). `loadFourCp` uses the new type.

## Added
- Battery > Large load: page id `largeLoad`, slug `large-load`, address `#/battery/large-load`. `App.tsx` loads `v10/largeload/LargeLoadPage` (default export). **Step 3 owns that file.** This PR carries a one-heading placeholder only so the route compiles; keep Step 3's file in any merge conflict.
- Redirect in `resolveHash`: `#/battery?mode=dc...` and `#/studio?mode=dc...` go to `#/battery/large-load`. Mapping: `load` to `lmw`; `loc`, `year` and `as` (when 0 or 1) keep their names; `mw mwh rte rate strat ws we ch voll tcos lat lon km site node lf exp` are dropped (Large load works out its own battery, rate and strategy). Tested in `route.test.ts`.
- Site card on Nodes: "Data Center mode" link became "Large load" (`#/battery/large-load?loc=..&year=..`, test id `site-large-load`).
- Search: Large load is a page entry, found also by "data center", "sizer", "4CP", "curtailment", "backup power".
- Tour: a fourth step, "Large load", pointing at the Battery tab.
- Guide: Site screening step 3 is "Size a battery for a large load" (link to Large load); the report step no longer mentions 12CP. Glossary: site report and coincident peak text updated.
- An old `rev=dc` Economics link opens Energy and loses `dc dcd tcos` the next time the choice is written.

## Checks
- `npx tsc --noEmit` clean. Full `npm test`: 125 files, 1,412 pass, 1 skipped (baseline 1,452 plus Step 1 and 2 tests, minus the removed Data Center and 12CP tests). `npm run build` and `check-no-fixture.mjs` pass.
- Bundle: the `index-*.js` file reads 1,234.87 kB against 1,098.42 kB before, but that is the bundler folding the two shared chunks that `index` always loaded statically (`Select` 70 kB and `CloseButton` 63 kB) into it once the Data Center chunk was gone. Initial JS (everything `index.html` preloads) is 1,329.9 kB against 1,340.9 kB, and all JS in `dist/assets` is 208 kB smaller (1,896 against 2,105 kB). The 142 kB `dcWorker` and 34 kB `DataCenter` chunks are gone. Step 5: compare initial JS, not the `index` file.
- Python: 12CP fetch tests removed with the fetcher; the rest is unchanged.
