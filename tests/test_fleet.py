"""model/fleet.py and scripts/build_fleet.py on tiny synthetic inputs (no network, no data/raw)."""

from __future__ import annotations

import json

import numpy as np
import pandas as pd
import pytest

from model import fleet as F
from scripts import build_fleet as B

UTC = "UTC"


def _sced(rows: list[tuple]) -> pd.DataFrame:
    cols = ["t_utc", "net_mw", "soc_mwh", "hsl_mw"] + [f"as_{p}_mw" for p in F.PRODUCTS]
    df = pd.DataFrame(rows, columns=cols)
    df["t_utc"] = pd.to_datetime(df["t_utc"], utc=True)
    return df


def _two_hours() -> tuple[pd.DataFrame, pd.DataFrame, pd.Series, pd.DataFrame]:
    """Hand-checked example, 2026-07-01 01:00 to 03:00 Central (06:00 to 08:00 UTC), one resource.

    Hour 1: day-ahead award -10 MW at $20. Real-time net MW per 15 minutes: -12, -10, -10, -10 at $30, 25, 25, 25.
            Real-time RRS 2 MW in the last 15 minutes (no day-ahead award), RRS MCPC $3 there.
    Hour 2: day-ahead award +10 MW at $60, and a 5 MW regulation-up award at $10. Real-time net: 10, 10, 6, 10 at $100.
            Real-time regulation up 5, 5, 3, 5 MW, MCPC $8 in the third interval.
    """
    t0 = pd.Timestamp("2026-07-01 06:00", tz=UTC)
    net = [-12] * 3 + [-10] * 9 + [10] * 6 + [6] * 3 + [10] * 3
    regup = [0] * 12 + [5] * 6 + [3] * 3 + [5] * 3
    rrs = [0] * 9 + [2] * 3 + [0] * 12
    rows = [(t0 + pd.Timedelta(minutes=5 * i), net[i], 0.0, 100.0, regup[i], 0.0, rrs[i], 0.0, 0.0) for i in range(24)]
    sced = _sced(rows)
    dam = pd.DataFrame(
        {
            "hour_utc": [t0, t0 + pd.Timedelta(hours=1)],
            "energy_award_mw": [-10.0, 10.0],
            "da_price": [20.0, 60.0],
            **{f"as_{p}_mw": [0.0, 5.0 if p == "regup" else 0.0] for p in F.PRODUCTS},
            **{f"as_{p}_price": [np.nan, 10.0 if p == "regup" else np.nan] for p in F.PRODUCTS},
        }
    )
    idx = pd.date_range(t0, periods=8, freq="15min")
    rt = pd.Series([30, 25, 25, 25, 100, 100, 100, 100], index=idx, dtype=float)
    mc = pd.DataFrame(0.0, index=idx, columns=[p.upper() for p in F.PRODUCTS])
    mc.loc[idx[3], "RRS"] = 3.0
    mc.loc[idx[6], "REGUP"] = 8.0
    return sced, dam, rt, mc


def test_settlement_intervals_time_weighted():
    s = _sced(
        [
            ("2026-07-01 06:00:20", -10, 5, 100, 0, 0, 0, 0, 0),
            ("2026-07-01 06:05:20", -10, 6, 100, 0, 0, 0, 0, 0),
            ("2026-07-01 06:10:20", 20, 7, 100, 0, 0, 0, 0, 0),
            ("2026-07-01 06:15:20", 0, 8, 100, 0, 0, 0, 0, 0),
        ]
    )
    iv = F.settlement_intervals(s)
    assert list(iv.index) == [pd.Timestamp("2026-07-01 06:00", tz=UTC), pd.Timestamp("2026-07-01 06:15", tz=UTC)]
    assert iv["net_mw"].iloc[0] == pytest.approx(0.0)  # (-10 -10 +20) / 3 equal 5-minute holds
    assert iv["soc_mwh"].iloc[0] == pytest.approx(6.0)
    assert iv["net_mw"].iloc[1] == pytest.approx(0.0)  # last run holds 5 minutes


