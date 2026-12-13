# Refreshing the live data (V7 and later; weekly from V9)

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

## The price refresh (one command; monthly until V8, weekly from V9)

Run from the repository root, with the `data-live` branch checked out in a worktree:

```bash
git fetch origin data-live
git worktree add .data-live data-live        # once; later: git -C .data-live pull --ff-only
python -m scripts.refresh_live               # current year, to yesterday (Central time)
```

A plain run is prices only. Since V8 the Fleet scorecard step (below) is separate: `--fleet-only` for the scorecard alone,
`--fleet` for prices then scorecard in one go.

What it does: downloads any month of the year that is complete and not yet cached (about 100 s a month for real-time,
5 s for day-ahead), fetches the current month so far, writes every location's price file to
`.data-live/prices/nodes/<year>/`, merges the year into `prices/nodes/index.json`, rewrites `prices/nodes/stats_<year>.json`
and `meta.json` (`generated` = today, `through.prices` = last day with data), and prints what changed. If a
`.data-prices` worktree exists it also re-exports the current year there, so `/v6/` keeps getting fresh prices.
Options: `--year YEAR` (a past year; no partial month), `--out DIR`, `--dry-run` (compute and print, write nothing),
`--no-v6`. A cold run for a whole year takes about 25 minutes; a monthly run about 5 minutes.

Check the printout: `through` moved forward, location count did not fall by more than a few, and "price files that
changed" is about the number of locations (every file of the current year is rewritten, because the year grows).

## The Fleet scorecard step (V8)

The scorecard is one month at a time. ERCOT posts a day's battery data 60 days after it, so a month is *complete* when its
last operating day is 60 days old (October 2026 completes on Dec 31, 2026). `fleet/index.json` on `data-live` lists the months
built. The step:

```bash
python -m scripts.refresh_live --fleet-only --max-minutes 9    # run again until it prints "up to date"
```

1. Lists the months that are complete (SCED and DAM) and not in `fleet/index.json` (`--dry-run` stops here and prints them).
2. For each, oldest first: fetches the SCED cache (about 2 min), the DAM cache (30 s), the real-time ancillary prices (about
   1 min) into `data/raw/` if they are not there, then runs `python -m scripts.build_fleet --month YYYY-MM --out .data-live`
   (about 3 minutes once the caches exist).
3. After each month it checks that the build listed the month in `fleet/index.json` (it stops with an error if not), and at the
   end sets `meta.json` `through.fleet` to the last day of the newest month and moves `generated` (the `?v=` cache buster).

`--max-minutes` is checked **before each stage that has work to do**, so a run stops between stages, never in the middle of a
download, and prints `stopped before <month> <stage>`. Re-run the same command to continue; caches and finished months are kept.
A single stage is not split: the longest are the SCED download and the build itself, so keep a foreground chunk under 10
minutes by passing `--max-minutes 9` and, if a run is cut off by the tool, simply run it again. A fresh container has no
`data/raw/` cache: the monthly run downloads only the new month. A full rebuild from December 2025 needs all ten caches (about
35 minutes of downloads; the copies in the project files, `v8/disclosure/`, skip that).

`build_fleet` also needs the all-point real-time price cache for the month (`data/raw/RT15_ALLSP_<year>-<MM>`, the cache the price refresh makes;
it downloads it itself if missing), and reads the previous month's `fleet/<prev>.json` from `.data-live` for rank change, so months
are built oldest first (the step does). It does not read `prices/nodes/`. Nothing here edits `fleet/` by hand: a month's file is rewritten only by `build_fleet`, and `fleet/output/` keeps the latest
three months (older output files are dropped from the build, not from git history).

### Battery names and owners (every few months, not monthly)

The monthly build names a new battery only if `results/v8/fleet/resource_map.json` knows it; otherwise it shows the ERCOT code
until the map is rebuilt. To pick up new batteries (ERCOT publishes a new CDR twice a year and a GIS report monthly):

```bash
cp /mnt/project-files/v8/disclosure/*.parquet data/raw/   # the map reads every cached DAM and SCED month
python -m data.fetch_ercot_units                          # ERCOT substation list, CDR, co-located report, GIS history (about 3 min)
python -m scripts.build_resource_map                      # prints matched to EIA, named, with an owner
```

Then rebuild every fleet month oldest first (`build_fleet --month`), because a battery that gains an EIA unit gets its EIA
size and so a new opportunity. Review new links before publishing; a wrong one is fixed in `scripts/fleet_overrides.json`
(`match`, or `ercot` for a name with no EIA unit), always with a source. Method: `docs/v8-progress-8.md`.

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

## The weekly digest (V9)

Every Monday the site says what changed last week at each node (the Watch page, the Monday email, `digest/feed.xml`). The
digest is built from the price files already on `data-live`, so it needs `refresh_live` first (prices to Sunday) and nothing else:

```bash
python -m scripts.refresh_live                                   # prices to yesterday (Sunday on a Monday run)
rm -rf /tmp/digest-cache
python -m scripts.build_digest --data .data-live --cache-dir /tmp/digest-cache
```

