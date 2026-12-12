"""scripts.build_reports on a tiny synthetic runs/ folder: percentile, premium over hub, null months, ranges, the top list."""

import json

import scripts.build_reports as br
from scripts.build_reports import build, load_runs, percentiles, write_all

FULL = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]


def _row(code, rev, base, hub=None, lz=None, mdays=None, county=None):
    monthly = [round(base * (1 + m / 10), 2) for m in range(12)]
    return {"code": code, "lz": lz, "hub": hub, "county": county, "lat": 31.0, "lon": -102.0, "rev": rev, "da_rev": rev * 0.7,
            "monthly": monthly, "monthly_da": [round(v * 0.7, 2) for v in monthly], "mdays": mdays or list(FULL)}


def _doc(year, dur, through, partial, nodes, scale=1.0):
    hubs = [_row("HB_WEST", 40 * scale, 1.0)]
    for h in hubs:
        h.update(hub=None, lz=None, lat=None, lon=None)
    zones = [dict(_row("LZ_WEST", 41 * scale, 1.1), hub="HB_WEST", lz=None)]
    return {"generated": "2026-12-12", "meta": {"year": year, "duration_h": dur, "partial": partial, "through": through,
            "monthsComplete": [True] * 12}, "hubs": hubs, "zones": zones, "nodes": nodes}


def _runs(tmp_path):
    runs = tmp_path / "runs"
    runs.mkdir()
    for dur in (2,):
        for year, through, partial in ((2024, "2024-12-31", False), (2025, "2025-12-31", False), (2026, "2026-12-10", True)):
            gap = list(FULL)
            gap[1] = 20 if (year == 2025) else gap[1]  # NODE_C misses Feb 2025 (20 of 28 days: below 90%)
            if year == 2026:
                days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 10]
            else:
                days = list(FULL)
            nodes = [
                _row("NODE_A", 100, 3.0, "HB_WEST", "LZ_WEST", mdays=days, county="Ector"),
                _row("NODE_B", 80, 2.0, "HB_WEST", "LZ_WEST", mdays=days),
                _row("NODE_C", 60, 1.0, "HB_WEST", "LZ_WEST", mdays=[min(a, b) for a, b in zip(days, gap)]),
            ]
            doc = _doc(year, dur, through, partial, nodes)
            doc["meta"]["monthsComplete"] = [d >= 0.9 * n for d, n in zip(days, FULL)]
            (runs / f"nodes_{year}_{dur}h.json").write_text(json.dumps(doc))
    return tmp_path


def test_percentile_counts_nodes_at_or_below():
    p = percentiles([{"code": "a", "rev": 10}, {"code": "b", "rev": 20}, {"code": "c", "rev": 20}, {"code": "d", "rev": 30}])
    assert p == {"a": 25.0, "b": 75.0, "c": 75.0, "d": 100.0}


def test_reports_have_the_contract_shape(tmp_path):
    reports, top = build(load_runs(_runs(tmp_path) / "runs"))
    assert sorted(reports) == ["HB_WEST", "LZ_WEST", "NODE_A", "NODE_B", "NODE_C"]
    a = reports["NODE_A"]
    assert (a["kind"], a["hub"], a["lz"], a["county"], a["through"]) == ("node", "HB_WEST", "LZ_WEST", "Ector", "2026-12-10")
    assert list(a["years"]) == ["2024", "2025", "2026"] and set(a["years"]["2025"]) == {"2"}
    assert a["pct"] == {"2": {"2024": 100.0, "2025": 100.0, "2026": 100.0}}
    assert reports["NODE_C"]["pct"]["2"]["2025"] == round(100 / 3, 3)
    assert reports["HB_WEST"]["kind"] == "hub" and reports["HB_WEST"]["pct"] == {"2": {}} and reports["HB_WEST"]["premium"] == {"2": []}
    assert reports["LZ_WEST"]["kind"] == "zone" and reports["LZ_WEST"]["hub"] == "HB_WEST"


def test_months_that_are_not_complete_are_null(tmp_path):
    reports, _ = build(load_runs(_runs(tmp_path) / "runs"))
    assert reports["NODE_A"]["years"]["2026"]["2"]["pf"][11] is None  # 10 of 31 days of December
    assert reports["NODE_A"]["years"]["2026"]["2"]["plan"][10] is not None
    c = reports["NODE_C"]["years"]["2025"]["2"]
    assert c["pf"][1] is None and c["plan"][1] is None and c["pf"][0] is not None


