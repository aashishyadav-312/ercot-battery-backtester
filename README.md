# data-live

Shared data for Chargeline versions 7 and later. The deploy workflow on `main` copies this branch (without `.git` and
this file) to `/data/` on GitHub Pages. The app reads it from `<site>/data/`.

## Contract (append-only)

- A file's shape never changes once published. A new shape gets a new file name. Older versions keep working.
- Never delete or reshape a published file. Never force-push this branch.
- Every data file carries `generated`, `source` (URL or report id) and `asOf`.
- Every script that writes a file is deterministic (same inputs, same bytes) and has a test on a tiny synthetic input.

```
meta.json                        { generated, through: { prices, nodeRuns, fleet?, queue? } }   dates YYYY-MM-DD
prices/nodes/index.json          same shape as v6 (format, generated, years{...})
prices/nodes/<YEAR>/<LOC>.ebp    EBP1, exactly as data/price_files.py writes it
prices/nodes/stats_<YEAR>.json   same shape as v6
runs/...                         V7: all-node results by year and duration
reports/...                      V7: node report inputs
assets/...                       V7: batteries operating and queued
fleet/...                        V8: monthly fleet scorecard
digest/<DATE>.json, latest.json     V9: weekly digest (DATE = the Monday after the week), index.json, feed.xml (Atom),
                                 assets/<DATE>.json (batteries seen at that build, for the next diff)
congestion/index.json            V12: { years, through, projectsAsOf }
congestion/constraints_<YEAR>.json   binding constraints (at least 20 h) with hours, shadow prices by month
congestion/nodes_<YEAR>.json     per node: up to 3 associated constraints (contribution, lift, share, hours)
congestion/projects.json         planned transmission projects that may relieve a constraint (TPIT), with match kind
track/index.json, daily_<YEAR>.json, <YYYY-MM>.json, scores.json, backtest.json   V13: next month's range, published before the month and scored after (docs/data-refresh.md)
```

Local dev: `git worktree add .data-live data-live` in the repo root; `web/scripts/copy-data.mjs` copies it to
`web/public/data/live/`.
