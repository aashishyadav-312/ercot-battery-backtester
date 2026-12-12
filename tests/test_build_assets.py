import json

from scripts import build_assets as b

COUNTIES = {"ector": (31.9, -102.5), "pecos": (30.8, -102.9), "ward": (31.5, -103.1), "harris": (29.86, -95.39)}


def eia_unit(name, county, mw, status="operating", online="2025-01", lat=31.0, lon=-102.0, mwh=None):
    return {"name": name, "owner": f"{name} LLC", "county": county, "lat": lat, "lon": lon, "mw": mw, "mwh": mwh, "status": status,
            "online": online, "ba": "ERCO"}


def q(inr, name, county, mw, cod="2027-06", ia=False, stage="SS Completed, FIS Started, No IA"):
    return {"inr": inr, "name": name, "owner": f"{name} owner", "county": county, "mw": mw, "cod": cod, "stage": stage, "ia": ia, "size": "large"}


EIA = {"release": "2026-10", "asOf": "2026-10-31", "sourceUrl": "https://example.test/eia.xlsx", "units": [
    eia_unit("Alpha Storage", "Ector", 100, mwh=200),
    eia_unit("Callisto I Energy Center", "Harris", 200, online="2025-12"),
    eia_unit("Callisto II Energy Center", "Harris", 400, status="planned", online="2027-03"),
    eia_unit("Delta BESS", "Pecos", 50, status="planned", online="2027-09"),
]}
QUEUE = {"report": "GIS_Report_November2026", "asOf": "2026-11-30", "projects": [
    q("20INR0001", "Alpha Storage", "Ector", 102, cod="2025-12"),                       # same project as the operating unit: dropped
    q("20INR0002", "Alpha Storage 2", "Ector", 100, cod="2028-01"),                     # phase 2: stays
    q("20INR0003", "Callisto II Energy Center", "Harris", 405, ia=True, stage="SS Completed, FIS Completed, IA"),  # planned: annotate
    q("20INR0004", "Callisto I Energy Center", "Harris", 200, cod="2026-03"),           # operating: dropped
    q("20INR0005", "Delta Storage", "Ward", 50),                                        # other county: stays
    q("20INR0006", "Delta Storage", "Pecos", 55, ia=True),                              # planned in Pecos: annotate
    q("20INR0007", "Brand New BESS", "Ward", 150.04, cod=None),
    q("20INR0008", "Alpha Storage", "Ector", 100, cod="2031-01"),                       # equal name but COD years after online: expansion, stays
]}


def build(overrides=None, queue=QUEUE, err=None):
    return b.build(EIA, queue, err, COUNTIES, overrides or {})


def by_inr(out):
    return {u["inr"]: u for u in out["units"] if "inr" in u}


def test_matching_rules():
    out = build()
    m = out["counts"]["matching"]
    assert (m["queue_dup_operating"], m["queue_matched_planned"], m["queue_kept"]) == (2, 2, 4)
    inrs = by_inr(out)
    assert set(inrs) == {"20INR0002", "20INR0003", "20INR0005", "20INR0006", "20INR0007", "20INR0008"}
    # annotated planned units keep EIA coordinates and are not counted twice
    planned = {u["name"]: u for u in out["units"] if u["status"] == "planned"}
    assert planned["Callisto II Energy Center"]["ia"] is True and planned["Callisto II Energy Center"]["lat"] == 31.0
    assert planned["Delta BESS"]["inr"] == "20INR0006"
    assert out["counts"]["planned"] == {"units": 2, "mw": 450.0}


def test_phase_marks_never_match():
    assert b.match_score(b.name_words("Callisto II Energy Center"), 400, eia_unit("Callisto I Energy Center", "Harris", 400)) is None
    assert b.match_score(b.name_words("Pavlov BESS2"), 10, eia_unit("Pavlov", "Hidalgo", 10)) is None


def test_queue_units_sit_at_county_centre_and_are_approximate():
    u = by_inr(build())["20INR0007"]
    assert (u["status"], u["lat"], u["lon"], u["approx"], u["source"]) == ("queue", 31.5, -103.1, "county", "ercot-gis")
    assert u["mw"] == 150.0 and u["mwh"] is None and u["online"] is None and u["ia"] is False


def test_unknown_county_is_dropped_and_counted():
    qq = {**QUEUE, "projects": [q("20INR0009", "Lost", "Nowhere", 10)]}
    out = build(queue=qq)
    assert out["counts"]["matching"]["queue_no_county"] == 1 and out["counts"]["queue"]["units"] == 0


def test_overrides():
    out = build({"match": {"20INR0005": "Delta BESS"}, "keep": ["20INR0004"], "drop": ["20INR0007"]})
    inrs = by_inr(out)
    assert "20INR0004" in inrs  # kept although it matches an operating unit
    assert "20INR0007" not in inrs  # dropped
    assert inrs["20INR0005"]["status"] == "planned" and inrs["20INR0005"]["name"] == "Delta BESS"  # forced onto it across counties
    assert out["counts"]["matching"]["queue_dropped_override"] == 1


def test_sources_and_error_note():
    out = build()
    assert [s["id"] for s in out["sources"]] == ["eia860m", "ercot-gis"] and out["asOf"] == "2026-11-30"
    assert out["generated"] == "2026-11-30T00:00:00Z"
    stale = build(err={"reason": "HTTP 503"})
    assert "HTTP 503" in stale["sources"][1]["note"]
    no_queue = build(queue=None, err={"reason": "HTTP 503"})
    assert no_queue["sources"][1]["asOf"] is None and no_queue["asOf"] == "2026-10-31"
    assert [u["status"] for u in no_queue["units"]] == ["operating", "operating", "planned", "planned"]


def test_deterministic_and_sorted():
    a, c = json.dumps(build()), json.dumps(build())
    assert a == c
    order = [u["status"] for u in build()["units"]]
    assert order == sorted(order, key=lambda s: b.STATUS_ORDER[s])


def test_main_writes_file_and_meta(tmp_path):
    eia, queue = tmp_path / "eia.json", tmp_path / "queue.json"
    eia.write_text(json.dumps(EIA))
    queue.write_text(json.dumps(QUEUE))
    counties = tmp_path / "counties.json"
    counties.write_text(json.dumps([{"name": k.title(), "lat": v[0], "lon": v[1]} for k, v in COUNTIES.items()]))
    out_dir = tmp_path / "live"
    out_dir.mkdir()
    (out_dir / "meta.json").write_text(json.dumps({"generated": "2026-12-12", "through": {"prices": "2026-12-05"}}))
    args = ["--out-dir", str(out_dir), "--eia", str(eia), "--queue", str(queue), "--counties", str(counties), "--overrides", str(tmp_path / "none.json")]
    b.main(args)
    first = (out_dir / "assets" / "batteries.json").read_bytes()
    b.main(args)
    assert (out_dir / "assets" / "batteries.json").read_bytes() == first
    meta = json.loads((out_dir / "meta.json").read_text())
    assert meta == {"generated": "2026-12-12", "through": {"prices": "2026-12-05", "queue": "2026-11-30"}}
    data = json.loads(first)
    assert data["counts"]["queue"]["units"] == 4 and data["units"][0]["source"] == "eia860m"
