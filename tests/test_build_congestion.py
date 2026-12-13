"""scripts.build_congestion on a tiny synthetic data-live folder: files, shapes, association, projects, determinism."""

import json
from pathlib import Path

import numpy as np
import pandas as pd

from data import price_files
from scripts import build_congestion as bc

START = pd.Timestamp("2025-01-01 06:00", tz="UTC")
N = 4 * 96  # four days of 15-minute intervals


def _rt_prices(values):
    return pd.DataFrame({"interval_start_utc": pd.date_range(START, periods=N, freq="15min"), "price": values})


def _da():
    return pd.DataFrame({"interval_start_utc": pd.date_range(START, periods=96, freq="60min"), "price": np.full(96, 30.0)})


def _make_data(tmp: Path) -> Path:
    data = tmp / "live"
    folder = data / "prices" / "nodes" / "2025"
    hub = np.full(N, 30.0)
    drive = np.zeros(N)
    drive[:100] = 1.0  # the constraint binds in the first 100 intervals (25 hours)
    node_a = hub + 20.0 * drive
    node_b = hub.copy()  # unaffected
    for code, vals in (("HB_WEST", hub), ("NODE_A", node_a), ("NODE_B", node_b)):
        price_files.write(folder / f"{code}.ebp", code, 2025, _rt_prices(vals), _da())
    locs = [
        {"code": "HB_WEST", "kind": "hub", "zone": None, "bytes": 1},
        {"code": "NODE_A", "kind": "node", "zone": "LZ_WEST", "bytes": 1},
        {"code": "NODE_B", "kind": "node", "zone": "LZ_WEST", "bytes": 1},
        {"code": "NODE_Z", "kind": "node", "zone": "LZ_WEST", "bytes": 1},  # listed, file missing: skipped
    ]
    (data / "prices" / "nodes" / "index.json").write_text(
        json.dumps({"years": {"2025": {"through": "2025-01-04", "count": 4, "bytes": 1, "locations": locs}}})
    )
    (data / "meta.json").write_text(json.dumps({"generated": "2026-12-12", "through": {"prices": "2025-01-04"}}))
    return data


def _rt_constraints():
    rows = []
    for i in range(100):  # three SCED runs in each of the first 100 intervals
        for k in range(3):
            rows.append({"t_utc": START + pd.Timedelta(f"{15 * i + 5 * k + 1}min"), "constraint": "LINE_A", "monitored": "MULBERRY_OTHER",
                         "contingency": "BASE CASE", "shadow_price": 8.0, "limit": 100.0, "flow": 100.0,
                         "from_station": "MULBER1", "to_station": "OTHER", "from_kv": 138.0, "to_kv": 138.0})
    return pd.DataFrame(rows)


def _projects(tmp: Path) -> Path:
    p = tmp / "tpit.json"
    p.write_text(json.dumps({"asOf": "2025-01-01", "projects": [
        {"id": "10", "title": "Mulberry rebuild", "owner": "X", "status": "planned", "inService": "2026-05-01", "dateKind": "projected",
         "datePassed": False, "kv": 138, "counties": ["Harris"], "from": "Mulberry", "to": "Mulberry", "stations": ["MULBERRY"], "sheet": "planned"},
        {"id": "11", "title": "Elsewhere", "owner": "Y", "status": "planned", "inService": None, "dateKind": None, "datePassed": False,
         "kv": 138, "counties": ["Bell"], "from": "Nowhere", "to": "Nowhere", "stations": ["NOWHERE"], "sheet": "future"},
    ]}))
    return p


def _run(tmp: Path, data: Path, **kw):
    empty_da = _rt_constraints().iloc[:0]
    return bc.build(data, rt_all=_rt_constraints(), da_all=empty_da, tpit_file=_projects(tmp), units_file=tmp / "none.json", **kw)


def test_build_writes_the_shared_files(tmp_path):
    data = _make_data(tmp_path)
    r = _run(tmp_path, data)
    c = json.loads((data / "congestion" / "constraints_2025.json").read_text())
    assert c["format"] == 1 and c["year"] == 2025 and c["generated"] == "2026-12-12" and c["asOf"] == "2025-01-04"
    assert [x["id"] for x in c["constraints"]] == ["LINE_A"]
    line = c["constraints"][0]
    assert line["hoursYear"] == 25.0 and line["hours"][0] == 25.0 and len(line["hours"]) == 12 and line["monitored"] == "MULBERRY_OTHER"
    n = json.loads((data / "congestion" / "nodes_2025.json").read_text())
    assert set(n["nodes"]) == {"NODE_A"}  # NODE_B has no basis, NODE_Z has no file, the hub is not a node
    top = n["nodes"]["NODE_A"][0]
    assert top["c"] == "LINE_A" and abs(top["lift"] - 20.0) < 1e-6
    assert abs(top["share"] - 100 / N) < 1e-4 and abs(top["contribution"] - 20.0 * 100 / N) < 1e-2 and top["hours"] == 25.0
    p = json.loads((data / "congestion" / "projects.json").read_text())
    assert [x["id"] for x in p["projects"]] == ["10"]  # the Bell County project matches nothing
    assert p["projects"][0]["matched"] == [{"c": "LINE_A", "kind": "element"}]
    idx = json.loads((data / "congestion" / "index.json").read_text())
    assert idx["years"] == [2025] and idx["through"] == "2025-01-04" and idx["projectsAsOf"] == "2025-01-01"
    assert json.loads((data / "meta.json").read_text())["through"]["congestion"] == "2025-01-04"
    assert r["built"][2025]["nodes"] == 1 and r["projects"]["element"] == 1


def test_build_is_deterministic_and_current_year_only_keeps_old_years(tmp_path):
    data = _make_data(tmp_path)
    _run(tmp_path, data)
    first = {p.name: p.read_bytes() for p in (data / "congestion").iterdir()}
    _run(tmp_path, data)
    assert {p.name: p.read_bytes() for p in (data / "congestion").iterdir()} == first
    _run(tmp_path, data, current_year_only=True)
    assert {p.name: p.read_bytes() for p in (data / "congestion").iterdir()} == first
    # a past year already on disk still feeds the index
    (data / "congestion" / "constraints_2024.json").write_text(json.dumps({"constraints": []}))
    _run(tmp_path, data, current_year_only=True)
    assert json.loads((data / "congestion" / "index.json").read_text())["years"] == [2024, 2025]