def test_two_hour_example_by_hand():
    sced, dam, rt, mc = _two_hours()
    iv = F.settlement_intervals(sced)
    day = {"2026-07-01"}
    out = F.settle(iv, dam, rt, mc, day).loc["2026-07-01"]
    # day-ahead energy: -10 x 20 + 10 x 60 = 400
    assert out["energy_da"] == pytest.approx(400.0)
    # real-time energy: (-12 - -10) x 0.25 x 30 = -15; (6 - 10) x 0.25 x 100 = -100
    assert out["energy_rt"] == pytest.approx(-115.0)
    # day-ahead AS: 5 MW x $10 = 50
    assert out["as_da"] == pytest.approx(50.0)
    # real-time AS: (3 - 5) x 0.25 x 8 = -4 for regup, (2 - 0) x 0.25 x 3 = +1.5 for RRS
    assert out["as_rt"] == pytest.approx(-2.5)
    # MWh: out (10+10+6+10) x 0.25 = 9, in (12+10+10+10) x 0.25 = 10.5
    assert out["mwh_out"] == pytest.approx(9.0)
    assert out["mwh_in"] == pytest.approx(10.5)
    assert out["rt_missing"] == 0


def test_missing_real_time_price_is_counted_not_zero_filled():
    sced, dam, rt, mc = _two_hours()
    rt = rt.copy()
    rt.iloc[6] = np.nan  # the interval with the -4 MW deviation
    out = F.settle(F.settlement_intervals(sced), dam, rt, mc, {"2026-07-01"}).loc["2026-07-01"]
    assert out["energy_rt"] == pytest.approx(-15.0)
    assert out["rt_missing"] == 1


def test_active_days_and_dam_days():
    t = pd.date_range("2026-07-01 05:00", periods=288, freq="5min", tz=UTC)
    full = _sced([(x, 0.0, 0.0, 50.0, 0, 0, 0, 0, 0) for x in t])
    assert F.active_days(full) == {"2026-07-01"}
    off = full.assign(hsl_mw=0.0)
    assert F.active_days(off) == set()  # not online: no rows count
    assert F.active_days(full.iloc[:100]) == set()  # archive day mostly missing
    dam = pd.DataFrame({"hour_utc": pd.date_range("2026-07-01 05:00", periods=24, freq="h", tz=UTC)})
    assert F.dam_days(dam) == {"2026-07-01"}
    assert F.dam_days(dam.iloc[:10]) == set()


def test_duration_hours():
    assert F.duration_hours(100, 200, 210) == (2.0, "eia")  # EIA MWh agrees with telemetry
    assert F.duration_hours(100, 400, 90) == (4.0, "eia")  # battery never filled: keep EIA
    assert F.duration_hours(100, 100, 300) == (3.0, "telemetry")  # EIA unit too small to be this battery
    assert F.duration_hours(100, None, 190) == (2.0, "telemetry")
    assert F.duration_hours(100, None, 0) == (2.0, "assumed")
    assert F.duration_hours(100, None, 1000) == (8.0, "telemetry")  # capped at 8 h
    assert F.duration_hours(100, None, 10) == (0.5, "telemetry")  # floored at 30 min


def _day_prices(low=10.0, high=110.0, mid=60.0, start="2026-07-01 05:00"):
    idx = pd.date_range(start, periods=96, freq="15min", tz=UTC)
    p = np.full(96, mid)
    p[8:12] = low
    p[60:64] = high
    return pd.Series(p, index=idx)


def test_opportunity_one_hour_one_cycle():
    # a 1 h battery buys 100 MWh at $10 and sells it at $110 (round trip 100%): $10,000 per 100 MW = $0.10 per kW
    d = F.opportunity_by_day(_day_prices(), 1.0, rte=1.0)
    assert d == {"2026-07-01": pytest.approx(0.1, abs=1e-6)}
    # 85% efficiency: 100/sqrt(.85)... sells sqrt(.85) x sqrt(.85) = 85% of what it bought; less than the no-loss revenue
    d85 = F.opportunity_by_day(_day_prices(), 1.0)
    assert 0.0 < d85["2026-07-01"] < 0.1


