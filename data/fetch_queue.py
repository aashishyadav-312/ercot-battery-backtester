"""ERCOT battery storage in the generator interconnection queue, from the monthly GIS report, for the nearby-batteries card.

Source: ERCOT "Generator Interconnection Status" (GIS) report, product PG7-200-ER,
https://www.ercot.com/mp/data-products/data-product-details?id=PG7-200-ER (checked 2026-12-12). It is public: no login.
The file list comes from ERCOT's document service (report type 15933), which also holds the "Co-located Battery
Identification Report"; only files named GIS_Report_<Month><Year> are read. One xlsx a month, published in the first days
of the month and describing the month before.

From the sheets "Project Details - Large Gen" and "Project Details - Small Gen" it keeps rows with Technology "BA"
(batteries). Rows with Fuel "OTH" and Technology "OT" (the Texas high-speed rail traction substations) are not storage
and are left out. Rows with zero MW are the load side of a storage pair ("SLF" rows) and are left out and counted.
Only projects that have asked for a full interconnection study are in the report (ERCOT confidentiality rule), and
inactive projects are not in it.

Output (`results/v7/assets/queue.json`): one row per INR with `inr, name, owner, county, mw, cod ("YYYY-MM" or null),
stage` (ERCOT's study-phase text), `ia` (true when an interconnection agreement is signed), `size` ("large" or "small").
The file holds no timestamp, so the same workbook always gives the same bytes. Rows carry no coordinates: the report has
none, so `scripts/build_assets.py` places them at their county centre and marks them approximate.

If the report cannot be fetched or read, the old queue.json stays in place, `queue.error.json` records why, and the
build continues with EIA-860M units only. A good run deletes `queue.error.json`.

CLI:
    python -m data.fetch_queue                      # download the newest GIS report
    python -m data.fetch_queue --file data/raw/x.xlsx --asof 2026-11-30   # use a workbook downloaded by hand
"""

from __future__ import annotations

import argparse
import calendar
import io
import json
import logging
import re
import zipfile
from datetime import date, datetime
from pathlib import Path

import pandas as pd
import requests

log = logging.getLogger(__name__)

PAGE_URL = "https://www.ercot.com/mp/data-products/data-product-details?id=PG7-200-ER"
LIST_URL = "https://www.ercot.com/misapp/servlets/IceDocListJsonWS?reportTypeId=15933"
DOWNLOAD_URL = "https://www.ercot.com/misdownload/servlets/mirDownload?doclookupId={doc_id}"
RAW_DIR = Path(__file__).resolve().parent / "raw"
ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "results" / "v7" / "assets" / "queue.json"
ERROR_PATH = OUT_PATH.with_name("queue.error.json")
HEADERS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36"}
MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
GIS_NAME_RE = re.compile(r"^GIS[_ ]?Report[_ ]?([A-Za-z]+?)[_ ]?(\d{4})$", re.IGNORECASE)
SHEETS = {"Project Details - Large Gen": "large", "Project Details - Small Gen": "small"}
BATTERY_TECH = "BA"


def _get(url: str) -> requests.Response:
    """GET with one retry."""
    last: Exception | None = None
    for _ in range(2):
        try:
            r = requests.get(url, headers=HEADERS, timeout=120)
            r.raise_for_status()
            return r
        except requests.RequestException as e:  # noqa: PERF203
            last = e
            log.warning("retrying %s: %s", url, e)
    raise RuntimeError(f"could not download {url}: {last}")


def _month_number(word: str) -> int | None:
    w = word.lower()
    for i, name in enumerate(MONTHS):
        if len(w) >= 3 and name.startswith(w):
            return i + 1
    return None


def gis_reports(listing: dict) -> list[dict]:
    """GIS reports from the document service answer, newest month first: [{name, doc_id, month 'YYYY-MM', published}]."""
    docs = listing.get("ListDocsByRptTypeRes", {}).get("DocumentList", [])
    if isinstance(docs, dict):
        docs = [docs]
    out = []
    for d in docs:
        d = d.get("Document", d)
        if str(d.get("Extension", "")).lower() != "xlsx":
            continue
        m = GIS_NAME_RE.match(str(d.get("FriendlyName", "")).strip())
        mon = _month_number(m.group(1)) if m else None
        if not m or not mon:
            continue
        out.append({"name": d["FriendlyName"], "doc_id": str(d["DocID"]), "month": f"{int(m.group(2)):04d}-{mon:02d}", "published": str(d.get("PublishDate", ""))})
    return sorted(out, key=lambda r: (r["month"], r["published"]), reverse=True)


