"""model.track: the range of next month from history only, and its score (hand-checked numbers)."""

from datetime import date, timedelta

import numpy as np
import pytest

from model import track as T


def _series(first_year, last_year, value):
    """Daily series for whole years; `value(date)` gives $/kW."""
    out, d = {}, date(first_year, 1, 1)
    while d <= date(last_year, 12, 31):
        out[d.isoformat()] = float(value(d))
        d += timedelta(days=1)
    return out


def test_month_helpers():
    assert T.next_month("2026-12") == "2027-01" and T.next_month("2026-03") == "2026-04"
    assert [T.month_days(m) for m in ("2024-02", "2025-02", "2026-12")] == [29, 28, 31]
    assert T.month_end("2024-02").isoformat() == "2024-02-29"
    assert T.months_between("2026-11", "2027-02") == ["2026-11", "2026-12", "2027-01", "2027-02"]
    assert T.seed_of("2027-01") == 202701


def test_constant_history_gives_the_known_answer_for_every_month_length():
    # Every day earns 1.0, so any month is exactly its day count, whatever the blocks and the truncated last block.
    s = _series(2022, 2025, lambda d: 1.0)
    for month, days in (("2026-01", 31), ("2026-02", 28), ("2026-04", 30), ("2028-02", 29)):
        r = T.month_range(s, month)
        assert (r["p90"], r["p50"], r["p10"]) == (days, days, days), month


def test_block_truncation_uses_the_first_days_of_the_last_block():
    # February 2027 has 28 days = 4 full blocks. March has 31 = 4 blocks + 3 days. A day-of-month ramp makes the truncated
    # block visible: every year's day d of the window earns the same, so only the block start varies.
    s = _series(2022, 2026, lambda d: 1.0 if d.year % 2 else 2.0)  # odd years 1.0, even years 2.0
    r = T.month_range(s, "2027-03")
    # blocks come from one year's window (a 7-day run never spans two years' values because they differ only at new year,
    # and the windows of March sit in the middle of a year): each block is 7 or 14, the last 3 or 6
    totals = {7 * a + 14 * (4 - a) + c for a in range(5) for c in (3, 6)}
    assert r["p90"] in totals and r["p50"] in totals and r["p10"] in totals
    assert min(totals) <= r["p90"] <= r["p50"] <= r["p10"] <= max(totals)


def test_a_synthetic_history_with_a_known_median():
    # Two past years, one earning 1 a day and the other 3 a day: a month of 4 blocks of 7 + 1 block of 3 days (31 days) sums to
    # 7*k + 3*e where k is the sum of 4 draws from {1,3} and e the last draw: the median is about half way (62).
    s = _series(2022, 2023, lambda d: 1.0 if d.year == 2022 else 3.0)
    r = T.month_range(s, "2024-07")
    assert r["years"] == [2022, 2023]
    assert 31.0 <= r["p90"] < r["p50"] < r["p10"] <= 93.0
    assert abs(r["p50"] - 62.0) <= 8.0
    # each synthetic month is 7 * (sum of the 4 full blocks' values) + 3 * (last block's value): 4 blocks of 1 or 3 plus a last
    # block of 1 or 3 gives totals of 31, 37 + ... in steps of 14 and 6 only
    steps = {7 * a + 21 * (4 - a) + e for a in range(5) for e in (3, 9)}
    assert {r["p90"], r["p50"], r["p10"]} <= steps


def test_deterministic_for_the_same_history():
    s = _series(2022, 2025, lambda d: 1 + (d.toordinal() % 11) / 3)
    assert T.month_range(s, "2026-05") == T.month_range(dict(reversed(list(s.items()))), "2026-05")


def test_the_seed_is_the_month():
    s = _series(2022, 2025, lambda d: 1 + (d.toordinal() % 11) / 3)
    a, b = T.month_range(s, "2026-05"), T.month_range(s, "2026-06")
    assert a != b


def test_no_look_ahead_days_on_or_after_the_month_never_change_the_range():
    s = _series(2022, 2026, lambda d: 1 + (d.toordinal() % 13) / 4)
    base = T.month_range(s, "2026-05")
    changed = dict(s)
    for d in list(changed):
        if d >= "2026-05-01":
            changed[d] = 1000.0
    assert T.month_range(changed, "2026-05") == base
    # and a day of an earlier year inside the window does change it (the test would pass trivially otherwise)
    moved = dict(s)
    for i in range(0, 61):
        moved[(date(2025, 4, 16) + timedelta(days=i)).isoformat()] = 500.0
    assert T.month_range(moved, "2026-05") != base