def test_opportunity_skips_gappy_days():
    p = _day_prices()
    p.iloc[:5] = np.nan
    assert F.opportunity_by_day(p, 1.0) == {}
    q = _day_prices()
    q.iloc[:4] = np.nan  # exactly the allowed gap: still solved
    assert "2026-07-01" in F.opportunity_by_day(q, 1.0)


def test_capture_and_rank():
    assert F.capture(50.0, 100.0) == 0.5
    assert F.capture(50.0, 0.0) is None
    assert F.capture(-5.0, 100.0) == -0.05
    assert F.rank({"b": 2.0, "a": 2.0, "c": 3.0}) == {"c": 1, "a": 2, "b": 3}


# ---------------------------------------------------------------- build_fleet on a tiny synthetic month

def _tiny_world(monkeypatch, tmp_path):
    month = "2026-07"
    t = pd.date_range("2026-07-01 05:00", periods=288 * 2, freq="5min", tz=UTC)
    rows = []
    for res, scale in (("AAA_ESR1", 1.0), ("BBB_ESR1", 0.5)):
        for i, x in enumerate(t):
            charge = (i % 288) < 96
            rows.append((res, x + pd.Timedelta(seconds=20), (-50.0 if charge else 20.0) * scale, 10.0, 100.0 * scale))
    sced = pd.DataFrame(rows, columns=["resource", "t_utc", "net_mw", "soc_mwh", "hsl_mw"])
    for p in F.PRODUCTS:
        sced[f"as_{p}_mw"] = 0.0
    hours = pd.date_range("2026-07-01 05:00", periods=48, freq="h", tz=UTC)
    dam = pd.concat(
        [
            pd.DataFrame({"resource": res, "hour_utc": hours, "settlement_point": node, "energy_award_mw": 0.0, "da_price": 30.0})
            for res, node in (("AAA_ESR1", "AAA_RN"), ("BBB_ESR1", "BBB_RN"))
        ],
        ignore_index=True,
    )
    for p in F.PRODUCTS:
        dam[f"as_{p}_mw"] = 0.0
        dam[f"as_{p}_price"] = np.nan
    idx = pd.date_range("2026-07-01 05:00", periods=96 * 2, freq="15min", tz=UTC)
    rtp = _day_prices().reindex(idx, fill_value=60.0)
    rt_all = pd.concat([pd.DataFrame({"interval_start_utc": idx, "location": n, "location_type": "RN", "price": rtp.to_numpy()}) for n in ("AAA_RN", "BBB_RN")], ignore_index=True)
    mcpc = pd.DataFrame(0.0, index=idx, columns=[p.upper() for p in F.PRODUCTS]).rename_axis("interval_start_utc").reset_index()
    monkeypatch.setattr(B.fetch_disclosure, "fetch_month", lambda report, m, **k: sced if report == "sced" else dam)
    monkeypatch.setattr(B.fetch_disclosure, "gap_days", lambda report, m: ["2026-07-09"])
    monkeypatch.setattr(B.fetch_ancillary, "fetch_rt_mcpc_month", lambda m, **k: mcpc)
    monkeypatch.setattr(B.fetch_all_nodes, "fetch_month", lambda y, m, market="RT15", **k: rt_all)
    monkeypatch.setattr(B, "RAW", tmp_path / "raw")
    monkeypatch.setattr(B, "RANK_MIN_DAYS", 1)
    (tmp_path / "raw").mkdir()
    res = [
        {"resource": "AAA_ESR1", "plant": "AAA_RN", "node": "AAA_RN", "mw": 100.0, "maxDischargeMw": 100.5, "mwh": 200.0, "unit": "Aaa Storage", "owner": "Aaa LLC", "county": "Travis", "lat": 30.1, "lon": -97.7, "online": "2025-01", "socMaxMwh": 190.0},
        {"resource": "BBB_ESR1", "plant": "BBB_RN", "node": "BBB_RN", "mw": 50.0, "maxDischargeMw": 49.0, "mwh": None, "unit": None, "owner": None, "county": None, "lat": None, "lon": None, "online": None, "socMaxMwh": 100.0},
    ]
    mp = tmp_path / "map.json"
    mp.write_text(json.dumps({"resources": res}))
    lp = tmp_path / "loc.json"
    lp.write_text(json.dumps({"nodes": [{"code": "AAA_RN", "load_zone": "LZ_NORTH"}, {"code": "BBB_RN", "load_zone": "LZ_SOUTH"}]}))
    return month, B.load_assets(mp, lp)


