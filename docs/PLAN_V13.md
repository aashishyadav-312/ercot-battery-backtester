# Chargeline v13: next month's range, scored in public

*Plan written Dec 12, 2026. Step 0 saves it as `docs/PLAN_V13.md` on branch `v13`. Read `docs/PLAN_RULES.md` first.
Starts after v12's final review is live.*

**Goal.** Earn the right to talk about the future. Before each month starts, publish a P90 / P50 / P10 range of next
month's battery revenue at each hub, built only from history, and after the month ends, score it in public. A visible
track record is the only thing that would make a free forward number credible to experienced people.

**Who it is for.** Everyone who uses the site, as a trust builder; lenders and investors who ask "how was this
calibrated?". Source: customer discovery, ranked idea 6, and "Earn trust before forecasting".

**This is the one place the site looks forward.** Rule 4 in `PLAN_RULES.md` makes an exception for it. The page calls it
"Next month's range from history, scored after the fact", shows the method in three lines, and shows every miss.

**What a visitor can do after v13**

1. Open Market > Track record (`#/market/track`): next month's range for each hub at 1, 2 and 4 h (plan and perfect
   foresight), published before the month began, with a link to the commit that published it.
2. See every past month: the range as a bar and the actual result as a dot, revealed month by month.
3. Read the hit rate: how often the actual fell inside P90 to P10 (target about 80%), below P90, and above P10.

**What goes away**

| Removed | Why | Where its value lives now |
|---|---|---|
| Market > Trends "Before and after RTC+B" chart | A full year after RTC+B is on file; every time chart marks the date | The RTC+B marker on report, Fleet and Track record charts; Help > Method keeps one paragraph |
| Trends as its own view, if only "Revenue by year at the five hubs" is left | One chart is not a view | The chart moves to the top of Track record ("How past years compare") |

---

## How to run this plan

| Wave | Step | What | Branch | Rough time |
|---|---|---|---|---|
| 0 | 0 | Foundation: `v13` from `v12`, baseline | `v13-0-foundation` | 30 min |
| 1 | 1 | Range builder and scorer (Python), first publication | `v13-1-track` | 2 h |
| 1 | 3 | Removals | `v13-3-remove` | 45 min |
| 2 | 2 | Track record view | `v13-2-ui` | 90 min |
| 3 | 4 | Final review (Opus) | `v13-4-review` | 60 to 90 min |

---

## Shared contracts

**Range for month M (exact; `model/track.py`).** For a hub, duration and strategy: take daily revenue for every day in
calendar month M's window (M's days plus 15 days either side) in every year on file before M. Build N = 10,000 synthetic
months with the v7 PRNG (mulberry32, seed = `YYYYMM` of M): fill M's day count with blocks of 7 consecutive days, each
block drawn uniformly from all 7-day runs inside the windows (the last block truncated). Sum the days. P90 (downside) =
10th percentile, P50, P10 (upside) = 90th percentile, nearest rank as in v7. No fleet growth or price model: history only,
said on the page.

**Publication.** The weekly task (v9) checks on the 25th or the first run after it: if M+1 has no file, build and publish
`track/<YYYY-MM>.json` (`{ month, published, method, hubs: { HB_X: { "1": { pf: [3], plan: [3] }, "2": {}, "4": {} } } }`)
and commit it to `data-live` before M+1 starts. A published month file is never changed. The page links the commit.

**Score.** After M ends and its prices are complete: `track/scores.json` gains `{ month, hub, dur, strategy, actual,
inside, below, above, pinball10, pinball50, pinball90 }` for every published cell. Hit rate = inside / all, by duration and
overall. Months with an incomplete price file are scored when complete and marked late.

**Backtest seed.** To start with a track record rather than an empty page, also build ranges for every month of 2025 and
2026 using only data before each month, and score them, stored separately as `track/backtest.json` and labelled
"Backtest of the method, not published in advance". Live publications start with the first month after v13 goes live.

---

## File ownership

| Step | Owns |
|---|---|
| 0 | `docs/v13-baseline.md`, `docs/PLAN_V13.md` |
| 1 | `model/track.py`, `scripts/build_track.py`, their tests, `track/` on `data-live`, the refresh script hook, `docs/data-refresh.md` |
| 2 | `web/src/v13/` |
| 3 | `web/src/v6/markets/Trends*` (removals and move), `web/src/shell/route.ts`, `web/src/App.tsx` |
| 4 | everything |

---

## Step 0: foundation

Create `v13` from `origin/v12`; save this plan; baseline; add v13 to `docs/PLAN_INDEX.md`; confirm `/v13/` serves it.

## Step 1: builder, scorer, first publication

1. `model/track.py` exactly as above, with tests: determinism by seed, block truncation, a synthetic history where the
   answer is known, scoring and pinball loss on hand-checked numbers.
2. Daily revenue for hubs: reuse the v7 runs (add per-day output for hubs if the run files lack it; hubs only, small).
3. `scripts/build_track.py --publish YYYY-MM`, `--score YYYY-MM`, `--backtest`. Run the backtest, then publish next month.
4. Hook into `scripts/refresh_live.py` and update `docs/data-refresh.md` and the scheduled task prompt; tell the
   coordinator the new prompt in your final message.

## Step 2: Track record view

At `#/market/track`:

1. Next month: a range chart per hub (P90 to P10 whisker, P50 point) for the chosen duration and strategy; "Published
   <date>" with the commit link; the three-line method.
2. Past months: bars for the range and dots for the actual, revealed one month at a time on first view (reduced motion:
   drawn at once), misses in the down colour; separate styling for backtest months.
3. Tiles: hit rate inside P90 to P10, share below P90, share above P10, months scored; a one-line reading of whether the
   ranges have been too narrow or too wide.
4. "How past years compare" (the moved hub revenue by year chart).

## Step 3: removals

Remove the RTC+B before and after chart; move the remaining Trends chart into Track record; redirect `#/market/trends`
to `#/market/track`. Keep the RTC+B marker everywhere else.

## Step 4: final review (Opus 5.5, high or extra high)

Follow "The final review step" in `docs/PLAN_RULES.md`. Also: rebuild one published month from the commit and confirm the
file is byte-identical; check the backtest uses no data from the month it scores (look-ahead test); read the page for any
claim stronger than the track record supports.