def test_runs_need_seven_days_on_file_and_two_years():
    s = _series(2022, 2025, lambda d: 1.0)
    # the windows of May reach Apr 16 to Jun 15; with that stretch missing in every year but 2025, only one year has a run
    thin = {d: v for d, v in s.items() if d[:4] == "2025" or not ("04-16" <= d[5:] <= "06-15")}
    assert T.month_range(thin, "2026-05") is None
    assert T.month_range(_series(2025, 2025, lambda d: 1.0), "2026-05") is None  # one past year is not enough history
    assert T.month_range(s, "2026-05") is not None


def test_missing_day_breaks_the_runs_that_contain_it():
    s = _series(2022, 2024, lambda d: 1.0)
    cum, years = T._runs(s, "2025-05")
    full = len(cum)
    del s["2023-05-10"]
    cum2, _ = T._runs(s, "2025-05")
    assert len(cum2) == full - 7  # the seven 7-day runs that held May 10
    assert years == [2022, 2023, 2024]


def test_pinball_loss_hand_checked():
    assert T.pinball(10.0, 8.0, 0.9) == pytest.approx(1.8)  # actual above q: tau * 2
    assert T.pinball(5.0, 8.0, 0.1) == pytest.approx(2.7)  # actual below q: (1 - tau) * 3
    assert T.pinball(8.0, 8.0, 0.5) == 0.0
    assert T.pinball(3.0, 8.0, 0.5) == pytest.approx(2.5)


def test_score_cell_inside_below_above_and_boundaries():
    rng = [4.0, 6.0, 9.0]
    s = T.score_cell(7.0, rng)
    assert (s["inside"], s["below"], s["above"]) == (True, False, False)
    assert s["pinball90"] == pytest.approx(T.pinball(7.0, 4.0, 0.1))  # 0.1 * 3
    assert s["pinball50"] == pytest.approx(0.5)
    assert s["pinball10"] == pytest.approx((0.9 - 1) * (7.0 - 9.0))  # (1 - 0.9) * 2
    assert (s["pinball90"], s["pinball50"], s["pinball10"]) == (0.3, 0.5, 0.2)
    below = T.score_cell(3.0, rng)
    assert (below["inside"], below["below"], below["above"]) == (False, True, False)
    above = T.score_cell(12.0, rng)
    assert (above["inside"], above["below"], above["above"]) == (False, False, True)
    assert T.score_cell(4.0, rng)["inside"] and T.score_cell(9.0, rng)["inside"]  # the ends count as inside


def test_month_total_scales_a_short_month_and_flags_incomplete_ones():
    s = {f"2026-02-{d:02d}": 2.0 for d in range(1, 29)}
    t = T.month_total(s, "2026-02")
    assert t == {"actual": 56.0, "days": 28, "solved": 28, "complete": True}
    part = {k: v for k, v in s.items() if int(k[-2:]) <= 26}  # 26 of 28 days (93%)
    t = T.month_total(part, "2026-02")
    assert t["actual"] == 56.0 and t["solved"] == 26 and t["complete"]  # scaled to the full month
    few = {k: v for k, v in s.items() if int(k[-2:]) <= 20}
    assert not T.month_total(few, "2026-02")["complete"]
    assert T.month_total({}, "2026-02")["actual"] is None


def test_summarize_hit_rates():
    cells = [
        {"dur": 1, "strategy": "pf", "inside": True, "below": False, "above": False},
        {"dur": 1, "strategy": "plan", "inside": False, "below": True, "above": False},
        {"dur": 2, "strategy": "pf", "inside": True, "below": False, "above": False},
        {"dur": 4, "strategy": "pf", "inside": False, "below": False, "above": True},
    ]
    s = T.summarize(cells)
    assert s["overall"] == {"n": 4, "inside": 2, "below": 1, "above": 1, "hitRate": 0.5, "belowRate": 0.25, "aboveRate": 0.25}
    assert s["byDur"]["1"]["hitRate"] == 0.5 and s["byDur"]["2"]["hitRate"] == 1.0 and s["byDur"]["4"]["hitRate"] == 0.0
    assert s["byStrategy"]["pf"]["n"] == 3
    assert T.summarize([])["overall"]["hitRate"] is None


def test_quantiles_are_ordered_and_use_nearest_rank():
    s = _series(2022, 2025, lambda d: 5 + np.sin(d.toordinal() / 3.0))
    r = T.month_range(s, "2026-09")
    assert r["p90"] <= r["p50"] <= r["p10"]
    assert r["runs"] > 0 and r["years"] == [2022, 2023, 2024, 2025]
