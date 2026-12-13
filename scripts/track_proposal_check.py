"""Score a proposed revision of the V13 range method on the same backtest months, without publishing anything.

The published method (`model.track.month_range`) draws 7-day blocks from the same calendar window in every earlier year. The
proposal in docs/v13-method-proposal.md keeps that, but first scales each past year's window by how the last N days before the
month compare with the same N calendar days of that past year (a level adjustment). Everything else is the same: windows,
blocks, seed, draws, nearest-rank percentiles, scoring.

    python -m scripts.track_proposal_check --out .data-live            # published method and the proposal, 30/60/90/120/180 days

Writes nothing. The numbers are in-sample: the proposal was chosen after seeing this backtest, so only months published in
advance can show whether it holds.
"""

from __future__ import annotations

import argparse
import calendar
import math
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from model import track as T
from model.ranges import stream
from scripts.build_track import BACKTEST_FROM, load_series


def _same_day(d: date, year: int) -> date:
    try:
        return d.replace(year=year)
    except ValueError:  # Feb 29
        return d.replace(year=year, day=28)


def level(series: dict[str, float], month: str, past_year: int, days: int) -> float | None:
    """Revenue in the `days` days before `month` over the same calendar days `past_year` years earlier; None if that is not positive."""
    first = T.month_start(month)
    now = then = 0.0
    for i in range(1, days + 1):
        d = first - timedelta(days=i)
        a, b = series.get(d.isoformat()), series.get(_same_day(d, d.year - (first.year - past_year)).isoformat())
        if a is not None and b is not None:
            now, then = now + a, then + b
    return now / then if then > 0 else None


def scaled_range(series: dict[str, float], month: str, days: int | None, n: int = T.DRAWS) -> list[float] | None:
    """[p90, p50, p10] for `month`. days=None is the published method; otherwise each past year's window is scaled by `level`."""
    first = T.month_start(month)
    rows, years = [], []
    for ay in range(min(int(d[:4]) for d in series), first.year):
        f = 1.0 if days is None else level(series, month, ay, days)
        if f is None:
            continue
        start = date(ay, first.month, 1) - timedelta(days=T.PAD)
        end = date(ay, first.month, calendar.monthrange(ay, first.month)[1]) + timedelta(days=T.PAD)
        d, found = start, False
        while d + timedelta(days=T.BLOCK - 1) <= end:
            vals = [series.get((d + timedelta(days=i)).isoformat()) for i in range(T.BLOCK)]
            if d + timedelta(days=T.BLOCK - 1) < first and all(v is not None and math.isfinite(v) for v in vals):
                rows.append(np.cumsum(np.array(vals, dtype=np.float64) * f))
                found = True
            d += timedelta(days=1)
        if found:
            years.append(ay)
    if len(years) < T.MIN_YEARS:
        return None
    cum, total_days = np.array(rows), T.month_days(month)
    nb = math.ceil(total_days / T.BLOCK)
    last = total_days - T.BLOCK * (nb - 1)
    idx = np.floor(stream(T.seed_of(month), n * nb).reshape(n, nb) * len(cum)).astype(np.int64)
    totals = sum(cum[idx[:, b], T.BLOCK - 1] for b in range(nb - 1)) + cum[idx[:, nb - 1], last - 1]
    totals.sort()
    return [T.round2(float(totals[math.ceil(p * n) - 1])) for p in (0.1, 0.5, 0.9)]


def backtest(series: dict, through: str, days: int | None) -> dict:
    cells = []
    for month in T.months_between(BACKTEST_FROM, through[:7]):
        if T.month_end(month).isoformat() > through:
            break
        for (hub, dur, s), ser in sorted(series.items()):
            rng, tot = scaled_range(ser, month, days), T.month_total(ser, month)
            if rng is None or not tot["complete"]:
                continue
            cells.append({"month": month, "hub": hub, "dur": dur, "strategy": s, **T.score_cell(tot["actual"], rng)})
    out = T.summarize(cells)
    out["byYear"] = {y: T.summarize([c for c in cells if c["month"].startswith(y)])["overall"] for y in sorted({c["month"][:4] for c in cells})}
    out["pinball"] = float(np.mean([c["pinball90"] + c["pinball50"] + c["pinball10"] for c in cells])) if cells else None
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=Path(".data-live"))
    ap.add_argument("--days", type=int, nargs="*", default=[30, 60, 90, 120, 180])
    args = ap.parse_args()
    series, through = load_series(args.out)
    for days in [None, *args.days]:
        s = backtest(series, through, days)
        o, d, y = s["overall"], s["byDur"], s["byYear"]
        name = "published method" if days is None else f"scaled to last {days} days"
        print(f"{name:26s} n={o['n']} inside={o['hitRate']:.1%} below={o['belowRate']:.1%} above={o['aboveRate']:.1%} "
              f"1h={d['1']['hitRate']:.1%} 2h={d['2']['hitRate']:.1%} 4h={d['4']['hitRate']:.1%} "
              + " ".join(f"{k}={v['hitRate']:.1%}" for k, v in y.items()) + f" pinball={s['pinball']:.2f}")


if __name__ == "__main__":
    main()
