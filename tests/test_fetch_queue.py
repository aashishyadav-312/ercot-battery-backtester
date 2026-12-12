import io
import json

import openpyxl
import pytest

from data import fetch_queue as f

HEADER = ["INR", "Project Name", "GIM Study Phase", "Interconnecting Entity", "POI Location", "County", "CDR Reporting Zone", "Projected COD",
          "Fuel", "Technology", "Capacity (MW)", None, "Screening Study Started", "IA Signed"]


def row(inr, name, phase, entity, county, cod, fuel, tech, mw, ia=None):
    return [inr, name, phase, entity, "POI", county, "WEST", cod, fuel, tech, mw, None, None, ia]


def make_workbook(rows, small_rows=(), title="GIM Activity:  Nov 01, 2026 to Nov 30, 2026") -> io.BytesIO:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Contents"
    ws["A7"] = title
    for name, data in (("Project Details - Large Gen", rows), ("Project Details - Small Gen", small_rows)):
        s = wb.create_sheet(name)
        s["A7"] = "GIM Project Details"
        s["A9"] = "NOTES: some text row that is not a header"
        for _ in range(3):
            s.append([])
        s.append(HEADER)
        for r in data:
            s.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


LARGE = [
    row("21INR0001", "Alpha Storage", "SS Completed, FIS Completed, IA", "Alpha LLC", "Ector", "2027-06-01", "OTH", "BA", 200.5, "2024-04-29"),
    row("21INR0002", "Beta Storage", "SS Completed, FIS Started, No IA", "Beta LLC", "Pecos", "2029-01-15", "OTH", "BA", 100),
    row("21INR0003", "Wind Farm", "SS Completed, FIS Started, No IA", "Wind LLC", "Pecos", "2027-01-01", "WIN", "WT", 300),
    row("21INR0004", "High Speed Rail TPSS", "SS Completed, FIS Started, No IA", "Rail", "Harris", "2028-01-01", "OTH", "OT", 50),
    row("21INR0005", "Gamma SLF", "SS Completed, FIS Started, No IA", "Gamma LLC", "Ward", "2028-01-01", "OTH", "BA", 0),
    row("21INR0006", "Legacy Storage", "SS Completed, FIS Completed, IA", "Legacy", "Ward", "1900-01-01", "OTH", "BA", 50),
]
SMALL = [row("24INR0100", "Small BESS", None, "Small LLC", "Bexar", "2027-03-01", "OTH", "BA", 9.9, "2025-02-01")]


def test_parse_keeps_batteries_only():
    rows, counts = f.parse_queue(make_workbook(LARGE, SMALL))
    assert [r["inr"] for r in rows] == ["21INR0001", "21INR0002", "21INR0006", "24INR0100"]
    assert counts == {"rows_in": 7, "dropped_not_battery": 2, "dropped_zero_mw": 1, "dropped_duplicate_inr": 0}


def test_fields_cod_and_agreement_flag():
    rows, _ = f.parse_queue(make_workbook(LARGE, SMALL))
    by = {r["inr"]: r for r in rows}
    a = by["21INR0001"]
    assert (a["name"], a["owner"], a["county"], a["mw"], a["cod"], a["ia"], a["size"]) == ("Alpha Storage", "Alpha LLC", "Ector", 200.5, "2027-06", True, "large")
    assert a["stage"] == "SS Completed, FIS Completed, IA"
    assert by["21INR0002"]["ia"] is False  # "No IA" does not count
    assert by["21INR0006"]["cod"] is None  # 1-1-1900 means no date
    small = by["24INR0100"]
    assert small["size"] == "small" and small["ia"] is True and small["stage"] is None  # small sheet: signed date only


def test_missing_required_column_is_an_error():
    wb = make_workbook(LARGE)
    wb2 = openpyxl.load_workbook(wb)
    for cells in wb2["Project Details - Large Gen"].iter_rows():
        for c in cells:
            if c.value == "Capacity (MW)":
                c.value = "Size"
    buf = io.BytesIO()
    wb2.save(buf)
    buf.seek(0)
    with pytest.raises(ValueError, match="missing columns"):
        f.parse_queue(buf)


def test_as_of_from_contents_and_month():
    assert f.as_of_from_workbook(make_workbook(LARGE)) == "2026-11-30"
    assert f.as_of_from_workbook(make_workbook(LARGE, title="nothing here")) is None
    assert f.as_of_from_month("2026-02") == "2026-02-28"


def test_gis_reports_picks_gis_files_newest_first():
    listing = {"ListDocsByRptTypeRes": {"DocumentList": [
        {"Document": {"FriendlyName": "Co-located_Battery_Identification_Report_November_2026", "DocID": "1", "Extension": "xlsx", "PublishDate": "2026-12-07"}},
        {"Document": {"FriendlyName": "GIS_Report_October2026", "DocID": "2", "Extension": "xlsx", "PublishDate": "2026-11-02"}},
        {"Document": {"FriendlyName": "GIS_Report_November2026", "DocID": "3", "Extension": "xlsx", "PublishDate": "2026-12-01"}},
        {"Document": {"FriendlyName": "GIS_Report_Jun2026", "DocID": "4", "Extension": "xlsx", "PublishDate": "2026-07-01"}},
        {"Document": {"FriendlyName": "GIS_Report_Dec2025", "DocID": "5", "Extension": "pdf", "PublishDate": "2026-01-01"}},
    ]}}
    reps = f.gis_reports(listing)
    assert [(r["doc_id"], r["month"]) for r in reps] == [("3", "2026-11"), ("2", "2026-10"), ("4", "2026-06")]


def test_main_writes_deterministic_file_and_clears_error(tmp_path):
    src = tmp_path / "gis.xlsx"
    src.write_bytes(make_workbook(LARGE, SMALL).getvalue())
    out = tmp_path / "queue.json"
    (tmp_path / "queue.error.json").write_text("{}")
    first = f.main(["--file", str(src), "--out", str(out)])
    data = out.read_bytes()
    assert first["asOf"] == "2026-11-30" and first["count"] == 4
    assert not (tmp_path / "queue.error.json").exists()
    f.main(["--file", str(src), "--out", str(out)])
    assert out.read_bytes() == data  # same input, same bytes


def test_failure_keeps_old_file_and_says_why(tmp_path):
    out = tmp_path / "queue.json"
    out.write_text('{"keep": true}\n')
    bad = tmp_path / "bad.xlsx"
    bad.write_text("not a workbook")
    assert f.main(["--file", str(bad), "--asof", "2026-11-30", "--out", str(out)]) is None
    assert out.read_text() == '{"keep": true}\n'
    err = json.loads((tmp_path / "queue.error.json").read_text())
    assert err["reason"]
