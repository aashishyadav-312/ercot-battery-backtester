"""model.congestion on small synthetic inputs: association, constraint records, the binding matrix and the project match."""

import numpy as np
import pandas as pd
import pytest

from model import congestion as cg

START = pd.Timestamp("2025-01-01 06:00", tz="UTC")  # first instant of Central 2025


# ---------------------------------------------------------------- association

def _rng_bind(n, share, seed):
    r = np.random.default_rng(seed)
    return (r.random(n) < share).astype(float)


def test_associate_finds_the_constraint_that_drives_the_basis_and_not_the_other():
    n = 4000
    drives, noise = _rng_bind(n, 0.10, 1), _rng_bind(n, 0.10, 2)
    r = np.random.default_rng(3)
    node_a = 10.0 * drives + r.normal(0, 0.5, n)  # +$10/MWh whenever `drives` binds
    node_b = -6.0 * drives + r.normal(0, 0.5, n)  # opposite sign
    node_c = r.normal(0, 0.5, n)  # unrelated
    out = cg.associate(np.vstack([node_a, node_b, node_c]), np.vstack([drives, noise]), ["DRIVER", "NOISE"])
    a, b, c = out
    assert a[0]["c"] == "DRIVER"
    assert a[0]["lift"] == pytest.approx(10.0, abs=0.2)
    assert a[0]["share"] == pytest.approx(drives.mean(), abs=1e-4)
    assert a[0]["contribution"] == pytest.approx(a[0]["lift"] * a[0]["share"], abs=1e-3)
    assert a[0]["hours"] == pytest.approx(drives.sum() * 0.25, abs=0.1)
    assert all(x["c"] != "NOISE" for x in a)  # the independent constraint falls under the contribution floor
    assert b[0]["c"] == "DRIVER" and b[0]["contribution"] < 0  # sign kept
    assert c == []  # nothing moves node C's basis


def test_associate_orders_by_absolute_contribution_keeps_top_n_and_breaks_ties_by_id():
    n = 2000
    big, small, third, fourth = (_rng_bind(n, 0.2, s) for s in (11, 12, 13, 14))
    node = 8.0 * big - 4.0 * small + 2.0 * third + 0.5 * fourth
    out = cg.associate(node[None, :], np.vstack([third, small, big, fourth]), ["T", "S", "B", "F"], top_n=3)[0]
    assert [x["c"] for x in out] == ["B", "S", "T"]
    twin = np.vstack([big, big])
    tie = cg.associate(node[None, :], twin, ["Z", "A"])[0]
    assert [x["c"] for x in tie] == ["A", "Z"]


def test_associate_skips_missing_prices_and_rare_constraints():
    n = 1000
    bind = np.zeros((2, n))
    bind[0, :200] = 1.0  # binds often
    bind[1, :10] = 1.0  # binds 2.5 hours: under the 40 interval floor
    basis = np.where(bind[0] > 0, 5.0, 0.0) + np.where(bind[1] > 0, 50.0, 0.0)
    basis[100:300] = np.nan  # a gap that covers 100 binding intervals
    out = cg.associate(basis[None, :], bind, ["OFTEN", "RARE"])[0]
    assert [x["c"] for x in out] == ["OFTEN"]
    assert out[0]["hours"] == pytest.approx(100 * 0.25)  # only the 100 binding intervals that have a basis
    assert out[0]["share"] == pytest.approx(100 / 800, abs=1e-5)


def test_associate_marks_pairs_that_come_from_a_few_extreme_hours():
    n = 20000
    steady, chance = _rng_bind(n, 0.15, 21), _rng_bind(n, 0.15, 22)
    r = np.random.default_rng(23)
    node = 6.0 * steady + r.normal(0, 0.5, n)
    spikes = np.flatnonzero(chance > 0)[:40]  # 40 intervals (10 hours) of a $3,000 spike, all while CHANCE binds
    node[spikes] += 3000.0
    out = {x["c"]: x for x in cg.associate(node[None, :], np.vstack([steady, chance]), ["STEADY", "CHANCE"])[0]}
    assert out["CHANCE"]["contribution"] > 1.0  # the plan's formula ranks it
    assert out["CHANCE"]["fewHours"] is True and abs(out["CHANCE"]["steady"]) < 0.5 * out["CHANCE"]["contribution"]
    assert out["STEADY"]["fewHours"] is False
    assert out["STEADY"]["steady"] == pytest.approx(out["STEADY"]["contribution"], rel=0.5)