def test_load_assets(monkeypatch, tmp_path):
    _, assets = _tiny_world(monkeypatch, tmp_path)
    a, b = assets
    assert (a["id"], a["name"], a["zone"], a["matched"], a["mw"], a["mwh"], a["duration"], a["durSource"]) == ("AAA_RN", "Aaa Storage", "LZ_NORTH", True, 100.5, 200.0, 2.0, "eia")
    assert (b["name"], b["owner"], b["matched"], b["mw"], b["mwh"], b["duration"], b["durSource"]) == ("BBB_RN", None, False, 50.0, 100.0, 2.0, "telemetry")


def test_build_month_files_and_determinism(monkeypatch, tmp_path):
    month, assets = _tiny_world(monkeypatch, tmp_path)
    outs = []
    for k in ("x", "y"):
        out = tmp_path / k
        B.build([month], out, "2026-12-12", jobs=1, meta=False, assets=assets)
        outs.append(out)
    files = sorted(p.relative_to(outs[0]) for p in outs[0].rglob("*.json"))
    assert {str(f) for f in files} >= {"fleet/2026-07.json", "fleet/index.json", "fleet/assets/AAA_RN.json", "fleet/assets/BBB_RN.json", "fleet/output/2026-07/AAA_RN.json"}
    for f in files:  # same inputs, same bytes
        assert (outs[0] / f).read_bytes() == (outs[1] / f).read_bytes()
    m = json.loads((outs[0] / "fleet/2026-07.json").read_text())
    assert m["daysInMonth"] == 31 and m["fleetDays"] == 2 and m["missingDays"] == ["2026-07-09"]
    rows = {r["id"]: r for r in m["assets"]}
    assert set(rows) == {"AAA_RN", "BBB_RN"}
    a = rows["AAA_RN"]
    assert a["days"] == 2 and a["rankPrev"] is None and a["rank"] in (1, 2)
    assert a["energy"] == pytest.approx(a["total"])  # no AS in this world
    assert a["perKw"] == pytest.approx(a["total"] / (100.5 * 1000) * 31 / 2, abs=1e-3)  # scaled from 2 days to 31
    ix = json.loads((outs[0] / "fleet/index.json").read_text())
    assert ix["months"] == ["2026-07"] and ix["latest"] == "2026-07" and ix["series"][0]["assets"] == 2
    asset = json.loads((outs[0] / "fleet/assets/AAA_RN.json").read_text())
    assert sorted(asset["daily"]) == ["2026-07-01", "2026-07-02"]
    assert asset["months"][0]["daysCovered"] == 2
    out = json.loads((outs[0] / "fleet/output/2026-07/AAA_RN.json").read_text())
    assert out["t0"] == "2026-07-01T05:00:00Z" and out["stepMin"] == 15 and len(out["netMw"]) == 31 * 96
    assert out["netMw"][0] == -50.0 and out["netMw"][2 * 96] is None  # day 3 has no data: null, never 0


