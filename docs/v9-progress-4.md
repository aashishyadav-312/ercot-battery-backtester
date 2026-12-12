STATUS: partial (Battery Saved menu still in place; it goes after Step 2's migration merges)

V9 Step 4 (Dec 12, 2026). Branch `v9-4-shell`, PR into `v9`.

What changed
- Battery: "Add to compare" button and its "why not" note removed (`web/src/v6/whatif/Toolbar.tsx`, `StudioView.tsx`, `cannotAdd` / `addEntry` removed from `v6/compare/model.ts`). `cmp=` still parses and the Compare section still renders; the Nodes map pins and (Step 2) the watchlist's "Compare in Battery" are how comparisons start now.
- Home: the three headline figures (and `figureLinks`, `homeForm`, their CSS) removed. New "This week" card (`web/src/v9/home/`): up to three lines (biggest mover, new in the queue, fleet leader) from `digest/latest.json`, each linking to `#/watch`, plus a "Watch your own nodes and batteries" link. It renders nothing until the digest exists or when it has nothing to say.
- Tour: third step is Watch (anchor `header-watch`, falls back to the Nodes tab). Search and report range unchanged.

Not done here (and why)
- `#/watch` route, App wiring, header star: Step 2's thread owns them (agreed Dec 12). The star must carry `data-tour="header-watch"`.
- Saved scenarios menu: waits for Step 2's migration of `chargeline.v6.saved`.

Unverified
- The "This week" text assumes `brief.movers[0].change` is the change in the 2 h daily spread in $/MWh and that `brief.queue` / `brief.fleet` items are strings or objects with `name`, `mw`, `county`. Step 1 owns the digest; re-check against the real file once it is on `data-live`.

Checks: npm test 1396 pass before my test edits; 4 files touched by the change re-run green; tsc clean. Screenshots of the card at 1280 and 360 px: no sideways scroll.