def download_latest() -> tuple[bytes, dict]:
    """(workbook bytes, report info) for the newest GIS report that is a real workbook."""
    reports = gis_reports(_get(LIST_URL).json())
    if not reports:
        raise RuntimeError("no GIS_Report files in the ERCOT document list " + LIST_URL)
    for rep in reports[:3]:
        r = _get(DOWNLOAD_URL.format(doc_id=rep["doc_id"]))
        if zipfile.is_zipfile(io.BytesIO(r.content)):
            return r.content, rep
        log.info("%s is not a workbook, trying the month before", rep["name"])
    raise RuntimeError("none of the newest GIS reports downloaded as a workbook")


def _clean(v) -> str | None:
    if v is None or (isinstance(v, float) and pd.isna(v)) or v is pd.NaT:
        return None
    s = str(v).strip()
    return s or None


def _num(v) -> float | None:
    x = pd.to_numeric(v, errors="coerce")
    return None if pd.isna(x) else float(x)


def _cod(v) -> str | None:
    """Projected COD as 'YYYY-MM'. ERCOT's placeholder 1-1-1900 means no date."""
    if v is None or pd.isna(v):
        return None
    try:
        d = pd.Timestamp(v)
    except (ValueError, TypeError):
        return None
    if d.year <= 1901:
        return None
    return f"{d.year:04d}-{d.month:02d}"


def as_of_from_workbook(source) -> str | None:
    """Last day of the reported month, from the Contents sheet line 'GIM Activity:  Nov 01, 2026 to Nov 30, 2026'."""
    try:
        sheet = pd.read_excel(source, sheet_name="Contents", header=None, nrows=30)
    except (ValueError, KeyError):
        return None
    for v in sheet.iloc[:, 0].dropna().astype(str):
        m = re.search(r"GIM Activity:\s*[A-Za-z]{3,9} \d{1,2}, \d{4} to ([A-Za-z]{3,9}) (\d{1,2}), (\d{4})", v)
        mon = _month_number(m.group(1)) if m else None
        if m and mon:
            return f"{int(m.group(3)):04d}-{mon:02d}-{int(m.group(2)):02d}"
    return None


def as_of_from_month(month: str) -> str:
    y, m = int(month[:4]), int(month[5:7])
    return f"{y:04d}-{m:02d}-{calendar.monthrange(y, m)[1]:02d}"


def _read_details(source, sheet: str) -> pd.DataFrame:
    """Rows of one details sheet. The header sits on the row whose first cell is exactly 'INR'; columns are read by name
    (first one wins when a name repeats) so a column ERCOT adds or moves does not shift the others."""
    raw = pd.read_excel(source, sheet_name=sheet, header=None)
    hdr = raw.index[raw.iloc[:, 0].astype(str).str.strip() == "INR"]
    if len(hdr) == 0:
        raise ValueError(f"sheet {sheet!r}: no 'INR' header row")
    names = [str(c).strip() for c in raw.iloc[hdr[0]]]
    keep: dict[str, int] = {}
    for i, n in enumerate(names):
        keep.setdefault(n, i)
    df = raw.iloc[hdr[0] + 1 :].copy()
    df.columns = range(df.shape[1])
    df = df.dropna(subset=[0])
    need = ["INR", "Project Name", "Interconnecting Entity", "County", "Projected COD", "Fuel", "Technology", "Capacity (MW)"]
    missing = [n for n in need if n not in keep]
    if missing:
        raise ValueError(f"sheet {sheet!r}: missing columns {missing}")
    out = pd.DataFrame({n: df[keep[n]] for n in need})
    for opt in ("GIM Study Phase", "IA Signed"):
        out[opt] = df[keep[opt]] if opt in keep else None
    return out.reset_index(drop=True)


