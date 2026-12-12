"""Weekly digest (V9 Step 1) on small synthetic inputs."""

import json
from datetime import date
from xml.etree import ElementTree as ET

import numpy as np
import pandas as pd
import pytest

from data import price_files
from scripts import build_digest as bd
from scripts.run_all_nodes import solve_range


# ---- windows ---------------------------------------------------------------------------------------------------------------

def test_week_end_is_the_last_sunday_on_or_before():
    assert bd.week_end(date(2026, 12, 10)) == date(2026, 12, 6)  # Thursday
    assert bd.week_end(date(2026, 12, 6)) == date(2026, 12, 6)  # Sunday
    assert bd.week_end(date(2026, 12, 7)) == date(2026, 12, 6)  # Monday
    assert bd.week_end(date(2026, 12, 12)) == date(2026, 12, 6)  # Saturday


def test_windows_cover_week_month_and_last_year():
    w = bd.windows(date(2026, 12, 6))
    assert w["week"] == (date(2026, 11, 30), date(2026, 12, 6))
    assert w["before"] == (date(2026, 11, 2), date(2026, 11, 29))
    assert [x[1] for x in w["weeks"]] == [date(2026, 11, 8), date(2026, 11, 15), date(2026, 11, 22), date(2026, 11, 29), date(2026, 12, 6)]
    assert w["d30"] == (date(2026, 11, 7), date(2026, 12, 6)) and w["d30prev"] == (date(2026, 10, 8), date(2026, 11, 6))
    assert w["mtd"] == (date(2026, 12, 1), date(2026, 12, 6))
    assert w["mtdLastYear"] == (date(2025, 12, 1), date(2025, 12, 6))
    assert w["solve"] == (date(2026, 10, 8), date(2026, 12, 6))


def test_month_to_date_window_clamps_in_a_shorter_month_last_year():
    w = bd.windows(date(2028, 2, 29))  # 2027 had no Feb 29
    assert w["mtdLastYear"] == (date(2027, 2, 1), date(2027, 2, 28))
    w = bd.windows(date(2026, 1, 4))  # the week reaches back into 2025; the month to date does not
    assert w["mtd"] == (date(2026, 1, 1), date(2026, 1, 4)) and w["solve"][0] == date(2025, 11, 6)


# ---- numbers from day tables ----------------------------------------------------------------------------------------------

def _days(first: date, last: date, rev, spread):
    out = {}
    d = first
    while d <= last:
        out[d.isoformat()] = [rev(d), spread(d)]
        d = date.fromordinal(d.toordinal() + 1)
    return out


def test_spreads_month_to_date_and_percentiles():
    week_to = date(2026, 12, 6)
    win = bd.windows(week_to)
    first, last = win["solve"]
    kinds = {"HB_X": "hub", "N_A": "node", "N_B": "node", "N_C": "node"}
    # spread: 10 before the week, 30 in the week for N_A; N_B constant 20; N_C has no data in the week (a gap)
    now = {
        "HB_X": _days(first, last, lambda d: 1.0, lambda d: 5.0),
        "N_A": _days(first, last, lambda d: 0.10, lambda d: 30.0 if d >= date(2026, 11, 30) else 10.0),
        "N_B": _days(first, last, lambda d: 0.05, lambda d: 20.0),
        "N_C": {k: v for k, v in _days(first, last, lambda d: 0.2, lambda d: 40.0).items() if k < "2026-12-03"},
    }
    ly = {"N_A": _days(date(2025, 12, 1), date(2025, 12, 6), lambda d: 0.5, lambda d: 1.0)}
    nodes = bd.node_numbers(now, ly, kinds, win)

    a = nodes["N_A"]
    assert a["spread7"] == 30.0 and a["spread28"] == 10.0 and a["spreadChange"] == 2.0
    assert a["spreadWeeks"] == [10.0, 10.0, 10.0, 10.0, 30.0]
    assert a["mtd"] == 0.6 and a["mtdLastYear"] == 3.0  # 6 days at 0.10, 6 days at 0.50
    # 30-day revenue: N_A 3.0 > N_B 1.5 and N_C is incomplete: A is at the top, B at the bottom of two
    assert a["pct30"] == 100.0 and nodes["N_B"]["pct30"] == 50.0
    assert nodes["N_C"]["pct30"] is None and nodes["N_C"]["mtd"] is None and nodes["N_C"]["spread7"] is None
    assert nodes["N_B"]["mtdLastYear"] is None  # no earlier-year file
    assert nodes["HB_X"]["pct30"] is None  # hubs are not ranked
    assert nodes["N_B"]["spreadChange"] == 0.0