What it does (about 100 s on 4 cores, benchmarked Dec 12, 2026): takes the newest complete Monday to Sunday week of the price
index; solves the daily 2 h battery LP for every location over the last 60 days and over the same calendar days of the month a year
earlier (`scripts.run_all_nodes.solve_range`, also `run_all_nodes --prices-dir ... --from D --to D`); writes
`digest/<Monday after the week>.json`, `digest/latest.json`, `digest/index.json`, `digest/feed.xml` and `digest/assets/<Monday>.json`
(the batteries seen, so next week's build can list what was added); moves `meta.json` `through.digest` to the Sunday. Rebuilding
the same week gives the same bytes. Check the printout: about 788 locations, about 775 with month to date and 30-day rank, and
`through.digest` equal to the Sunday that ended the week. Rebuild an older week with `--week-end YYYY-MM-DD` (a Sunday).

`assetsAdded` and `assetsChanged` compare `assets/batteries.json` with the snapshot of the previous digest, so they stay empty
until the monthly assets step has run between two digests (the file only changes on the monthly refresh).
Shapes and units are in the module docstring of `scripts/build_digest.py` and in the `fields` block of each digest file.
The feed entries link to `SITE_LINK` in that script (the Watch page of the newest version): change it when a newer version takes over.

## The scheduled task

GitHub scheduled workflows only run on `main`, and ERCOT often refuses GitHub runner addresses, so the schedule is a
Claude scheduled task in this project, not a workflow. Until V9 it was "Monthly data refresh" (the 3rd of each month, 04:17
Eastern). **From V9 it is weekly: every Monday at 05:00 Central** (cron `CRON_TZ=America/Chicago 0 5 * * 1`). A thread cannot edit
a stored task, so **this file is the authority**: the prompt says "follow docs/data-refresh.md", and the order below decides.

**Which Mondays also run the monthly steps.** The Monday that falls on the 3rd to the 9th of the month (exactly one a month) runs
the monthly steps (assets, Fleet scorecard, node runs and reports) before the digest. Every other Monday runs only the prices and
the digest. The monthly steps are the V7 and V8 sections above, in this order: assets (step 3 below), fleet (4), reports (5).

The weekly prompt (replaces the monthly one; the V8 monthly steps are kept as steps 3 to 5):

> Weekly data refresh for repository aashishyadav-312/ercot-battery-backtester (the Chargeline site). Follow
> docs/data-refresh.md on the newest vN branch (highest N, 9 or later). Do not ask for permission; pushing data-live and
> dispatching the deploy are pre-approved. Never send an email except through step 11, which sends only when
> the repository's docs/email.md records the user's yes (draft only until then).
>
> 1. git fetch origin; check out the newest vN branch; git fetch origin data-live; git worktree add .data-live data-live;
>    pip install -e ".[dev]". ERCOT_API_USERNAME, ERCOT_API_PASSWORD and ERCOT_API_SUBSCRIPTION_KEY are in the environment.
> 2. `python -m scripts.refresh_live`. Check that through.prices moved forward (to yesterday) and the location count did not drop
>    by more than a few.
> 3. Only if today is the 3rd to the 9th of the month: assets: python -m data.fetch_eia860m ; python -m data.fetch_queue ;
>    python -m scripts.build_assets --out-dir .data-live. If one fails, carry on and say so in the report.
> 4. Only if today is the 3rd to the 9th: Fleet scorecard: `python -m scripts.refresh_live --fleet-only --max-minutes 9`, in the
>    foreground, repeated until it prints "Fleet scorecard: up to date". If a month fails, carry on and say which and why.
> 5. Only if today is the 3rd to the 9th: `python -m scripts.build_reports --current-year` (about 40 minutes). Background
>    processes are killed between turns, so run it in the foreground in chunks under 10 minutes using --cache-dir (delete
>    that folder first because prices changed) and re-run the same command until it finishes.
> 6. Digest, every Monday: `rm -rf /tmp/digest-cache; python -m scripts.build_digest --data .data-live --cache-dir /tmp/digest-cache`
>    (about 2 minutes; if a chunk is cut off, run the same command again). Check it printed about 788 locations and that
>    meta.json through.digest is the Sunday that ended last week.
> 7. Congestion (V12), every Monday: `python -m scripts.refresh_live --congestion-only` (about 1 minute warm, 5 cold). If it fails,
>    carry on and say so.
> 8. Track record (V13), every Monday: `python -m scripts.refresh_live --track-only` (about 20 seconds when only the current
>    year moved). It solves the hub days that are new, publishes next month's range once, on the first run in a month
>    (so before that month begins; never rewritten), and scores every published month whose prices are complete. Check its
>    printout: "published:" names the month on the first run of a month and "nothing due" otherwise; `through.track` in
>    meta.json equals through.prices. If no run happened in a month, next month is simply not published (publishing after
>    the month began is refused); say so in the report.
> 9. Commit .data-live with message "Refresh live data through YYYY-MM-DD". If the push is rejected, fetch and merge
>    origin/data-live (keep all `through` keys in meta.json), then push to origin data-live. Never force-push.
> 10. Pushing data-live does not redeploy. Dispatch the deploy:
>    `gh api -X POST repos/aashishyadav-312/ercot-battery-backtester/actions/workflows/deploy.yml/dispatches -f ref=main`.
>    Wait about 5 minutes, then confirm https://aashishyadav-312.github.io/ercot-battery-backtester/data/meta.json shows the
>    new through.prices, through.digest and through.track (and through.fleet when a month was added), and that
>    .../data/digest/latest.json and .../data/track/index.json load.
>
> 11. The Monday email (V9 Step 3), after the deploy is confirmed: `python -m scripts.send_brief` makes (or refreshes) the week's
>    DRAFT in Buttondown. Read docs/email.md "Send approval": only when it says `Send approved: yes` run
>    `python -m scripts.send_brief --send --approved` instead. Report the draft or sent line it prints. If it exits 3 (no
>    Buttondown key) say so; do not retry.
>
> Notes: gh pr and GraphQL are blocked, use gh api. If ERCOT answers 403 or a secret is missing, stop and report; do not retry
> in a loop. Never push to main (the deploy dispatch is the only main action) and never force-push. Finish with a short
> report: the new "Data through" date, the digest week, the fleet months added, the track record line (month published,
> score rows added), how many nodes and reports changed, and anything that failed.

Later versions append their own commands to this file (V9 Step 3 email, V12 congestion, V13 scoring) and the task prompt is
updated to match.

## The congestion files (V12)

`congestion/` on `data-live` explains a node's premium: which binding transmission constraints go with it, how often they bind
each month, and which planned projects may relieve them. Built from the price files already on `data-live`, the ERCOT constraint
caches (`data/fetch_constraints.py`) and the monthly TPIT workbook (`data/fetch_tpit.py`). Run after the price refresh:

```bash
python -m scripts.refresh_live --congestion-only          # fetch constraints for the year, refresh TPIT, rebuild the newest year (about 5 min cold, 1 min warm)
python -m scripts.refresh_live --congestion --dry-run     # prints what it would do
```

Or the pieces: `python -m data.fetch_constraints --from 2026-01`, `python -m data.fetch_tpit`,
`python -m scripts.build_congestion --data .data-live --current-year` (all years: leave out `--current-year`; about 20 s with the
caches). Cold start in a fresh container: copy `/mnt/project-files/v12/constraints/*.parquet` into `data/raw/` first.

The TPIT step rewrites `results/v12/congestion/tpit_projects.json` in the checkout. The build reads that file, so
`congestion/projects.json` is fresh even if nobody commits the results file. If TPIT cannot be fetched the old list is used and the
printout says "TPIT projects were NOT refreshed". Check the printout: `through` equals the last full day, most nodes have an
association (2026: all 775), and `projects` is about a thousand with a few hundred matched by element.

## The track record (V13)

`track/` on `data-live` is the one place the site looks forward, and it says so: for each hub, duration (1, 2, 4 h) and strategy
(`pf` perfect foresight, `plan` day-ahead plan settled in real time) it publishes next month's P90 (downside), P50 and P10 (upside)
revenue range *before the month begins*, built from past years only, and scores it after the month. Method and tests:
`model/track.py`, `scripts/build_track.py`, `docs/v13-progress-1.md`.

```bash
python -m scripts.refresh_live --track-only            # the weekly step: daily revenue, publish when due, score, index, meta
python -m scripts.refresh_live --track-only --dry-run  # prints which month is due, writes nothing
python -m scripts.build_track --daily                  # only the hub daily revenue (about 75 s for five years on 4 cores)
python -m scripts.build_track --publish 2027-02        # by hand; refuses a month that has begun or a file that would change
python -m scripts.build_track --rebuild-check 2027-01  # rebuild a published month from the daily files and compare the bytes
```

- Files: `daily_<year>.json` (hub revenue per day), `<YYYY-MM>.json` (a published range, never changed), `scores.json` (one row per
  published cell once its month is over and at least 90% of its days solved; scored once), `backtest.json` (the method run for
  every month of 2025 and 2026 from data before each month, labelled as not published in advance), `index.json` (published
  months with a link to the commit history of each file, which is the "published before" proof).
- Publication rule: the first run in a month publishes next month if it has no file (the plan said the 25th, Step 1 the 22nd; the
  V13 review moved it to the first run, because the range reads only windows that end ten months or more before the month, so the
  bytes do not depend on the day, and one run a month is then enough, weekly task or monthly). A method that reads recent days,
  such as the proposal in `docs/v13-method-proposal.md`, would need a later day.
- **The track step only runs if the scheduled task runs it.** The stored "Monthly data refresh" prompt (Dec 12) lists steps 1 to 7
  of the old monthly run and has no track step: until the user pastes the weekly prompt above, or adds
  `python -m scripts.refresh_live --track-only` before its commit step, no month is published or scored.
- A published month is checked in Step 4 of the plan by rebuilding it: `--rebuild-check` must say "byte-identical".
- Never edit `track/` by hand. If the method has to change, publish the new method under a new file name for a later month; do
  not rewrite old ones.