def parse_queue(source) -> tuple[list[dict], dict]:
    """Battery rows of the Large and Small Gen sheets -> (rows sorted by INR, counts)."""
    counts = {"rows_in": 0, "dropped_not_battery": 0, "dropped_zero_mw": 0, "dropped_duplicate_inr": 0}
    rows: dict[str, dict] = {}
    for sheet, size in SHEETS.items():
        try:
            df = _read_details(source, sheet)
        except ValueError as e:
            if size == "large":
                raise
            log.warning("%s", e)  # the small-generator sheet is optional
            continue
        counts["rows_in"] += len(df)
        for _, r in df.iterrows():
            if _clean(r["Technology"]) != BATTERY_TECH:
                counts["dropped_not_battery"] += 1
                continue
            mw = _num(r["Capacity (MW)"])
            if mw is None or mw <= 0:
                counts["dropped_zero_mw"] += 1
                continue
            inr = _clean(r["INR"]) or ""
            if inr in rows:
                counts["dropped_duplicate_inr"] += 1
                continue
            stage = _clean(r["GIM Study Phase"])
            signed_date = r["IA Signed"] is not None and not pd.isna(r["IA Signed"]) and pd.Timestamp(r["IA Signed"]).year > 1901
            ia = bool(signed_date or (stage and re.search(r"(?<!No )\bIA\b", stage)))
            rows[inr] = {"inr": inr, "name": _clean(r["Project Name"]) or inr, "owner": _clean(r["Interconnecting Entity"]) or "",
                         "county": _clean(r["County"]) or "", "mw": round(mw, 2), "cod": _cod(r["Projected COD"]),
                         "stage": stage, "ia": ia, "size": size}
    return sorted(rows.values(), key=lambda x: x["inr"]), counts


def build(source, asof: str, report: str, url: str) -> dict:
    rows, counts = parse_queue(source)
    return {
        "source": "ERCOT Generator Interconnection Status (GIS) report, PG7-200-ER, battery storage projects (technology BA)",
        "sourceUrl": url,
        "report": report,
        "asOf": asof,
        "scope": "Projects that have requested a full interconnection study; inactive projects excluded. No coordinates in the report. "
        "ia is true when an interconnection agreement is signed.",
        "dropped": counts,
        "count": len(rows),
        "projects": rows,
    }


def write(out: dict, path: Path = OUT_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    path.with_name("queue.error.json").unlink(missing_ok=True)


def record_failure(reason: str, path: Path = OUT_PATH) -> None:
    """Keep the old queue.json and say why it was not refreshed. build_assets.py shows this in the data sources."""
    p = path.with_name("queue.error.json")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"reason": reason[:500], "on": date.today().isoformat()}, separators=(",", ":")) + "\n")


def main(argv: list[str] | None = None) -> dict | None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--file", help="use this workbook instead of downloading (put hand-downloaded files in data/raw/)")
    ap.add_argument("--asof", help="YYYY-MM-DD to record with --file when the workbook has no 'GIM Activity' line")
    ap.add_argument("--out", default=str(OUT_PATH))
    a = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    out_path = Path(a.out)
    try:
        if a.file:
            content = Path(a.file).read_bytes()
            report, url, month = Path(a.file).name, PAGE_URL, None
        else:
            content, rep = download_latest()
            RAW_DIR.mkdir(parents=True, exist_ok=True)
            (RAW_DIR / f"{rep['name']}.xlsx").write_bytes(content)
            report, url, month = rep["name"], DOWNLOAD_URL.format(doc_id=rep["doc_id"]), rep["month"]
        asof = a.asof or as_of_from_workbook(io.BytesIO(content)) or (as_of_from_month(month) if month else None)
        if not asof:
            raise RuntimeError("could not read the report month: pass --asof YYYY-MM-DD")
        datetime.strptime(asof, "%Y-%m-%d")
        out = build(io.BytesIO(content), asof, report, url)
        if out["count"] == 0:
            raise RuntimeError("the GIS report parsed to zero battery projects: layout changed?")
    except Exception as e:  # noqa: BLE001  any failure must leave the old file alone and say why
        record_failure(f"{type(e).__name__}: {e}", out_path)
        print(f"GIS queue NOT refreshed: {e}")
        return None
    write(out, out_path)
    print(f"{out['report']} (as of {out['asOf']}): {out['count']} battery projects, {sum(p['mw'] for p in out['projects']):,.0f} MW, "
          f"{sum(1 for p in out['projects'] if p['ia'])} with a signed interconnection agreement")
    print(f"dropped: {out['dropped']}")
    print(f"wrote {out_path}")
    return out


if __name__ == "__main__":
    main()
