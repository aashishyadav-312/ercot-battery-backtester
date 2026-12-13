import io
import json
from datetime import date, datetime

import openpyxl

from data import fetch_tpit as t

HEADER = [
    "ERCOT Project Number", "Project Title (text, please start with location name first)", "Project Description (text)",
    "Comments/Reasons for Delays/Changes/Speedup (text) (Optional)", 'Terminal "from" Location', 'Terminal "to" Location',
    'Transmission Status "under construction, planned or conceptual"', "Associated Projects (project number) (Optional)",
    "Transmission Owner (text)", "TSP/Company Contact", "Transmission Owner Project Number (Optional)",
    "Projected In-Service Date (Month/Yr)", "Actual In-Service Date (Month/Yr)", "Service Level kV",
    "County Location for Substation or Starting Point for a Line", "County Location for Ending Point for a Line (Optional for Substation projects)",
]


def row(pid, title, frm, to, status, projected, actual, kv, county, county_b=None, desc=None, owner="Oncor"):
    return [pid, title, desc, None, frm, to, status, None, owner, "x_x000D_\ny", None, projected, actual, kv, county, county_b]


def make_workbook(planned, future, completed, title="OCTOBER BASE FOR TRANSMISSION OWNER SUBMISSION FILE - TPIT FUTURE PROJECTS AS OF 10/1/2026"):
    wb = openpyxl.Workbook()
    wb.active.title = "ImprovementCostSummary10232026"
    for name, rows in (("PlannedTPIT100126NoCost", planned), ("FutureTPIT100126NoCost", future), ("CompletedTPIT100126NoCost", completed)):
        ws = wb.create_sheet(name)
        ws.append([title])
        ws.append(HEADER)
        for r in rows:
            ws.append(r)
    wb.create_sheet("CancelledTPIT100126NoCost").append(["x"])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


D = datetime
PLANNED = [
    row("1001", "Big Spring: new 345 kV line", "Big Spring", "Moss Switch (bus # 123)", "Under Construction", D(2027, 3, 15), None, 345, "Howard", "Ector County"),
    row("1002", "Stale date", "Perry", None, "Planned", D(2026, 2, 1), None, 138, "Falls"),
    row("1003", "Far past, no actual date", "Old", None, "Planned", D(2025, 4, 23), None, 138, "Pecos"),
    row("1004", "Done early", "Early", None, "Planned", D(2026, 12, 1), D(2026, 9, 20), 138, "Hale"),
]
FUTURE = [
    row("2001", "Placeholder actual", "West Texas Hub", None, "Conceptual", D(2030, 1, 1), D(9999, 1, 1), 765, "Pecos, Reeves and Ward"),
    row("1001", "Same number as Planned", "Elsewhere", None, "Planned", D(2029, 1, 1), None, 138, "Bexar"),
    row("2002", None, "Twin Buttes", "Mulberry", "Planned", D(2028, 6, 1), None, None, "Tom Green"),
]
COMPLETED = [
    row("3001", "Reconductor", "Hargrove", "Mulberry Creek", "In-Service", D(2026, 3, 1), D(2026, 3, 12), 138, "Nolan"),
    row("3002", "Too old", "Ancient", None, "In-Service", D(2025, 1, 1), D(2025, 1, 10), 138, "Nolan"),
    row("3003", "No actual, projected inside window", "Mid", None, "Planned", D(2026, 6, 1), None, 69, "Bell"),
    row("1004", "Same number as Planned", "Early", None, "In-Service", D(2026, 9, 1), D(2026, 9, 20), 138, "Hale"),
]


def parsed():
    rows, counts = t.parse_projects(make_workbook(PLANNED, FUTURE, COMPLETED), date(2026, 10, 1))
    return {r["id"]: r for r in rows}, counts


def test_as_of_from_title():
    assert t.as_of_from_workbook(make_workbook(PLANNED, FUTURE, COMPLETED)) == date(2026, 10, 1)


def test_which_projects_are_kept():
    by, counts = parsed()
    assert sorted(by) == ["1001", "1002", "1004", "2001", "2002", "3001", "3003"]
    assert counts["dropped_too_old"] == 2 and counts["dropped_duplicate"] == 2 and counts["date_passed_kept"] == 1


def test_duplicate_number_keeps_completed_then_planned():
    by, _ = parsed()
    assert by["1004"]["sheet"] == "completed" and by["1004"]["status"] == "in_service"
    assert by["1001"]["sheet"] == "planned" and by["1001"]["inService"] == "2027-03-15"


