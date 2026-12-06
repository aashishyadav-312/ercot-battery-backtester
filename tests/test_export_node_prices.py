"""scripts/export_node_prices.py on a tiny synthetic all-point cache (3 days of 2025, five locations)."""

import json

import numpy as np
import pandas as pd

from data import price_files
from scripts import export_node_prices as ex

DAYS = 3
START = pd.Timestamp("2025-01-01", tz="US/Central").tz_convert("UTC")
N_RT = DAYS * 96


def _rt_day(low: float, high: float) -> np.ndarray:
    """One day of 96 prices: 8 intervals at `high`, 8 at `low`, the rest at 50."""
    p = np.full(96, 50.0)
    p[:8] = low
    p[40:48] = high
    return p


def _frame(code: str, loc_type: str | None, prices: np.ndarray, step: str) -> pd.DataFrame:
    t = pd.date_range(START, periods=len(prices), freq=step)
    return pd.DataFrame({"interval_start_utc": t, "location": code, "location_type": loc_type, "price": prices})


def _caches(missing_rt_share: float = 0.0):
    flat = np.concatenate([_rt_day(-10.0, 110.0)] * DAYS)  # spread 120 every day
    rt, da = [], []
    for code, typ in [("GOOD_RN", "RN"), ("HB_WEST", "HU"), ("LZ_NORTH", "LZ"), ("GEN_PCCRN", "PCCRN")]:
        rt.append(_frame(code, typ, flat, "15min"))
        da.append(_frame(code, None, flat[::4], "1h"))
    # a node that is missing 5% of its RT prices, and one with no DA prices
    holes = flat.copy()
    holes[:: 20] = np.nan
    rt.append(_frame("HOLEY_RN", "RN", holes, "15min"))
    da.append(_frame("HOLEY_RN", None, flat[::4], "1h"))
    rt.append(_frame("NODA_RN", "RN", flat, "15min"))
    return pd.concat(rt, ignore_index=True), pd.concat(da, ignore_index=True)


def test_layout_index_and_stats(tmp_path):
    rt, da = _caches()
    entry = ex.export_year(2025, rt, da, tmp_path, {"GOOD_RN": "LZ_NORTH"})
    doc = ex.write_index(tmp_path, 2025, entry)

    codes = {l["code"]: l for l in doc["years"]["2025"]["locations"]}
    # Kept: the node, the hub, the zone. Left out: a non-RN generator point, a node under 99% RT, a node without DA.
    assert set(codes) == {"GOOD_RN", "HB_WEST", "LZ_NORTH"}
    assert codes["GOOD_RN"]["kind"] == "node" and codes["GOOD_RN"]["zone"] == "LZ_NORTH"
    assert codes["HB_WEST"]["kind"] == "hub" and codes["HB_WEST"]["zone"] is None
    assert codes["LZ_NORTH"]["kind"] == "zone" and codes["LZ_NORTH"]["zone"] == "LZ_NORTH"
    assert entry["left_out"] == {"no_da_prices": ["NODA_RN"], "rt_coverage_below_99pct": ["HOLEY_RN"]}

    y = doc["years"]["2025"]
    assert y["count"] == 3 and y["through"] == "2025-01-03"
    for c, l in codes.items():
        f = tmp_path / "nodes" / "2025" / f"{c}.ebp"
        assert f.stat().st_size == l["bytes"]
    assert y["bytes"] == sum(l["bytes"] for l in codes.values())
    assert doc["generated"] == "2025-01-03"
    assert json.loads((tmp_path / "nodes" / "index.json").read_text()) == doc

    # The file decodes with the repository's own reader.
    header, rt_back, da_back = price_files.read(tmp_path / "nodes" / "2025" / "GOOD_RN.ebp")
    assert header["location"] == "GOOD_RN" and len(rt_back) == N_RT and len(da_back) == N_RT // 4
    assert rt_back["price"].iloc[0] == -10.0

    # Stats, checked by hand: per day 8 x -10, 8 x 110, 80 x 50.
    s = json.loads((tmp_path / "nodes" / "stats_2025.json").read_text())
    assert s["year"] == 2025 and set(s["locations"]) == set(codes)
    g = s["locations"]["GOOD_RN"]
    assert g["mean"] == round((8 * -10 + 8 * 110 + 80 * 50) / 96, 2)  # 50.0
    assert g["spread2h"] == 120.0
    assert g["negShare"] == round(8 / 96, 4)
    assert g["p5"] == -10.0 and g["p95"] == 110.0  # 8 of 96 intervals sit at each extreme, so 5% and 95% fall on them
    expected_std = np.sqrt((8 * 60**2 + 8 * 60**2) / 96)
    assert g["std"] == round(float(expected_std), 2)


def test_output_is_deterministic_and_merges_years(tmp_path):
    rt, da = _caches()
    a, b = tmp_path / "a", tmp_path / "b"
    for out in (a, b):
        ex.write_index(out, 2025, ex.export_year(2025, rt, da, out))
    for p in sorted((a / "nodes").rglob("*")):
        if p.is_file():
            assert p.read_bytes() == (b / "nodes" / p.relative_to(a / "nodes")).read_bytes()

    # A second year merges into the same index and leaves the first untouched.
    rt24 = rt.copy()
    rt24["interval_start_utc"] = rt24["interval_start_utc"] - pd.Timedelta(days=366)
    da24 = da.copy()
    da24["interval_start_utc"] = da24["interval_start_utc"] - pd.Timedelta(days=366)
    doc = ex.write_index(a, 2024, ex.export_year(2024, rt24, da24, a))
    assert list(doc["years"]) == ["2024", "2025"]
    assert doc["years"]["2025"]["count"] == 3


def test_incomplete_days_are_left_out_of_spread():
    rt = _series_with_short_last_day()
    # 3 full days plus 40 intervals of a 4th: the short day must not count, so the mean is still 120.
    assert ex.stats_of(rt)["spread2h"] == 120.0


def _series_with_short_last_day() -> pd.DataFrame:
    prices = np.concatenate([_rt_day(-10.0, 110.0)] * DAYS + [np.full(40, 7.0)])
    raw = _frame("X", "RN", prices, "15min")
    return ex._series(raw, "RT15", 2025)
