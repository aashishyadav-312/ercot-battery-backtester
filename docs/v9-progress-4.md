STATUS: done

V9 Step 4 (Dec 12, 2026). Branch `v9-4-shell`, PR into `v9`.

What changed
- Battery: "Add to compare" button and its "why not" note removed (`web/src/v6/whatif/Toolbar.tsx`, `StudioView.tsx`, `cannotAdd` / `addEntry` removed from `v6/compare/model.ts`). `cmp=` still parses and the Compare section still renders; the Nodes map pins and (Step 2) the watchlist's "Compare in Battery" are how comparisons start now.
- Home: the three headline figures (and `figureLinks`, `homeForm`, their CSS) removed. New "This week" card (`web/src/v9/home/`): up to three lines (biggest mover, new in the queue, fleet leader) from `digest/latest.json`, each linking to `#/watch`, plus a "Watch your own nodes and batteries" link. It renders nothing until the digest exists or when it has nothing to say.
- Tour: third step is Watch (anchor `header-watch`, falls back to the Nodes tab). Search and report range unchanged.

Not done here (and why)
- `#/watch` route, App wiring, header star: Step 2's thread owns them (agreed Dec 12). The star must carry `data-tour="header-watch"`.
- (Done after Step 2 merged, PR #98) Saved scenarios menu removed. Battery keeps one "Save run" button that writes to the watchlist store (`addRun` + `setWatch`, name from `autoName`) and links to Saved runs on `#/watch`. `v6/whatif/saved.ts` keeps only `autoName` and `loadSaved` (the migration reads the old key); `addSaved`, `removeSaved`, `storeSaved` and the menu CSS are gone.

Checked against the real digest (Dec 12, week Nov 30 to Dec 6)
- `brief.movers[i].change` is a fraction, not $/MWh; each mover and fleet item carries its own sentence in `text`. The card now shows those sentences (fallback: builds "up 50%" from `change`). `brief.queue` is empty this week (first digest has no earlier snapshot), so the card shows two lines until the next assets refresh adds queue entries.
- Movers are spike-driven (OLMITO_RN $1,092/MWh): the card quotes the digest as written.

Checks: npm test 1396 pass before my test edits; 4 files touched by the change re-run green; tsc clean. Screenshots of the card at 1280 and 360 px: no sideways scroll.