def test_date_passed_flag_and_kinds():
    by, _ = parsed()
    assert by["1002"]["datePassed"] is True and by["1002"]["dateKind"] == "projected" and by["1002"]["status"] == "planned"
    assert by["1001"]["datePassed"] is False
    assert by["3001"]["dateKind"] == "actual" and by["3001"]["inService"] == "2026-03-12"
    assert by["3003"]["dateKind"] == "projected" and by["3003"]["status"] == "planned"
    assert by["2001"]["dateKind"] == "projected" and by["2001"]["inService"] == "2030-01-01"  # 9999 actual date is ERCOT's blank


def test_fields_counties_and_stations():
    by, _ = parsed()
    a = by["1001"]
    assert (a["owner"], a["kv"], a["status"], a["from"], a["to"]) == ("Oncor", 345, "under_construction", "Big Spring", "Moss Switch (bus # 123)")
    assert a["counties"] == ["Howard", "Ector"] and a["stations"] == ["BIGSPRING", "MOSS"]
    assert by["2001"]["counties"] == ["Pecos", "Reeves", "Ward"]
    assert by["2002"]["title"] == "Twin Buttes" and by["2002"]["kv"] is None
    assert "_x000D_" not in json.dumps(by)


def test_station_normalisation():
    n = t.normalize_station
    assert n("Twin Buttes Switch (bus # 3831)") == "TWINBUTTES"
    assert n("59420 Filter Plant") == "FILTERPLANT"
    assert n("Lake Whitney 345 kV Substation") == "LAKEWHITNEY"
    assert n(None) == "" and n("5211") == ""
    assert t.station_keys("59420 Filter Plant, 59500 South Plant", None, "Mobile substation") == ["FILTERPLANT", "MOBILE", "SOUTHPLANT"]


def test_station_matching():
    keys = ["MULBERRY", "TWINBUTTES", "SAGE", "BLUFFCREEK"]
    assert t.station_matches("MULBER1", keys)
    assert t.station_matches("TWINBU1", keys)
    assert t.station_matches("SAGE", keys)
    assert not t.station_matches("SAG", keys)       # three letters: never
    assert not t.station_matches("BLUF_C", keys)    # four-letter stems must equal a key
    assert not t.station_matches("HARGRO", keys) and not t.station_matches(None, keys)


def test_newest_link_picks_latest_public_file():
    html = (
        '<a href="/files/docs/2022/03/02/ERCOT-September-TPIT-No-Cost-090126.xlsx">a</a>'
        '<a href="https://www.ercot.com/files/docs/2022/03/02/ERCOT-October-TPIT-No-Cost-100126.xlsx">b</a>'
        '<a href="/files/docs/2022/03/02/ERCOT-November-TPIT-110126.xlsx">c (full version)</a>'
    )
    assert t.newest_link(html).endswith("ERCOT-October-TPIT-No-Cost-100126.xlsx")
    assert t.newest_link(html.replace("-No-Cost", "")).endswith("ERCOT-November-TPIT-110126.xlsx")


def test_build_is_deterministic(tmp_path):
    a = t.build(make_workbook(PLANNED, FUTURE, COMPLETED), date(2026, 10, 1), "https://x/y.xlsx")
    b = t.build(make_workbook(PLANNED, FUTURE, COMPLETED), date(2026, 10, 1), "https://x/y.xlsx")
    assert a == b and a["count"] == 7 and a["asOf"] == "2026-10-01"
    assert [p["inService"] for p in a["projects"]] == sorted(p["inService"] for p in a["projects"])
    out = tmp_path / "congestion" / "tpit_projects.json"
    t.record_failure("boom", out)
    assert (tmp_path / "congestion" / "tpit_projects.error.json").exists()
    t.write(a, out)
    assert not (tmp_path / "congestion" / "tpit_projects.error.json").exists()
    assert json.loads(out.read_text())["count"] == 7


def test_main_with_file_keeps_old_output_on_failure(tmp_path):
    good = tmp_path / "g.xlsx"
    good.write_bytes(make_workbook(PLANNED, FUTURE, COMPLETED).read())
    out = tmp_path / "o" / "p.json"
    assert t.main(["--file", str(good), "--out", str(out)])["count"] == 7
    before = out.read_bytes()
    bad = tmp_path / "b.xlsx"
    bad.write_bytes(b"not a workbook")
    assert t.main(["--file", str(bad), "--out", str(out)]) is None
    assert out.read_bytes() == before and (out.parent / "tpit_projects.error.json").exists()
