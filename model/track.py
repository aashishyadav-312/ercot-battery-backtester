"""Next month's range, built from history only, and its score (docs/PLAN_V13.md, "Shared contracts").

For a hub, a duration and a strategy, the range for month M uses the daily revenue ($/kW per day) the same calendar month had
in every earlier year on file, plus 15 days either side. It builds N = 10,000 synthetic months: M's days are filled with
blocks of 7 consecutive days, each block drawn uniformly from every 7-day run inside those windows (the last block is cut to
fit). The days of a block are summed, the blocks added. P90 is the downside case (the 10th percentile of the synthetic months),
P50 the median, P10 the upside case (the 90th percentile), nearest rank as in model.ranges. There is no fleet growth and no price
model: the range says what past years' weather, gas and outages would add up to in this month.

Only days before M's first day can enter: the windows are anchored in years before M's year, so every day they hold is earlier
than M (and `month_range` also drops any day on or after M's first day, so a caller's later data cannot leak in).

The draws are mulberry32 (`model.ranges.stream`), seed = the month as YYYYMM, so the same history always gives the same bytes.

Scoring: the actual is the month's sum of the same daily revenue; `inside` is P90 <= actual <= P10, `below` is actual < P90,
`above` is actual > P10, all on the 2-decimal numbers a reader sees. `pinball{N}` is the pinball (quantile) loss of the P{N}
value at the level it stands for: P90 is the 0.1 quantile, P50 the 0.5, P10 the 0.9 quantile.
"""

from __future__ import annotations

import calendar
import math
from datetime import date, timedelta

import numpy as np

from model.ranges import stream

DRAWS = 10_000
BLOCK = 7  # days per block
PAD = 15  # days either side of the month in each past year
MIN_YEARS = 2  # past years that must hold at least one full 7-day run
MIN_DAYS_SHARE = 0.9  # a month is scored when at least this share of its days solved
HUBS = ("HB_HOUSTON", "HB_NORTH", "HB_PAN", "HB_SOUTH", "HB_WEST")
DURATIONS = (1, 2, 4)
STRATEGIES = ("pf", "plan")  # perfect foresight; day-ahead plan settled in real time
# P-label -> the quantile level that value stands for (P90 is the downside case)
TAU = {"90": 0.1, "50": 0.5, "10": 0.9}


def round2(v: float) -> float:
    return math.floor(v * 100 + 0.5) / 100


def month_start(month: str) -> date:
    y, m = month.split("-")
    return date(int(y), int(m), 1)


def month_days(month: str) -> int:
    d = month_start(month)
    return calendar.monthrange(d.year, d.month)[1]


def month_end(month: str) -> date:
    d = month_start(month)
    return date(d.year, d.month, month_days(month))


def next_month(month: str) -> str:
    d = month_start(month)
    return f"{d.year + (d.month == 12)}-{d.month % 12 + 1:02d}"


def months_between(first: str, last: str) -> list[str]:
    out, m = [], first
    while m <= last:
        out.append(m)
        m = next_month(m)
    return out


def seed_of(month: str) -> int:
    return int(month.replace("-", ""))


def _iso(d: date) -> str:
    return d.isoformat()


def _runs(series: dict[str, float], month: str) -> tuple[np.ndarray, list[int]]:
    """Cumulative sums of every 7-day run in the windows: rows of 7 (the sum of the first k days, k = 1..7), and the years used.

    A run needs all 7 days on file and finite, and must lie inside one past year's window. Days on or after the month's
    first day are never used.
    """
    first = month_start(month)
    if not series:
        return np.zeros((0, BLOCK)), []
    first_year = min(int(d[:4]) for d in series)
    rows, years = [], []
    for ay in range(first_year, first.year):
        start = date(ay, first.month, 1) - timedelta(days=PAD)
        end = date(ay, first.month, calendar.monthrange(ay, first.month)[1]) + timedelta(days=PAD)
        d, found = start, False
        while d + timedelta(days=BLOCK - 1) <= end:
            vals = [series.get(_iso(d + timedelta(days=i))) for i in range(BLOCK)]
            if d + timedelta(days=BLOCK - 1) < first and all(v is not None and math.isfinite(v) for v in vals):
                rows.append(np.cumsum(np.array(vals, dtype=np.float64)))
                found = True
            d += timedelta(days=1)
        if found:
            years.append(ay)
    return (np.array(rows) if rows else np.zeros((0, BLOCK))), years