def test_associate_is_deterministic():
    r = np.random.default_rng(5)
    basis, bind = r.normal(size=(5, 800)), (r.random((6, 800)) < 0.3).astype(float)
    ids = list("ABCDEF")
    assert cg.associate(basis, bind, ids) == cg.associate(basis, bind, ids)


# ---------------------------------------------------------------- binding matrix and constraint records

def _rt(rows):
    return pd.DataFrame(
        [
            {
                "t_utc": pd.Timestamp(t, tz="UTC"), "constraint": c, "monitored": m, "contingency": k, "shadow_price": s,
                "limit": 100.0, "flow": 100.0, "from_station": f, "to_station": to, "from_kv": kv, "to_kv": kv,
            }
            for t, c, m, k, s, f, to, kv in rows
        ]
    )


def test_binding_matrix_marks_the_15_minute_interval_of_each_run():
    rt = _rt([
        ("2025-01-01 06:00:10", "A", "", "BASE CASE", 5.0, "", "", 0.0),
        ("2025-01-01 06:10:10", "A", "", "BASE CASE", 7.0, "", "", 0.0),  # same interval
        ("2025-01-01 06:20:00", "A", "", "BASE CASE", 7.0, "", "", 0.0),  # next interval
        ("2025-01-01 05:55:00", "A", "", "BASE CASE", 7.0, "", "", 0.0),  # before the grid
        ("2025-01-01 06:30:00", "OTHER", "", "BASE CASE", 7.0, "", "", 0.0),  # not asked for
    ])
    m = cg.binding_matrix(rt, ["A", "B"], START, 4)
    assert m.tolist() == [[1, 1, 0, 0], [0, 0, 0, 0]]


def test_constraint_year_hours_by_central_month_and_shadow_stats():
    rows = []
    # 300 runs in January (Central) at $10, 12 runs in the evening of Jan 31 CST that fall on Feb 1 UTC, 40 runs in July
    base = pd.Timestamp("2025-01-10 12:00", tz="UTC")
    for i in range(300):
        t = base + pd.Timedelta(f"{5 * i}min")
        rows.append((t, "HARGRO_TWINBU1_1", "TWINBU_HARGROVE", "MA", 10.0, "TWINBU", "HARGROVE", 138.0))
    for i in range(12):  # 2025-02-01 02:00 UTC = Jan 31 20:00 CST: still January
        rows.append((pd.Timestamp("2025-02-01 02:00", tz="UTC") + pd.Timedelta(f"{5 * i}min"), "HARGRO_TWINBU1_1", "TWINBU_HARGROVE", "MA", 30.0, "TWINBU", "HARGROVE", 138.0))
    # a second contingency in the same run counts once; the run's shadow price is the higher one
    rows.append((pd.Timestamp("2025-01-10 12:00", tz="UTC"), "HARGRO_TWINBU1_1", "TWINBU_HARGROVE", "OTHER", 99.0, "TWINBU", "HARGROVE", 138.0))
    for i in range(300):  # an interface, 25 hours in July
        rows.append((pd.Timestamp("2025-07-01 12:00", tz="UTC") + pd.Timedelta(f"{5 * i}min"), "WESTEX", "", "BASE CASE", 4.0, "", "", 0.0))
    for i in range(100):  # a constraint with 8 hours: under the 20 hour floor
        rows.append((pd.Timestamp("2025-03-01 12:00", tz="UTC") + pd.Timedelta(f"{5 * i}min"), "SMALL", "", "BASE CASE", 4.0, "", "", 0.0))
    rt = _rt([(str(t), *rest) for t, *rest in rows])
    rt["t_utc"] = pd.to_datetime(rt["t_utc"], utc=True)
    da = _rt([("2025-07-01 12:00", "WESTEX", "", "BASE CASE", 2.0, "", "", 0.0), ("2025-07-01 13:00", "WESTEX", "", "BASE CASE", 2.0, "", "", 0.0)])
    recs = cg.constraint_year(rt, da)
    assert [r["id"] for r in recs] == ["HARGRO_TWINBU1_1", "WESTEX"]  # SMALL dropped; sorted by hours
    h = recs[0]
    assert h["hours"][0] == pytest.approx((300 + 12) * 5 / 60, abs=0.05)
    assert h["hoursYear"] == pytest.approx(26.0, abs=0.05)
    assert h["meanShadow"][0] == pytest.approx((299 * 10 + 99 + 12 * 30) / 312, abs=0.1) and h["maxShadow"][0] == 99.0
    assert h["meanShadow"][5] is None and h["hours"][5] == 0.0
    assert h["kv"] == 138.0 and h["interface"] is False and h["contingency"] == "MA"
    w = recs[1]
    assert w["interface"] is True and w["kv"] is None and w["monitored"] == "" and w["hours"][6] == pytest.approx(25.0)
    assert w["daHours"][6] == 2 and sum(w["daHours"]) == 2


