STATUS: done

V9 Step 2 (Dec 12, 2026). Branch `v9-2-watch`, merged into `v9`.

What changed
- `web/src/v9/watch/`: `store.ts` (localStorage `chargeline-watch`, caps 50/50/20, try/catch, shared store with `useWatch()`), `address.ts`
  (`#/watch?n=A,B&a=X`), `migrate.ts`, `digest.ts` (forgiving readers for `digest/latest.json`, `digest/index.json`), `format.ts`,
  `WatchButton`, `WatchStar`, `WatchPage`, `Spark`, `SubscribeSlot` (empty; Step 3 fills it). GoatCounter events `watch-add`, `watch-remove`.
- Route `#/watch` added as a special page like `site` (`shell/route.ts`, `App.tsx` VIEWS; no tab is marked on it, `Header active` may be null).
  Header star in `components/shell/Header.tsx` (carries `data-tour="header-watch"`). Watch button on the report header and the asset header.
- Page: Your nodes (spread last 7 days vs the 4-week average, 5-week sparkline, month to date vs a year ago, 30-day rank and change, batteries
  added nearby, tick up to three to "Compare in Battery"), Your batteries (latest month, estimate, rank and change), Saved runs
  (reopen, rename, delete), This week in ERCOT storage (three lists from `digest.brief`), empty state with three examples from `reports/top.json`.

Decisions
- Migration runs every time the page opens (the Battery Saved menu still writes the old key until Step 4): old runs are added (same query once),
  then `chargeline.v6.saved` is removed so a deleted run does not return.
- Row changes are computed in the page from the digest numbers (spread7 vs spread28, mtd vs mtdLastYear, pct30 vs pct30Prev); `spreadChange` is not used.
- The 5-week sparkline reads `spreadWeeks` (five weekly means) from the digest itself; without it, 4 weeks before to last week. Real shapes (docs/v9-progress-1.md): spreadChange is a fraction, spread28 is the 28 days before the week, brief items carry `text`, index.json is `{weeks:[{date,...}]}`.
- Until Step 1 publishes a digest the page says so and still lists nodes with links. Verified with mocked files in a browser, dark and light, desktop and phone width.
- Compare opens `#/battery?loc=FIRST&dur=2&year=<latest>&deg=10&cmp=SECOND:year:2,THIRD:year:2`.

For Step 4: with the Saved menu gone there is no way to create a run. Keep a Save button on Battery and have it call `addRun` and `setWatch` from
`web/src/v9/watch/store.ts` (the `WatchPage` shows them under Saved runs).
Unverified against real data: the digest from Step 1 (shapes taken from docs/PLAN_V9.md; brief lines may be strings or `{text}`).
Size: main chunk 1,096.60 kB (+5 kB, the star and store are in the header).