def test_percentile_change_between_the_two_30_day_windows():
    week_to = date(2026, 12, 6)
    win = bd.windows(week_to)
    first, last = win["solve"]
    kinds = {"N_A": "node", "N_B": "node"}

    def rev_a(d):  # A earns more in the older window, B in the newer one
        return 0.2 if d <= date(2026, 11, 6) else 0.01

    now = {"N_A": _days(first, last, rev_a, lambda d: 20.0),
           "N_B": _days(first, last, lambda d: 0.05, lambda d: 20.0)}
    nodes = bd.node_numbers(now, {}, kinds, win)
    assert nodes["N_A"]["pct30Prev"] == 100.0 and nodes["N_A"]["pct30"] == 50.0
    assert nodes["N_B"]["pct30Prev"] == 50.0 and nodes["N_B"]["pct30"] == 100.0


# ---- batteries -------------------------------------------------------------------------------------------------------------

def _unit(name, status, mw=100.0, county="Bell", lat=31.0, lon=-97.0, **kw):
    return {"name": name, "county": county, "lat": lat, "lon": lon, "mw": mw, "status": status, "online": "2027-06", **kw}


def test_assets_added_and_changed_against_the_previous_snapshot():
    before = bd.snapshot_of([_unit("Old one", "operating"), _unit("Coming", "planned"), _unit("Queued", "queue")])
    units = [_unit("Old one", "operating"), _unit("Coming", "operating"), _unit("Queued", "queue"),
             _unit("New small", "queue", mw=50.0, inr="27INR1"), _unit("New big", "queue", mw=300.0, county="Hays", lat=30.0, lon=-98.0)]
    pos = {"NEAR": (31.1, -97.1), "FAR": (35.0, -101.0), "HAYS": (30.05, -98.05)}
    added, changed = bd.diff_assets(units, before, pos)
    assert [a["name"] for a in added] == ["New big", "New small"]  # biggest first
    assert added[0]["nearNodes"] == ["HAYS"] and added[1]["nearNodes"] == ["NEAR"] and added[1]["inr"] == "27INR1"
    assert [(c["name"], c["from"], c["to"]) for c in changed] == [("Coming", "planned", "operating")]
    assert bd.diff_assets(units, None, pos) == ([], [])  # no earlier snapshot: nothing can be called new


def test_near_nodes_are_sorted_and_respect_the_radius():
    pos = {"B": (31.0, -97.0 + 0.5), "A": (31.0, -97.0 + 0.1), "C": (31.0, -97.0 + 1.5)}  # 0.1 deg lon is about 6 miles here
    assert bd.near_nodes(31.0, -97.0, pos) == ["A", "B"]
    assert bd.near_nodes(None, None, pos) == []


def test_snapshot_keeps_the_most_built_status_for_a_shared_name():
    snap = bd.snapshot_of([_unit("Same", "planned"), _unit("Same", "operating"), _unit("Other", "queue")])
    assert snap["operating"] == ["same|bell"] and snap["planned"] == [] and snap["queue"] == ["other|bell"]


# ---- brief and feed --------------------------------------------------------------------------------------------------------

