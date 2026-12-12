import numpy as np
import pandas as pd

from scripts.run_all_nodes import run_point


def _frame(freq: str, periods: int, code: str, seed: int) -> pd.DataFrame:
    start = pd.Timestamp("2025-01-01", tz="US/Central").tz_convert("UTC")
    t = pd.date_range(start, periods=periods, freq=freq)
    rng = np.random.default_rng(seed)
    hour = t.tz_convert("US/Central").hour.to_numpy()
    price = 30 + 40 * np.sin((hour - 6) / 24 * 2 * np.pi) + rng.normal(0, 5, len(t))
    return pd.DataFrame({"interval_start_utc": t, "location": code, "location_type": "RN", "price": price})


def test_run_point_summarises_both_strategies():
    days = 3
    rt = _frame("15min", 96 * days, "NODE_A", 0)
    da = _frame("1h", 24 * days, "NODE_A", 1)
    hub = _frame("15min", 96 * days, "HB_NORTH", 2)[["interval_start_utc", "price"]]
    r = run_point(("NODE_A", rt, da, hub, 2025, 2.0, 0.85, 10.0))
    assert r["code"] == "NODE_A"
    assert r["days_solved"] == days and r["skipped_pf"] == 0 and r["skipped_da"] == 0
    assert r["rev"] > 0 and r["da_rev"] <= r["rev"]  # perfect foresight is an upper bound
    assert 0 < r["capture"] <= 1
    assert len(r["monthly"]) == 12 and r["monthly"][0] > 0 and r["monthly"][1] == 0
    assert 0 < r["corr_hub"] <= 1


def test_run_point_reports_skipped_days_for_gaps():
    rt = _frame("15min", 96 * 2, "NODE_A", 0)
    rt = rt.drop(index=range(100, 120))  # 20 missing intervals on day 2
    da = _frame("1h", 48, "NODE_A", 1)
    r = run_point(("NODE_A", rt, da, None, 2025, 2.0, 0.85, 10.0))
    assert r["skipped_pf"] == 1 and r["corr_hub"] is None


# ---- from price files (V7 Step 2) ------------------------------------------------------------------------------------------

import argparse
import json

import pytest

from data import price_files
from scripts.run_all_nodes import months_complete, run_from_price_files


def _price_folder(tmp_path, days=3):
    root = tmp_path / "prices" / "nodes"
    codes = [("HB_NORTH", "hub", None), ("LZ_NORTH", "zone", None), ("NODE_A", "node", "LZ_NORTH"), ("NODE_B", "node", "LZ_NORTH")]
    locs = []
    for i, (code, kind, zone) in enumerate(codes):
        rt = _frame("15min", 96 * days, code, i)
        da = _frame("1h", 24 * days, code, 10 + i)
        if code == "NODE_B":
            rt["price"] = rt["price"] * 1.5  # a better node
        rt["price"] = rt["price"].round(2)
        da["price"] = da["price"].round(2)
        price_files.write(root / "2025" / f"{code}.ebp", code, 2025, rt, da)
        locs.append({"code": code, "kind": kind, "zone": zone, "bytes": 1})
    (root / "index.json").write_text(json.dumps({"generated": "2026-12-12", "years": {"2025": {"through": f"2025-01-{days:02d}", "count": 4, "locations": locs}}}))
    return root


def _args(root, out, **kw):
    return argparse.Namespace(year=2025, hours=2.0, rte=0.85, deg_cost=10.0, workers=1, limit=None, prices_dir=str(root), out=str(out), generated=None, cache_dir=None, **kw)


def test_run_from_price_files_writes_nodes_hubs_and_zones(tmp_path):
    root = _price_folder(tmp_path)
    run_from_price_files(_args(root, tmp_path / "runs"))
    doc = json.loads((tmp_path / "runs" / "nodes_2025_2h.json").read_text())
    assert [h["code"] for h in doc["hubs"]] == ["HB_NORTH"] and [z["code"] for z in doc["zones"]] == ["LZ_NORTH"]
    assert doc["zones"][0]["hub"] == "HB_NORTH"
    assert sorted(n["code"] for n in doc["nodes"]) == ["NODE_A", "NODE_B"]
    best = doc["nodes"][0]
    assert best["code"] == "NODE_B" and best["rank"] == 1 and best["lz"] == "LZ_NORTH" and best["hub"] == "HB_NORTH"
    assert doc["meta"]["partial"] is True and doc["meta"]["through"] == "2025-01-03"
    assert doc["meta"]["monthsComplete"] == [False] * 12
    assert best["mdays"][0] == 3 and sum(best["mdays"]) == 3
    assert doc["asOf"] == "2025-01-03" and doc["generated"] == "2026-12-12"


def test_run_from_price_files_is_deterministic(tmp_path):
    root = _price_folder(tmp_path)
    run_from_price_files(_args(root, tmp_path / "a"))
    run_from_price_files(_args(root, tmp_path / "b"))
    assert (tmp_path / "a" / "nodes_2025_2h.json").read_bytes() == (tmp_path / "b" / "nodes_2025_2h.json").read_bytes()


def test_run_from_price_files_limit_keeps_hubs_and_zones(tmp_path):
    root = _price_folder(tmp_path)
    a = _args(root, tmp_path / "runs")
    a.limit = 1
    run_from_price_files(a)
    doc = json.loads((tmp_path / "runs" / "nodes_2025_2h.json").read_text())
    assert len(doc["nodes"]) == 1 and len(doc["hubs"]) == 1 and len(doc["zones"]) == 1


@pytest.mark.parametrize("through,expected", [("2025-12-31", [True] * 12), ("2025-11-30", [True] * 11 + [False]),
                                              ("2025-11-26", [True] * 10 + [False, False]), ("2025-11-27", [True] * 11 + [False])])
def test_months_complete_uses_the_90_percent_rule(through, expected):
    assert months_complete(2025, through) == expected
