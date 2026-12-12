# Refreshing the live data (V7 and later)

The shared data lives on branch `data-live` and is served at `https://aashishyadav-312.github.io/ercot-battery-backtester/data/`.
Every version from `/v7/` on reads it. A refresh is one command, a push, and a deploy.

## Where the prices come from

- Source: the ERCOT public API archives, `NP6-905-CD` (real-time, 15 minutes, every settlement point) and `NP4-190-CD`
  (day-ahead, hourly). Needs `ERCOT_API_USERNAME`, `ERCOT_API_PASSWORD` and `ERCOT_API_SUBSCRIPTION_KEY`.
- **History.** The plan assumed the API served resource nodes only from mid-December 2023. The Step 1 probe (Dec 12, 2026)
  found the archive lists **and downloads** full all-point files for every 15-minute interval back to at least 2021:
  resource nodes (type `RN`), hubs, load zones, and the other point types, all in the same layout as 2024 files.
  Day-ahead files exist for the same years. So 2022 and 2023 are fetched exactly like 2024 and 2025, with nodes.
  Fewer nodes exist in earlier years (about 470 in January 2022, 580 in January 2024), and a node that did not run all
  year is left out of that year by the 99% rule in `scripts/export_node_prices.py`.
- Years older than 2022 were not fetched. 2021 is available the same way (`python -m data.fetch_all_nodes --year 2021`),
  but it contains Winter Storm Uri (February 2021) and would add about 45 MB, so it was left out on purpose.

## The monthly refresh (one command)

Run from the repository root, with the `data-live` branch checked out in a worktree:

```bash
git fetch origin data-live
git worktree add .data-live data-live        # once; later: git -C .data-live pull --ff-only
python -m scripts.refresh_live               # current year, to yesterday (Central time)
```

What it does: downloads any month of the year that is complete and not yet cached (about 100 s a month for real-time,
5 s for day-ahead), fetches the current month so far, writes every location's price file to
`.data-live/prices/nodes/<year>/`, merges the year into `prices/nodes/index.json`, rewrites `prices/nodes/stats_<year>.json`
and `meta.json` (`generated` = today, `through.prices` = last day with data), and prints what changed. If a
`.data-prices` worktree exists it also re-exports the current year there, so `/v6/` keeps getting fresh prices.
Options: `--year YEAR` (a past year; no partial month), `--out DIR`, `--dry-run` (compute and print, write nothing),
`--no-v6`. A cold run for a whole year takes about 25 minutes; a monthly run about 5 minutes.

Check the printout: `through` moved forward, location count did not fall by more than a few, and "price files that
changed" is about the number of locations (every file of the current year is rewritten, because the year grows).

## Follow-up commands (Step 2 onward)

The refresh continues with the node runs and reports, then publishes:

```bash
python -m scripts.build_reports --current-year      # re-solves the latest year at 1, 2 and 4 h, then rebuilds runs/index.json and reports/
git -C .data-live add -A
git -C .data-live commit -m "Refresh live data through <YYYY-MM-DD>"
git -C .data-live push origin data-live
```

`build_reports --current-year` takes about 30 to 40 minutes on 4 cores for 2026 (about 12 minutes per duration; years
before it are not solved again). `python -m scripts.build_reports` alone (a few seconds) rebuilds the reports from the run
files that are there, for example after a change to the report shape. To continue an interrupted run of
`scripts.run_all_nodes --prices-dir`, add `--cache-dir <folder>`; delete that folder whenever the prices change.

`data-live` is append-only: never force-push, never delete or reshape a published file (see its `README.md`).

## Deploy

Pushing `data-live` does not rebuild the site by itself. Start the deploy after the push:

```bash
gh api -X POST repos/aashishyadav-312/ercot-battery-backtester/actions/workflows/deploy.yml/dispatches -f ref=main
```

(or Actions, "Deploy to GitHub Pages", Run workflow). It runs about 5 minutes. Then open
`.../ercot-battery-backtester/data/meta.json` and confirm `through.prices` is the new date. The app adds
`?v=<generated>` to every data URL, so browsers fetch the new files at once.

If ERCOT answers HTTP 403 (it often refuses cloud and GitHub runner addresses), wait and run again from a different
machine; the monthly caches in `data/raw/` mean a retry resumes where it stopped.

## The monthly scheduled task

GitHub scheduled workflows only run on `main`, and ERCOT often refuses GitHub runner addresses, so the schedule is a
Claude scheduled task in this project, not a workflow. It is called "Monthly data refresh", runs on the 3rd of each month
at 04:17 US Eastern (a fresh session each time, in the default environment, which holds the `ERCOT_API_*` variables), and
needs no approval. Prompt (the copy stored in the task is the source of truth; keep this one in step):

> Monthly data refresh for repository aashishyadav-312/ercot-battery-backtester (the Chargeline site). Run the steps in
> docs/data-refresh.md on the newest `vN` branch (N highest, 7 or later). Steps: (1) `git fetch origin`, check out the
> newest `vN`, `git fetch origin data-live`, `git worktree add .data-live data-live`, `pip install -e ".[dev]"`.
> (2) `python -m scripts.refresh_live`; check `through.prices` moved forward and the location count did not drop by more
> than a few. (3) Assets: `python -m data.fetch_eia860m`, `python -m data.fetch_queue`,
> `python -m scripts.build_assets --out-dir .data-live`; if one of these fails, carry on and say so. (4)
> `python -m scripts.build_reports --current-year` re-solves the latest year at 1, 2 and 4 hours (about 40 minutes).
> Background processes are killed between turns, so run it in the foreground in chunks under 10 minutes with
> `--cache-dir` (delete that folder first, since prices changed) and re-run the same command until it finishes. (5)
> Commit `.data-live` ("Refresh live data through YYYY-MM-DD"), fetch and merge `origin/data-live` if the push is
> rejected (keep all `through` keys in meta.json), push `data-live`; never force-push. (6) Pushing `data-live` does not
> redeploy, so dispatch the deploy:
> `gh api -X POST repos/aashishyadav-312/ercot-battery-backtester/actions/workflows/deploy.yml/dispatches -f ref=main`,
> wait about 5 minutes and confirm `https://aashishyadav-312.github.io/ercot-battery-backtester/data/meta.json` shows the
> new `through.prices`. `gh pr` and GraphQL are blocked; use `gh api`. Report the new "Data through" date, how many nodes
> and reports changed, and anything that failed. If ERCOT answers 403 or a secret is missing, stop and report; do not
> retry in a loop. Never push to `main` except the deploy dispatch, and never force-push anything.

Later versions append their own commands to this file (V8 monthly scorecard, V9 weekly digest, V12 congestion, V13 scoring)
and the task prompt is updated to match.