def test_brief_picks_biggest_movers_up_and_down_and_skips_hubs():
    nodes = {c: {"spread7": s7, "spread28": s28, "spreadChange": round(s7 / s28 - 1, 4)} for c, s7, s28 in
             [("UP1", 60.0, 30.0), ("UP2", 40.0, 30.0), ("DN1", 10.0, 40.0), ("FLAT", 30.0, 30.0), ("HUB", 500.0, 20.0)]}
    kinds = {"UP1": "node", "UP2": "node", "DN1": "node", "FLAT": "node", "HUB": "hub"}
    added = [{"name": "Q1", "mw": 80.0, "status": "queue", "county": "Bell", "inr": "1", "online": "2028-01"},
             {"name": "P1", "mw": 90.0, "status": "planned", "county": "Bell"}]
    fleet = {"month": "2026-09", "top": [{"id": "A", "name": "Alpha", "rank": 1, "rankPrev": 3, "perKw": 8.0}],
             "movers": [{"id": "A", "name": "Alpha", "rank": 1, "rankPrev": 3, "perKw": 8.0},
                        {"id": "B", "name": "Beta", "rank": 4, "rankPrev": 30, "perKw": 5.0}]}
    b = bd.brief_of(nodes, kinds, added, fleet)
    assert [(m["code"], m["direction"]) for m in b["movers"]] == [("UP1", "up"), ("UP2", "up"), ("DN1", "down")]
    assert b["movers"][0]["text"] == "UP1: 2 h spread $60.00/MWh, up 100% on the 4 weeks before"
    assert [q["name"] for q in b["queue"]] == ["Q1"]  # planned units are not queue entries
    assert [(f["kind"], f["id"]) for f in b["fleet"]] == [("top", "A"), ("mover", "B")]  # no repeat of a top asset
    assert all(isinstance(x["text"], str) and x["text"] for k in b for x in b[k])


def test_feed_is_valid_atom_with_one_entry_per_week():
    brief = {"movers": [{"text": "X & Y <up>"}], "queue": [], "fleet": []}
    entries = [{"date": "2026-12-14", "doc": {"week": {"from": "2026-12-07", "to": "2026-12-13"}, "brief": brief}},
               {"date": "2026-12-07", "doc": {"week": {"from": "2026-11-30", "to": "2026-12-06"}, "brief": {"movers": [], "queue": [], "fleet": []}}}]
    root = ET.fromstring(bd.feed_text(entries))
    ns = {"a": "http://www.w3.org/2005/Atom"}
    assert root.tag == "{http://www.w3.org/2005/Atom}feed"
    ents = root.findall("a:entry", ns)
    assert len(ents) == 2
    assert ents[0].find("a:title", ns).text == "ERCOT storage, week of 2026-12-07"
    assert "X & Y <up>" in ents[0].find("a:summary", ns).text  # escaped on the way out, equal after parsing
    assert ents[0].find("a:link", ns).attrib["href"].endswith("#/watch")
    assert len({e.find("a:id", ns).text for e in ents}) == 2
    assert root.find("a:updated", ns).text == "2026-12-14T12:00:00Z"


# ---- end to end on a tiny price folder ------------------------------------------------------------------------------------

def _frame(year, freq, periods, code, seed):
    start = pd.Timestamp(f"{year}-01-01", tz="US/Central").tz_convert("UTC")
    t = pd.date_range(start, periods=periods, freq=freq)
    rng = np.random.default_rng(seed)
    hour = t.tz_convert("US/Central").hour.to_numpy()
    price = 30 + 40 * np.sin((hour - 6) / 24 * 2 * np.pi) + rng.normal(0, 5, len(t))
    return pd.DataFrame({"interval_start_utc": t, "location": code, "location_type": "RN", "price": price.round(2)})


def _data_folder(tmp_path, days=80):
    data = tmp_path / "data"
    root = data / "prices" / "nodes"
    codes = [("HB_NORTH", "hub", None), ("LZ_NORTH", "zone", None), ("NODE_A", "node", "LZ_NORTH"), ("NODE_B", "node", "LZ_NORTH")]
    years = {}
    for year in (2025, 2026):
        locs = []
        for i, (code, kind, zone) in enumerate(codes):
            rt, da = _frame(year, "15min", 96 * days, code, i + year), _frame(year, "1h", 24 * days, code, 10 + i + year)
            if code == "NODE_B":
                rt["price"] = (rt["price"] * 1.5).round(2)
            price_files.write(root / str(year) / f"{code}.ebp", code, year, rt, da)
            locs.append({"code": code, "kind": kind, "zone": zone, "bytes": 1})
        through = (pd.Timestamp(f"{year}-01-01") + pd.Timedelta(days=days - 1)).strftime("%Y-%m-%d")
        years[str(year)] = {"through": through, "count": 4, "locations": locs}
    (root / "index.json").write_text(json.dumps({"generated": "2026-03-10", "years": years}))
    (data / "meta.json").write_text(json.dumps({"generated": "2026-03-10", "through": {"prices": "2026-03-11"}}))
    (data / "runs").mkdir()
    (data / "runs" / "nodes_2026_2h.json").write_text(json.dumps(
        {"nodes": [{"code": "NODE_A", "lat": 31.0, "lon": -97.0}, {"code": "NODE_B", "lat": 40.0, "lon": -90.0}]}))
    (data / "assets").mkdir()
    (data / "assets" / "batteries.json").write_text(json.dumps({"units": [_unit("Existing", "operating")]}))
    return data


