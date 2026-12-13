# Proposal: scale the track-record range to recent revenue (not applied)

*V13 final review, Dec 13, 2026. Nothing here changes a published file or the method the weekly step runs. If the user agrees,
the revised method publishes under a new file name for a later month (below), and every month already published stays as it is.*

## The problem

The published method (`model/track.py`) draws next month from the same calendar window in every earlier year on file (2022 on).
Hub battery revenue has fallen year after year: 2 h perfect-foresight revenue at the five hubs was $166 to $192/kW in 2023 and
$29 to $40/kW in 2026 (Jan 1 to Dec 10), about a fifth. A range drawn from all past years therefore sits too high. The backtest
(Jan 2025 to Nov 2026, 690 hub results, data before each month only) says so:

| | Inside P90 to P10 | Below P90 | Above P10 | 1 h | 2 h | 4 h | 2025 | 2026 |
|---|---|---|---|---|---|---|---|---|
| Published method | 62.5% | 37.5% | 0.0% | 49.6% | 60.9% | 77.0% | 77.5% | 46.1% |

Every miss is a shortfall, and it gets worse as the history ages (2026 is worse than 2025). Widening the range would not fix it:
the ranges are already wide (median P10 is 5.4 times P90). They are centred too high.

## The proposal

Keep everything (windows, 7-day blocks, seed, 10,000 draws, nearest-rank percentiles, scoring), but scale each past year's
window by a level factor before drawing from it:

> factor for past year Y = revenue in the 90 days before the month / revenue in the same 90 calendar days before the month's
> window in year Y

So 2023's January window is scaled by (Oct to Dec 2026 revenue) / (Oct to Dec 2022 revenue). The shape of each past year (its
spikes, quiet weeks, weather) is kept; its level is brought to where revenue has been lately. It still uses only days before the
month, and it is still history only: no price model, no fleet forecast. It is one new number (90 days) and one new rule.

## Backtest of the proposal (same months, same scoring)

| Level window | Inside | Below P90 | Above P10 | 1 h | 2 h | 4 h | 2025 | 2026 | Mean pinball, $/kW |
|---|---|---|---|---|---|---|---|---|---|
| none (published) | 62.5% | 37.5% | 0.0% | 49.6% | 60.9% | 77.0% | 77.5% | 46.1% | 3.26 |
| 30 days | 82.0% | 9.0% | 9.0% | 83.0% | 81.7% | 81.3% | 88.1% | 75.4% | 1.45 |
| 60 days | 82.6% | 9.6% | 7.8% | 82.6% | 83.5% | 81.7% | 89.7% | 74.9% | 1.44 |
| **90 days (proposed)** | **82.3%** | **7.5%** | **10.1%** | **83.0%** | **82.2%** | **81.7%** | **86.1%** | **78.2%** | **1.57** |
| 120 days | 81.2% | 7.5% | 11.3% | 82.2% | 80.0% | 81.3% | 86.4% | 75.4% | 1.72 |
| 180 days | 72.3% | 8.8% | 18.8% | 73.0% | 72.6% | 71.3% | 79.7% | 64.2% | 1.90 |

Misses become balanced (7.5% below, 10.1% above, against about 10% each by design), every length is near 80%, and the pinball
loss halves. The result holds for any window from 30 to 120 days, so 90 is not a knife-edge pick. Reproduce with
`python -m scripts.track_proposal_check --out .data-live` (writes nothing; `tests/test_track_proposal_check.py` checks that it
equals the published method when scaling is off and that no day on or after the month enters).

**Read these numbers with care.** The proposal was designed after seeing this backtest, so 82% is an in-sample figure and will
likely be lower on months not yet seen. 90 days was the first window tried and the others were run only to check sensitivity,
but the idea itself came from the misses. Only months published in advance can show whether it holds.

## How it would go live, if the user agrees

1. Add the level factor to `model/track.py` as a second method (`method.id = "level90"`), leaving the current one untouched.
2. Publish under a new name, `track/<YYYY-MM>.level90.json`, starting with the next month not yet published. Keep publishing the
   current method beside it, so the two are scored on the same months; never rewrite a published file.
3. Because the factor reads the last 90 days, publish late in the month (the 22nd or after, as Step 1 had it), not on the first
   run of the month; the current method can stay on the first run.
4. The page shows both records side by side, labelled, with the proposal's backtest marked as designed after the fact.

Until then the page shows the current method's record as it is, with a warning beside next month's range.