def test_premium_is_node_minus_hub_for_complete_months_only(tmp_path):
    reports, _ = build(load_runs(_runs(tmp_path) / "runs"))
    prem = dict(reports["NODE_A"]["premium"]["2"])
    assert prem["2024-01"] == round(3.0 - 1.0, 2) and prem["2024-12"] == round(3.0 * 2.1 - 1.0 * 2.1, 2)
    assert "2026-12" not in prem and "2026-11" in prem
    assert "2025-02" not in dict(reports["NODE_C"]["premium"]["2"]) and "2025-02" in prem
    assert [p[0] for p in reports["NODE_A"]["premium"]["2"]] == sorted(p[0] for p in reports["NODE_A"]["premium"]["2"])


def test_range_uses_complete_months_and_is_null_without_history(tmp_path):
    reports, _ = build(load_runs(_runs(tmp_path) / "runs"))
    a = reports["NODE_A"]["range"]["2"]
    assert a["years"] == [2024, 2025, 2026] and a["months"] == 35  # December 2026 is not complete
    p90, p50, p10 = a["plan"]
    assert p90 <= p50 <= p10 and a["pf"][1] > a["plan"][1]
    c = reports["NODE_C"]["range"]["2"]
    assert c["months"] == 34
    # a duration with no file has no entry in the files, but the key exists with no range
    assert reports["NODE_A"]["range"] == {"2": a}


def test_top_list_is_sorted_by_plan_p50(tmp_path):
    reports, top = build(load_runs(_runs(tmp_path) / "runs"))
    assert [t["code"] for t in top] == ["NODE_A", "NODE_B", "NODE_C"]
    assert top[0] == {"code": "NODE_A", "hub": "HB_WEST", "county": "Ector", "p50": reports["NODE_A"]["range"]["2"]["plan"][1], "pct": 100.0}


def test_top_list_skips_nodes_without_the_latest_year(tmp_path):
    data = _runs(tmp_path)
    doc = json.loads((data / "runs" / "nodes_2026_2h.json").read_text())
    doc["nodes"] = [n for n in doc["nodes"] if n["code"] != "NODE_A"]
    (data / "runs" / "nodes_2026_2h.json").write_text(json.dumps(doc))
    reports, top = build(load_runs(data / "runs"))
    assert "NODE_A" in reports and [t["code"] for t in top] == ["NODE_B", "NODE_C"]


def test_write_all_files_index_meta_and_determinism(tmp_path):
    data = _runs(tmp_path)
    (data / "meta.json").write_text(json.dumps({"generated": "2026-12-11", "through": {"prices": "2026-12-10", "queue": "2026-11-30"}}))
    write_all(data)
    first = {p.name: p.read_bytes() for p in (data / "reports" / "nodes").glob("*.json")}
    write_all(data)
    assert first == {p.name: p.read_bytes() for p in (data / "reports" / "nodes").glob("*.json")}
    idx = json.loads((data / "reports" / "index.json").read_text())
    assert idx["codes"] == sorted(first_name[:-5] for first_name in first) and idx["durations"] == [2]
    runs = json.loads((data / "runs" / "index.json").read_text())
    assert runs["files"][-1] == {"year": 2026, "dur": 2, "partial": True, "through": "2026-12-10", "file": "nodes_2026_2h.json"}
    meta = json.loads((data / "meta.json").read_text())
    assert meta["through"] == {"prices": "2026-12-10", "queue": "2026-11-30", "nodeRuns": "2026-12-10"} and meta["generated"] == "2026-12-12"
    assert json.loads((data / "reports" / "top.json").read_text())[0]["code"] == "NODE_A"
    r = json.loads((data / "reports" / "nodes" / "NODE_A.json").read_text())
    assert r["source"] and r["asOf"] == "2026-12-10" and r["generated"] == "2026-12-12"


def test_a_location_that_left_the_runs_loses_its_report(tmp_path):
    data = _runs(tmp_path)
    stale = data / "reports" / "nodes" / "OLD.json"
    stale.parent.mkdir(parents=True)
    stale.write_text("{}")
    write_all(data)
    assert not stale.exists()


def test_county_comes_from_the_geo_index_when_the_run_file_has_none(monkeypatch):
    monkeypatch.setattr(br, "_COUNTY", {"NODE_X": "Maverick"})
    assert br.county_of("NODE_X", {"county": None}) == "Maverick"
    assert br.county_of("NODE_X", {"county": "Ector"}) == "Ector"  # the run file wins
    assert br.county_of("NODE_Y", {}) is None