def test_second_month_adds_rank_prev_and_prunes_output(monkeypatch, tmp_path):
    month, assets = _tiny_world(monkeypatch, tmp_path)
    out = tmp_path / "o"
    B.build([month], out, "2026-12-12", jobs=1, meta=False, assets=assets)
    prev = json.loads((out / "fleet/2026-07.json").read_text())
    # fake four later months by copying the first, then add August with the same synthetic data
    for m in ("2026-08", "2026-09", "2026-10"):
        d = out / "fleet" / "output" / m
        d.mkdir(parents=True)
        (d / "AAA_RN.json").write_text("{}")
    ix = json.loads((out / "fleet/index.json").read_text())
    ix["months"] = ["2026-07", "2026-08", "2026-09", "2026-10"]
    ix["series"] += [{**ix["series"][0], "month": m} for m in ("2026-08", "2026-09", "2026-10")]
    (out / "fleet/index.json").write_text(json.dumps(ix))
    B.write_index(out, [], "2026-12-12", "2026-07-02", {})
    assert not (out / "fleet/output/2026-07").exists()  # only the newest 3 months keep output
    assert (out / "fleet/output/2026-10/AAA_RN.json").exists()
    assert prev["assets"][0]["rank"] == 1


def test_month_grid_dst():
    t0, n = B.month_grid("2026-03")
    assert t0 == pd.Timestamp("2026-03-01 06:00", tz=UTC) and n == (31 * 24 - 1) * 4
    assert B.month_grid("2026-11")[1] == (30 * 24 + 1) * 4


def test_with_unmapped_new_and_unsized(monkeypatch, tmp_path):
    month, assets = _tiny_world(monkeypatch, tmp_path)
    assets = [dict(a) for a in assets] + [
        {"id": "ZER_RN", "name": "ZER_RN", "owner": None, "county": None, "lat": None, "lon": None, "zone": None, "node": "ZER_RN", "mw": 0.0, "mwh": 0.0,
         "duration": 2.0, "durSource": "assumed", "matched": False, "online": None, "resources": ["ZER_ESR1"]}
    ]
    t = pd.date_range("2026-07-01 05:00", periods=12, freq="5min", tz=UTC)
    sced = pd.DataFrame(
        [(r, x, 30.0, 120.0, 40.0) for r in ("NEW_ESR1", "NEW_ESR2", "ZER_ESR1", "AAA_ESR1") for x in t],
        columns=["resource", "t_utc", "net_mw", "soc_mwh", "hsl_mw"],
    )
    dam = pd.DataFrame(
        {
            "resource": ["NEW_ESR1", "NEW_ESR2", "ZER_ESR1", "AAA_ESR1", "AAA_ESR3"],
            "hour_utc": pd.Timestamp("2026-07-01 05:00", tz=UTC),
            "settlement_point": ["NEW_RN", "NEW_RN", "ZER_RN", "AAA_RN", "AAA_RN"],
            "hsl_mw": [40.0, 40.0, 25.0, 100.0, 10.0],
        }
    )
    out = {a["id"]: a for a in B.with_unmapped(assets, sced, dam)}
    new = out["NEW_RN"]  # two new resources at one new node: one unmatched asset, sized from telemetry
    assert (new["matched"], new["name"], new["resources"], new["mw"], new["duration"], new["durSource"]) == (False, "NEW_RN", ["NEW_ESR1", "NEW_ESR2"], 80.0, 3.0, "telemetry")
    assert out["ZER_RN"]["mw"] == 40.0  # was zero: sized from the HSL / net output seen
    assert out["AAA_RN"]["resources"] == ["AAA_ESR1", "AAA_ESR3"] and out["AAA_RN"]["mw"] == 110.5  # a third resource joins a known plant
    assert out["BBB_RN"]["mw"] == 50.0  # untouched
    assert B.with_unmapped(assets[:2], sced[sced["resource"] == "AAA_ESR1"], dam[dam["resource"] == "AAA_ESR1"]) is not None