def month_range(series: dict[str, float], month: str, n: int = DRAWS) -> dict | None:
    """{"p90", "p50", "p10", "years", "runs"} for `month` (YYYY-MM) from `series` ({ISO date: $/kW}), or None when fewer
    than MIN_YEARS past years hold a full 7-day run."""
    cum, years = _runs(series, month)
    if len(years) < MIN_YEARS:
        return None
    days = month_days(month)
    nb = math.ceil(days / BLOCK)
    last = days - BLOCK * (nb - 1)  # days of the last block (1..7)
    idx = np.floor(stream(seed_of(month), n * nb).reshape(n, nb) * len(cum)).astype(np.int64)
    totals = np.zeros(n, dtype=np.float64)
    for b in range(nb - 1):
        totals = totals + cum[idx[:, b], BLOCK - 1]
    totals = totals + cum[idx[:, nb - 1], last - 1]
    totals.sort()

    def q(p: float) -> float:
        return float(totals[math.ceil(p * n) - 1])

    return {"p90": round2(q(0.1)), "p50": round2(q(0.5)), "p10": round2(q(0.9)), "years": years, "runs": int(len(cum))}


def month_total(series: dict[str, float], month: str) -> dict:
    """{"actual", "days", "solved", "complete"}: the month's revenue, $/kW. A month with fewer than all days solved is scaled to
    its full length (actual * days / solved) and is `complete` only when at least MIN_DAYS_SHARE of the days solved."""
    first, days = month_start(month), month_days(month)
    vals = [series.get(_iso(first + timedelta(days=i))) for i in range(days)]
    got = [v for v in vals if v is not None and math.isfinite(v)]
    total = float(np.sum(np.array(got, dtype=np.float64))) if got else 0.0
    solved = len(got)
    actual = round2(total * days / solved) if solved else None
    return {"actual": actual, "days": days, "solved": solved, "complete": solved >= MIN_DAYS_SHARE * days}


def pinball(actual: float, q: float, tau: float) -> float:
    """Pinball (quantile) loss of the prediction q for the level tau: tau * (y - q) if y >= q, else (1 - tau) * (q - y)."""
    d = actual - q
    return tau * d if d >= 0 else (tau - 1.0) * d


def score_cell(actual: float, rng: list[float]) -> dict:
    """Score one published range [p90, p50, p10] against the actual (all $/kW)."""
    p90, p50, p10 = rng
    return {
        "actual": actual,
        "inside": bool(p90 <= actual <= p10),
        "below": bool(actual < p90),
        "above": bool(actual > p10),
        "pinball10": round(pinball(actual, p10, TAU["10"]), 4),
        "pinball50": round(pinball(actual, p50, TAU["50"]), 4),
        "pinball90": round(pinball(actual, p90, TAU["90"]), 4),
    }


def summarize(cells: list[dict]) -> dict:
    """Hit rates of scored cells (each has dur, strategy, inside, below, above): overall, by duration and by strategy."""

    def tally(rows: list[dict]) -> dict:
        n = len(rows)
        k = {key: sum(bool(r[key]) for r in rows) for key in ("inside", "below", "above")}
        return {"n": n, **k, "hitRate": round(k["inside"] / n, 4) if n else None,
                "belowRate": round(k["below"] / n, 4) if n else None, "aboveRate": round(k["above"] / n, 4) if n else None}

    out = {"overall": tally(cells), "byDur": {}, "byStrategy": {}}
    for dur in DURATIONS:
        rows = [c for c in cells if int(c["dur"]) == dur]
        if rows:
            out["byDur"][str(dur)] = tally(rows)
    for s in STRATEGIES:
        rows = [c for c in cells if c["strategy"] == s]
        if rows:
            out["byStrategy"][s] = tally(rows)
    return out
