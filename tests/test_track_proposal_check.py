"""The proposal check must equal the published method when scaling is off, and its level factor must read recent days only."""

from datetime import date, timedelta

from model import track as T
from scripts.track_proposal_check import level, scaled_range


def _series(first: str, last: str, value) -> dict[str, float]:
    d, end, out = date.fromisoformat(first), date.fromisoformat(last), {}
    while d <= end:
        out[d.isoformat()] = value(d)
        d += timedelta(days=1)
    return out


def test_without_scaling_it_is_the_published_method():
    ser = _series("2022-01-01", "2025-12-31", lambda d: 1.0 + (d.toordinal() * 7919 % 13) / 5)
    for month in ("2025-03", "2025-07", "2025-12"):
        r = T.month_range(ser, month)
        assert scaled_range(ser, month, None) == [r["p90"], r["p50"], r["p10"]]


def test_level_compares_the_days_before_the_month_with_the_same_days_of_a_past_year():
    # revenue halves every year. For January 2026 the 90 days before are in late 2025 (1.0); for the 2023 window of a January they
    # are in late 2022 (8.0), so that year's window is scaled by 1/8
    ser = _series("2022-01-01", "2026-06-30", lambda d: 8.0 / 2 ** (d.year - 2022))
    assert abs(level(ser, "2026-01", 2023, 90) - 0.125) < 1e-9
    assert abs(level(ser, "2026-01", 2025, 90) - 0.5) < 1e-9
    # days on or after the month never enter: poisoning them changes nothing
    poisoned = {k: (1e9 if k >= "2026-01-01" else v) for k, v in ser.items()}
    assert level(poisoned, "2026-01", 2023, 90) == level(ser, "2026-01", 2023, 90)
    assert scaled_range(poisoned, "2026-01", 90) == scaled_range(ser, "2026-01", 90)