def test_constraint_year_empty():
    assert cg.constraint_year(_rt([]).reindex(columns=["t_utc", "constraint"])) == []


# ---------------------------------------------------------------- projects

def _proj(pid, stations, counties, kv=138, frm=None, to=None):
    return {"id": pid, "stations": stations, "counties": counties, "kv": kv, "from": frm, "to": to}


def _c(cid, frm, to, kv=138.0):
    return {"id": cid, "fromStation": frm, "toStation": to, "kv": kv}


def test_station_counties_uses_single_county_projects_and_unit_codes():
    projects = [
        _proj("1", ["Mulberry"], ["Harris"]),
        _proj("2", ["Hargrove"], ["Tom Green", "Concho"]),  # a line in two counties: ends cannot be placed
    ]
    units = [{"code": "ABCDEF_UNIT1", "county": "BELL COUNTY".replace(" COUNTY", "")}, {"code": "ZZ_U", "county": "X"}]
    st = cg.station_counties(projects, units)
    assert st["MULBERRY"] == {"Harris"} and "HARGROVE" not in st
    assert st["ABCDEF"] == {"Bell"}


def test_constraint_counties_prefix_match_and_ambiguity():
    st = {"MULBERRY": {"Harris"}, "TWINBUTTES": {"Tom Green"}, "SAGEBRUSHA": {"Crane"}, "SAGEBRUSHB": {"Pecos"}, "SAGEBRUSHC": {"Reeves"}}
    assert cg.constraint_counties(_c("x", "MULBER1", "TWINBU"), st) == {"Harris", "Tom Green"}
    assert cg.constraint_counties(_c("x", "SAGEBR", ""), st) == set()  # three counties: ambiguous
    assert cg.constraint_counties(_c("x", "", ""), st) == set()


def test_match_projects_element_beats_county_voltage_rule_and_interfaces_never_match():
    st = {"MULBERRY": {"Harris"}}
    projects = [
        _proj("elem", ["Mulberry Switch"], ["Harris"], kv=345),
        _proj("cty", ["Other"], ["Harris"], kv=138),
        _proj("low", ["Other2"], ["Harris"], kv=69),  # lower voltage than the 138 kV constraint
        _proj("far", ["Other3"], ["Bell"], kv=345),
        _proj("nokv", ["Other4"], ["Harris"], kv=None),
    ]
    # NAMED is named by `elem`, so it gets no county matches ("failing that" is per constraint); LINE is named by nobody.
    cons = [_c("LINE", "OTHERX1", "NOWHERE"), _c("NAMED", "MULBER1", "NOWHERE"), {"id": "WESTEX", "fromStation": "", "toStation": "", "kv": None}]
    st = {"MULBERRY": {"Harris"}, "OTHERXYZ": {"Harris"}}
    m = cg.match_projects(cons, projects, st)
    assert m["elem"] == [{"c": "NAMED", "kind": "element"}, {"c": "LINE", "kind": "county"}]
    assert m["cty"] == [{"c": "LINE", "kind": "county"}]
    assert m["nokv"] == [{"c": "LINE", "kind": "county"}]
    assert "low" not in m and "far" not in m
    assert all(h["c"] != "WESTEX" for hits in m.values() for h in hits)


def test_dedupe_constraints_newest_year_wins():
    old = [{"id": "A", "kv": 69.0}, {"id": "B", "kv": 138.0}]
    new = [{"id": "A", "kv": 138.0}]
    out = cg.dedupe_constraints([old, new])
    assert out == [{"id": "A", "kv": 138.0}, {"id": "B", "kv": 138.0}]