def test_solve_range_returns_revenue_and_spread_per_day(tmp_path):
    data = _data_folder(tmp_path)
    doc = solve_range(data / "prices" / "nodes", "2026-03-01", "2026-03-03", workers=1)
    assert doc["kinds"]["NODE_A"] == "node" and doc["kinds"]["HB_NORTH"] == "hub"
    days = doc["locations"]["NODE_B"]
    assert sorted(days) == ["2026-03-01", "2026-03-02", "2026-03-03"]
    rev, spread = days["2026-03-02"]
    assert rev > 0 and spread > 0
    assert doc["locations"]["NODE_B"]["2026-03-02"][0] > doc["locations"]["NODE_A"]["2026-03-02"][0]  # the 1.5x price node earns more


def test_build_and_write_are_deterministic_and_chain_assets(tmp_path):
    data = _data_folder(tmp_path)  # prices through 2026-03-21 (a Saturday): the newest full week is Mar 9 to Mar 15
    res = bd.build(data, date(2026, 3, 8), workers=1)
    assert res["built"] == "2026-03-09" and res["doc"]["week"] == {"from": "2026-03-02", "to": "2026-03-08"}
    doc = res["doc"]
    a = doc["nodes"]["NODE_A"]
    assert a["spread7"] > 0 and a["mtd"] > 0 and a["mtdLastYear"] is not None and a["pct30"] is not None
    assert doc["assetsSince"] is None and doc["assetsAdded"] == []
    bd.write_all(data, res)
    first = (data / "digest" / "2026-03-09.json").read_bytes()
    assert (data / "digest" / "latest.json").read_bytes() == first
    idx = json.loads((data / "digest" / "index.json").read_text())
    assert idx["weeks"] == [{"date": "2026-03-09", "from": "2026-03-02", "to": "2026-03-08", "file": "2026-03-09.json"}]
    assert json.loads((data / "meta.json").read_text())["through"]["digest"] == "2026-03-08"
    ET.parse(data / "digest" / "feed.xml")

    bd.write_all(data, bd.build(data, date(2026, 3, 8), workers=1))  # same inputs, same bytes
    assert (data / "digest" / "2026-03-09.json").read_bytes() == first

    # the next week, after a new battery appeared: the diff runs against the snapshot of the week before
    (data / "assets" / "batteries.json").write_text(json.dumps({"units": [_unit("Existing", "operating"), _unit("Fresh", "queue", mw=75.0)]}))
    res2 = bd.build(data, workers=1)  # default week: the newest complete one
    assert res2["built"] == "2026-03-16" and res2["doc"]["assetsSince"] == "2026-03-09"
    assert [x["name"] for x in res2["doc"]["assetsAdded"]] == ["Fresh"] and res2["doc"]["assetsAdded"][0]["nearNodes"] == ["NODE_A"]
    assert res2["doc"]["brief"]["queue"][0]["text"].startswith("New in the ERCOT queue: Fresh, 75 MW")
    bd.write_all(data, res2)
    idx = json.loads((data / "digest" / "index.json").read_text())
    assert [w["date"] for w in idx["weeks"]] == ["2026-03-16", "2026-03-09"]
    assert len(ET.parse(data / "digest" / "feed.xml").getroot().findall("{http://www.w3.org/2005/Atom}entry")) == 2

    with pytest.raises(SystemExit):
        bd.build(data, date(2026, 3, 22), workers=1)  # a week the prices do not cover
    with pytest.raises(SystemExit):
        bd.build(data, date(2026, 3, 11), workers=1)  # not a Sunday
