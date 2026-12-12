# V9 baseline (v8 as of Dec 12, 2026, branch `v8` at 529a6cf)

Written by V9 Step 0. Later steps read this instead of exploring. Rules: `docs/PLAN_RULES.md`. Plan: `docs/PLAN_V9.md`.
The v8 map (routes, v7 folders, data-live layout, deploy) is in `docs/v8-baseline.md`; only what changed or matters to V9 is here.

## What V9 will touch

| Thing | Where it is today |
|---|---|
| Routes, `TABS`, redirects | `web/src/shell/route.ts` (+ `route.test.ts`), pages wired in `web/src/App.tsx` (`VIEWS`). There is no `watch` route yet (Step 4 adds `#/watch`) |
| Header (star goes here) | `web/src/components/shell/Header.tsx`, `HelpMenu.tsx` |
| Saved scenarios (to remove, Step 4; migrate, Step 2) | `web/src/v6/whatif/saved.ts`; localStorage key `chargeline.v6.saved`; menu in `v6/whatif/Toolbar.tsx` |
| Compare add button (to remove, Step 4) | `v6/whatif/Toolbar.tsx`; `cmp=` is parsed in `v6/studio/StudioView.tsx` (`parseCompare`) and rendered by `v6/compare/CompareSection.tsx`: keep both |
| Home headline figures (to remove, Step 4) | `web/src/pages/Home.tsx` uses `figureLinks` from `v6/home/model.ts` |
| Report header, asset header (Watch button goes here) | `web/src/v7/report/ReportPage.tsx`, `web/src/v8/fleet/AssetPage.tsx` |
| Tour steps | `web/src/components/tour/steps.ts` |
| GoatCounter events | `ReportPage.tsx` has a local `count(path)` (event: true); `App.tsx` counts page views. Step 2 may lift `count` into a shared helper |
| Existing localStorage keys | `chargeline-tour-done`, `chargeline-tour-shown`, scheme key, `chargeline.v6.saved`. New key: `chargeline-watch` |

## Data on `data-live` (served at `/data/`)

`meta.json` generated 2026-12-12, through: prices 2026-12-10, nodeRuns 2026-12-10, queue 2026-11-30, fleet 2026-09-30.
Present: `prices/`, `runs/`, `reports/` (`reports/top.json` feeds the empty-watchlist examples), `assets/batteries.json`, `fleet/`.
Absent: `digest/` (Step 1 creates it; add `through.digest` to `meta.json`). Fleet months end 2026-09-30: the digest `fleetLatest`
is that month until the monthly fleet rebuild runs.

## Buttondown (checked Dec 12, 2026, read-only calls only)

- Env vars are mixed case: `Buttondown_API_Key`, `Buttondown_API_Username`, `Buttondown_API_Email`. The plan says
  `BUTTONDOWN_API_KEY`: `send_brief.py` must read the mixed-case name first and fall back to upper case.
- `GET https://api.buttondown.com/v1/newsletters` returned 200 with one newsletter (username in the env var, email domain not
  set, so sends use Buttondown's own domain). `GET /v1/subscribers` count 0, `GET /v1/emails` count 0: nothing has ever been
  sent and nobody is subscribed. Nothing was written during this check.
- Embed subscribe form action: `https://buttondown.com/api/emails/embed-subscribe/<username>` (username from the env var at
  build time; it is public in the form, the API key never goes in the app).
- Never create a subscriber that is a real person, never `--send` without the user's recorded yes. Drafts only.

## Tests, build, size (Dec 12, 2026, Step 0)

- `npm test` from `web/`: 116 files, 1396 pass, 1 skipped, 229 s.
- `pytest` from the repo root: 239 pass in 23 s (`pip install -e ".[dev]"` first).
- `npm run build`: main chunk `index-*.js` 1,091.55 kB (361.37 kB gzip).
- Data jobs for Step 1: `scripts/run_all_nodes.py` (needs `--from` / `--to`), `scripts/refresh_live.py`, `scripts/build_fleet.py`,
  `scripts/build_reports.py`. Rank rule: v7 percentile in `web/src/v7/nodes` and `scripts/build_reports.py`.

## Deploy and gotchas

Pushes to `v9` deploy `/v9/` automatically; run `gh api -X POST repos/aashishyadav-312/ercot-battery-backtester/actions/workflows/deploy.yml/dispatches -f ref=main`
if needed. `gh pr` and GraphQL are blocked: use `gh api`. A PR author cannot request their own review. Known flake:
`src/v4/site/SiteCard.test.tsx` "Copy link..." can fail once; rerun failed jobs.
