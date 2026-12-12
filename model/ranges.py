"""The range: month-block resampling of past months (docs/PLAN_V7.md, "Definitions").

Python twin of web/src/v7/range/ranges.ts. Both draw from the same mulberry32 stream and add the same floats in the same
order, so a node shows one P50 on the map, in the report and in this module's output. P90 is the downside case (the 10th
percentile of resampled years), P50 the median, P10 the upside case (the 90th percentile).

mulberry32 is counter based (its state moves by a fixed step), so the whole stream is computed with numpy in one go.
"""

from __future__ import annotations

import math
from functools import lru_cache

import numpy as np

SEED = 20261212
DRAWS = 10_000
MIN_MULTI_MONTHS = 6  # months that need two or more years of history
_STEP = 0x6D2B79F5
_M32 = 0xFFFFFFFF


def mulberry32(seed: int):
    """The generator from the plan, one number in [0, 1) per call. Reference version (the batch version below is the fast one)."""
    a = seed & _M32

    def imul(x: int, y: int) -> int:
        return (x * y) & _M32

    def rand() -> float:
        nonlocal a
        a = (a + _STEP) & _M32
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & _M32) ^ t
        return (((t ^ (t >> 14)) & _M32)) / 4294967296

    return rand


@lru_cache(maxsize=4)
def stream(seed: int, count: int) -> np.ndarray:
    """The first `count` draws of mulberry32(seed) as float64, computed in one vector pass (read-only)."""
    k = np.arange(1, count + 1, dtype=np.uint64)
    a = (np.uint64(seed & _M32) + k * np.uint64(_STEP)) & np.uint64(_M32)  # state after k steps
    a = a.astype(np.uint32)
    with np.errstate(over="ignore"):
        t = (a ^ (a >> np.uint32(15))) * (a | np.uint32(1))
        t = ((t + (t ^ (t >> np.uint32(7))) * (t | np.uint32(61))) ^ t).astype(np.uint32)
        out = (t ^ (t >> np.uint32(14))).astype(np.float64) / 4294967296
    out.setflags(write=False)
    return out


def _round2(v: float) -> float:
    return math.floor(v * 100 + 0.5) / 100  # JavaScript's Math.round(v * 100) / 100


def month_block_range(values: dict, n: int = DRAWS, seed: int = SEED) -> dict | None:
    """Range of a year's total from monthly $/kW values.

    `values` maps a year to its 12 monthly values (None where the month is not complete). Returns
    {"p90", "p50", "p10", "years", "months"} (2 decimals), or None when some calendar month has no year at all or
    fewer than six months have two or more years ("not enough history").
    `months` counts the complete month-years used, `years` the years with at least one.
    """
    years = sorted(int(y) for y in values)
    row = {int(y): values[y] if y in values else values[str(y)] for y in years}
    by = [[y for y in years if row[y][m] is not None and math.isfinite(row[y][m])] for m in range(12)]
    if any(len(p) == 0 for p in by):
        return None
    if sum(len(p) >= 2 for p in by) < MIN_MULTI_MONTHS:
        return None
    r = stream(seed, n * 12).reshape(n, 12)
    totals = np.zeros(n, dtype=np.float64)
    for m in range(12):
        pool = np.array([row[y][m] for y in by[m]], dtype=np.float64)
        totals = totals + pool[np.floor(r[:, m] * len(pool)).astype(np.int64)]
    totals.sort()

    def q(p: float) -> float:
        return float(totals[math.ceil(p * n) - 1])

    used = sorted({y for p in by for y in p})
    return {"p90": _round2(q(0.1)), "p50": _round2(q(0.5)), "p10": _round2(q(0.9)), "years": used, "months": sum(len(p) for p in by)}
