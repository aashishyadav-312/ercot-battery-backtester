# Chargeline v13 release notes

v13 is the one place the site looks ahead, and it earns that by keeping score in public. Before each month begins it publishes a
P90 (downside), P50 and P10 (upside) range of what a 1, 2 or 4-hour battery could earn at each of the five hubs, built only from
past years. After the month ends it scores the range against what the battery actually earned, and every miss stays on the page.

See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v13/#/market/track (the bare link still opens `/v6/`; `/v7/`
to `/v12/` are unchanged). Branch `v13`. `/v13/` shows the Preview pill and `noindex`, like the other previews.

## New

- **Market > Track record** (`#/market/track`): next month's range for each hub as a bar from P90 to P10 with the P50 marked, for
  the chosen length (1, 2, 4 h) and strategy (perfect foresight or the day-ahead plan); "Published <date>, before the month began,
  and never changed" with a link to the file's commit history; the method in three lines.
- **Hit-rate tiles**: inside P90 to P10, below P90, above P10, months scored, and one line on how the ranges have held. Months
  published in advance and the backtest are never mixed.
- **Every past month**: the range as a bar and the actual as a dot (green inside, a triangle outside), revealed one month at a
  time (Replay; all at once with reduced motion), backtest months pale and dashed, RTC+B marked.
- **How past years compare**: the hub revenue-by-year chart, moved from Trends.
- **First publication**: January 2027, published Dec 13, 2026 on `data-live` (`track/2027-01.json`). **Backtest**: every month from
  January 2025 to November 2026 rebuilt from data before each month, labelled "Backtest of the method, not published in advance".
- Data: `track/` on `data-live` (daily hub revenue 2022 to 2026, published months, `scores.json`, `backtest.json`, `index.json`).
  The refresh step is `python -m scripts.refresh_live --track-only`. Help > Method has a "Track record: next month's range" part.

## The record so far, plainly

The backtest held **62.5%** of results inside P90 to P10 against a target of about 80% (1 h 49.6%, 2 h 60.9%, 4 h 77.0%).
**Every miss fell below P90; none rose above P10.** Hub revenue in 2026 was about a fifth of 2023's, so ranges drawn from all
past years sit too high. The method was not tuned to hide this. The page says it in the tiles and, since this review, in a
warning beside next month's range ("This method has run high ... read P90 as optimistic, not as a floor"), which reads the
months published in advance once any are scored. A revised method is proposed, not applied: `docs/v13-method-proposal.md`.

## Moved or removed

| Removed or moved | Old address | Now |
|---|---|---|
| Market > Trends (the view) | `#/market/trends`, `#/markets/trends` | `#/market/track`, query kept |
| "Before and after RTC+B" chart | | Removed; RTC+B is marked on report, Fleet and Track record charts, and Help > Method keeps the paragraph |
| "Revenue by year at the five hubs" | Trends | Track record, "How past years compare" |
| Old Findings and Research addresses | `#/learn/findings`, `#/learn/research`, `#/research`, `#/research/<any>` | `#/market/track` |

## Final review (Step 4) fixes

- **Warning beside the range.** The page put next month's range first and the 62% record below the fold. A yellow note now sits
  under the range whenever the record (published months once scored, the backtest until then) is more than 5 points under target,
  and names the side the misses fell on. It disappears on its own when the record is about right.
- **"Too narrow" was the wrong reading.** The line under the tiles said "Too narrow so far ... too high as well". The ranges are
  wide (median P10 is 5.4 times P90); they are too high. When misses fall mostly on one side it now says the ranges "have sat too
  high" (or too low), and says "too narrow" only when misses fall on both sides.
- **Publication day.** Step 1 published next month from the 22nd. The stored scheduled task runs on the 3rd, so it would never have
  been due. The current method reads only windows that end ten months or more before the month, so the bytes do not depend on the
  day: the first refresh run of any month now publishes next month. More lead time, and one run a month is enough.
- **"How past years compare"** linked "Finding N" to `#/learn/findings`, which v13 redirects back to this same page. The link is
  gone. Its note now says where the year to date stops ("2026 ... runs through Oct 24, 2026") and that these hub runs are refreshed
  less often than the rest of the site, since the header says Data through Dec 10.
- Help > Method: new "Track record: next month's range" part (range, publication, score, backtest, including that it ran high).

## Checks

- **Byte-identical rebuild.** `track/2027-01.json` rebuilt from the daily files of its own `data-live` commit (7b846c5) with
  `--rebuild-check`: byte-identical. The published file is unchanged since that commit.
- **Look-ahead.** Independently of the unit tests: for all 690 backtest cells, every day on or after the month was set to $1e9
  (and, separately, removed). 0 of 690 ranges changed. January 2027 also rebuilds the same from data before Dec 14, 2026.
  Each day is solved on its own starting empty, so no later price enters a day's revenue either.
- **Numbers between screens.** The track's daily files agree with the hub runs for 2024 and 2025 (for example Houston 2 h 2025:
  $40.1/kW both). 2026 differs because "How past years compare" stops at Oct 24 and is annualized (now stated on the chart).
- **Walk**: `/v13/#/market/track` and Help > Method at 1280 and 360 px, light and dark: no sideways overflow, no console errors,
  the warning shows in all four. Every old address in the table lands on `#/market/track` (query kept). Home loads no track,
  price or solver files.
- Gates: `npm test` 1,574 pass (1,571 before the review), `pytest` 324 pass (322 before), `tsc` clean. Main chunk 1,238.07 kB (Step 2:
  1,235.70 kB; the difference is the new Method text). Track record is its own lazy chunk (22.9 kB).

## Known gaps

- **Nothing publishes or scores until the scheduled task runs the track step.** The stored task is still "Monthly data refresh"
  (Dec 12 prompt, steps 1 to 7) and has no track step. The user either pastes the weekly prompt from `docs/data-refresh.md`, or
  adds `python -m scripts.refresh_live --track-only` before the commit step of the monthly one. Without it, February 2027 is not
  published and January 2027 is never scored.
- No month published in advance has been scored yet. January 2027 can be scored in early February 2027; until then the page shows
  only the backtest (labelled) and says so. The scored-published path is covered by tests with made-up rows only.
- Five hubs only, not nodes. "The commit link" is the file's commit history on `data-live`, since a file cannot hold its own hash.
- The backtest's 62.5% is the method's honest record. A level-scaled revision backtests at 82.3% (in-sample) and awaits the
  user's decision: `docs/v13-method-proposal.md`.
- `web/src/data/research.ts` still holds about 15 exports nothing uses (Findings-page helpers, dead since before v13). Left for a
  later clean-up so this review stays on v13.
