"""ERCOT's own public records that name the battery behind a resource node, for the Fleet resource map (V8).

Three public ERCOT sources, no login, all through the same document service as data/fetch_queue.py:

1. Settlement Points List and Electrical Buses Mapping (NP4-160-SG, report type 10008), file Resource_Node_to_Unit_*.csv:
   resource node -> the substation of its units (BCK_RN -> BCK). Newest zip.
2. Capacity, Demand and Reserves (CDR) report, sheet "Unit Details" (https://www.ercot.com/gridinfo/resource), newest xlsx:
   one row per unit with UNIT NAME (the project's name, "JARVIS BESS U1"), INR, UNIT CODE (substation + "_" + unit,
   JAR_BES1), technology, county, zone, in-service date, installed MW. Plus the newest Co-located Battery Identification
   Report (report type 15933), sheet "Co-located Operational", which has the same unit codes for co-located batteries and is
   published monthly (the CDR is twice a year), so batteries that started after the last CDR are covered when co-located.
3. Generator Interconnection Status (GIS) reports (PG7-200-ER, report type 15933), every monthly workbook ERCOT still lists
   (2018 on): battery projects (technology BA) with INR, project name, interconnecting entity, POI, county, MW, and the
   "Commissioning Update" sheet's approval dates (energization, synchronization, commercial operation).

The resource node -> substation -> CDR unit code link is ERCOT's own, so it gives a battery's county and project name with
no guessing. The GIS reports add the interconnecting entity (the owner of record) and commissioning dates.

Output: results/v8/fleet/ercot_units.json (committed; no clock, the same downloads give the same bytes)
  { source, sources{...}, nodeSubstations{node: [substation]}, units[{code, name, inr, tech, county, zone, inService, mw, from}],
    projects[{inr, name, entity, county, mw, poi, energized, synced, cod}] }
`projects` keeps battery projects that ERCOT approved for energization, synchronization or commercial operation, or that a
CDR row names by INR (the rest are still in the queue and cannot be operating batteries).

Downloads are cached in data/raw/ercot_units/ (gitignored); a re-run reads the cache and only fetches what is new.

CLI:
    python -m data.fetch_ercot_units            # fetch what is missing, then write the json
    python -m data.fetch_ercot_units --offline  # use the cache only
"""

from __future__ import annotations

import argparse
import io
import json
import logging
import re
import zipfile
from pathlib import Path

import pandas as pd
import requests

from data.fetch_queue import DOWNLOAD_URL, HEADERS, gis_reports

log = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path(__file__).resolve().parent / "raw" / "ercot_units"
OUT = ROOT / "results" / "v8" / "fleet" / "ercot_units.json"
LIST_URL = "https://www.ercot.com/misapp/servlets/IceDocListJsonWS?reportTypeId={rtid}"
SP_LIST_RTID = 10008
GIS_RTID = 15933
RESOURCE_PAGE = "https://www.ercot.com/gridinfo/resource"
CDR_LINK = re.compile(r'href="(https://www\.ercot\.com/files/docs/(\d{4})/(\d{2})/(\d{2})/CapacityDemandandReservesReport_[A-Za-z]+\d{4}(?:_Revised)?\.xlsx)"')


def _get(url: str, timeout: int = 180) -> requests.Response:
    last: Exception | None = None
    for _ in range(3):
        try:
            r = requests.get(url, headers=HEADERS, timeout=timeout)
            r.raise_for_status()
            return r
        except requests.RequestException as e:  # noqa: PERF203
            last = e
            log.warning("retrying %s: %s", url, e)
    raise RuntimeError(f"could not download {url}: {last}")


def _docs(rtid: int) -> list[dict]:
    docs = _get(LIST_URL.format(rtid=rtid)).json().get("ListDocsByRptTypeRes", {}).get("DocumentList", [])
    docs = [docs] if isinstance(docs, dict) else docs
    return [d.get("Document", d) for d in docs]


def _cached(name: str, url: str, offline: bool) -> Path | None:
    path = CACHE / name
    if path.exists():
        return path
    if offline:
        return None
    b = _get(url).content
    if not zipfile.is_zipfile(io.BytesIO(b)):  # xlsx and zip are both zip files; an HTML error page is not
        log.warning("%s is not a zip/xlsx, skipped", url)
        return None
    CACHE.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b)
    return path


# ---------------------------------------------------------------- parsing (pure, tested)

def clean(v) -> str | None:
    if v is None or (isinstance(v, float) and pd.isna(v)) or v is pd.NaT:
        return None
    s = re.sub(r"\s+", " ", str(v)).strip()
    return s or None if s.lower() != "nan" else None


def month(v) -> str | None:
    """A date cell as 'YYYY-MM'; ERCOT's 1-1-1900 placeholder and anything unparseable give None."""
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    try:
        d = pd.Timestamp(v)
    except (ValueError, TypeError):
        return None
    return None if pd.isna(d) or d.year <= 1901 else f"{d.year:04d}-{d.month:02d}"


def day(v) -> str | None:
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    try:
        d = pd.Timestamp(v)
    except (ValueError, TypeError):
        return None
    return None if pd.isna(d) or d.year <= 1901 else d.strftime("%Y-%m-%d")


def header_frame(raw: pd.DataFrame, must: tuple[str, ...]) -> pd.DataFrame | None:
    """The rows under the first row that holds every name in `must`, with that row's cells as column names (first wins)."""
    for i in range(min(80, len(raw))):
        vals = [clean(v) or "" for v in raw.iloc[i].tolist()]
        norm = [v.replace("\n", " ").upper() for v in vals]
        if all(m.upper() in norm for m in must):
            cols, seen = [], set()
            for j, v in enumerate(norm):
                name = v if v and v not in seen else f"_{j}"
                seen.add(name)
                cols.append(name)
            df = raw.iloc[i + 1 :].copy()
            df.columns = cols
            return df
    return None


def parse_node_units(csv_bytes: bytes) -> dict[str, list[str]]:
    df = pd.read_csv(io.BytesIO(csv_bytes), dtype=str)
    out: dict[str, set] = {}
    for node, sub in zip(df["RESOURCE_NODE"], df["UNIT_SUBSTATION"]):
        if isinstance(node, str) and isinstance(sub, str):
            out.setdefault(node.strip(), set()).add(sub.strip())
    return {k: sorted(v) for k, v in sorted(out.items())}


def parse_cdr(source) -> list[dict]:
    raw = pd.read_excel(source, sheet_name="Unit Details", header=None)
    df = header_frame(raw, ("UNIT NAME", "UNIT CODE", "COUNTY"))
    if df is None:
        raise ValueError("CDR Unit Details: header row not found")
    col = {c.split(" (")[0].strip(): c for c in df.columns}
    inr = next((c for c in df.columns if c.startswith("INTERCONNECTION REQUEST")), None)
    ins = next((c for c in df.columns if c.startswith("IN-SERVICE")), None)
    cap = next((c for c in df.columns if c.startswith("INSTALLED CAPACITY")), None)
    rows = []
    for _, r in df.iterrows():
        code = clean(r[col["UNIT CODE"]])
        if not code:
            continue
        rows.append({"code": code, "name": clean(r[col["UNIT NAME"]]), "inr": clean(r[inr]) if inr else None,
                     "tech": clean(r[col["TECHNOLOGY"]]), "county": clean(r[col["COUNTY"]]), "zone": clean(r[col["ZONE"]]),
                     "inService": month(r[ins]) if ins else None, "mw": _num(r[cap]) if cap else None, "from": "cdr"})
    return rows


def parse_colocated(source) -> list[dict]:
    raw = pd.read_excel(source, sheet_name="Co-located Operational", header=None)
    df = header_frame(raw, ("Unit Name", "Unit Code"))
    if df is None:
        return []
    cap = next((c for c in df.columns if c.startswith("CAPACITY")), None)
    rows = []
    for _, r in df.iterrows():
        code = clean(r["UNIT CODE"])
        if not code:
            continue
        ins = clean(r.get("IN SERVICE"))
        rows.append({"code": code, "name": clean(r["UNIT NAME"]), "inr": None, "tech": clean(r.get("TECHNOLOGY")),
                     "county": clean(r.get("COUNTY")), "zone": clean(r.get("CDR REPORTING ZONE")),
                     "inService": f"{ins[:4]}" if ins and re.match(r"^\d{4}", ins) else None,
                     "mw": _num(r[cap]) if cap else None, "from": "colocated"})
    return rows


def _num(v) -> float | None:
    x = pd.to_numeric(v, errors="coerce")
    return None if pd.isna(x) else round(float(x), 2)


COMMISSION = {"energiz": "energized", "synchroniz": "synced", "commercial": "cod"}


def parse_gis(source) -> tuple[list[dict], list[dict]]:
    """(battery project rows, commissioning rows) of one GIS workbook."""
    xl = pd.ExcelFile(source)
    projects, events = [], []
    for sheet in xl.sheet_names:
        low = sheet.lower()
        if low.startswith("project details") or low in ("large gen", "small gen"):
            df = header_frame(xl.parse(sheet, header=None), ("INR", "Project Name"))
            if df is None:
                continue
            energ = next((c for c in df.columns if "ENERGIZATION" in c), None)
            sync = next((c for c in df.columns if "SYNCHRONIZ" in c), None)
            for _, r in df.iterrows():
                inr = clean(r["INR"])
                if not inr or "INR" not in inr or clean(r.get("TECHNOLOGY")) != "BA":
                    continue
                projects.append({"inr": inr, "name": clean(r["PROJECT NAME"]), "entity": clean(r.get("INTERCONNECTING ENTITY")),
                                 "county": clean(r.get("COUNTY")), "mw": _num(r.get("CAPACITY (MW)")), "poi": clean(r.get("POI LOCATION"))})
                for kind, col in (("energized", energ), ("synced", sync)):
                    if col and day(r[col]):
                        events.append({"inr": inr, "kind": kind, "date": day(r[col])})
        elif low.startswith("commissioning"):
            df = header_frame(xl.parse(sheet, header=None), ("INR", "Project Name"))
            if df is None:
                continue
            cat = next((c for c in df.columns if c.startswith("COMMISSIONING")), None)
            dt = next((c for c in df.columns if c.startswith("APPROVAL DATE")), None)
            fuel = next((c for c in df.columns if c == "FUEL"), None)
            for _, r in df.iterrows():
                inr, text = clean(r["INR"]), (clean(r[cat]) or "").lower() if cat else ""
                kind = next((v for k, v in COMMISSION.items() if k in text), None)
                if not inr or not kind or "revoked" in text:
                    continue
                events.append({"inr": inr, "kind": kind, "date": day(r[dt]) if dt else None, "name": clean(r["PROJECT NAME"]),
                               "fuel": clean(r[fuel]) if fuel else None, "county": clean(r.get("COUNTY")), "mw": _num(r.get("MW **"))})
    return projects, events


def merge_projects(per_report: list[tuple[str, list[dict], list[dict]]], cdr_inrs: set[str]) -> list[dict]:
    """One row per battery INR: the newest report's name, entity, county and POI, the largest MW seen, the earliest date of
    each commissioning step. Kept when commissioned or named by a CDR row."""
    by: dict[str, dict] = {}
    for month_, projects, _ in sorted(per_report, key=lambda x: x[0]):
        for p in projects:
            row = by.setdefault(p["inr"], {"inr": p["inr"], "mw": None, "energized": None, "synced": None, "cod": None})
            for k in ("name", "entity", "county", "poi"):
                if p.get(k):
                    row[k] = p[k]
            if p.get("mw"):
                row["mw"] = max(row["mw"] or 0, p["mw"])
    for _, _, events in per_report:
        for e in events:
            row = by.get(e["inr"])
            if row is None:
                continue  # not a battery INR
            if e["date"] and (row[e["kind"]] is None or e["date"] < row[e["kind"]]):
                row[e["kind"]] = e["date"]
    out = [r for r in by.values() if r.get("energized") or r.get("synced") or r.get("cod") or r["inr"] in cdr_inrs]
    for r in out:
        for k in ("name", "entity", "county", "poi"):
            r.setdefault(k, None)
    return sorted(out, key=lambda r: r["inr"])


# ---------------------------------------------------------------- fetch and write

def newest_cdr_url() -> str:
    html = _get(RESOURCE_PAGE).text
    links = sorted({(m.group(2), m.group(3), m.group(4), m.group(1)) for m in CDR_LINK.finditer(html)})
    if not links:
        raise RuntimeError("no CDR workbook link on " + RESOURCE_PAGE)
    return links[-1][3]


def run(offline: bool = False) -> dict:
    sources = {}
    # 1. resource node -> substation
    if offline:
        sp = sorted(CACHE.glob("sp_*.zip"))[-1]
    else:
        doc = sorted(_docs(SP_LIST_RTID), key=lambda d: d["PublishDate"])[-1]
        sp = _cached(f"sp_{doc['DocID']}.zip", DOWNLOAD_URL.format(doc_id=doc["DocID"]), offline)
        sources["settlementPoints"] = f"ERCOT NP4-160-SG {doc['FriendlyName']} (published {doc['PublishDate'][:10]})"
    with zipfile.ZipFile(sp) as z:
        name = next(n for n in z.namelist() if "Resource_Node_to_Unit" in n)
        node_subs = parse_node_units(z.read(name))
    # 2. CDR unit details, newest co-located report
    cdr_url = None if offline else newest_cdr_url()
    cdr_path = sorted(CACHE.glob("cdr_*.xlsx"))[-1] if offline else _cached("cdr_" + cdr_url.rsplit("/", 1)[1], cdr_url, offline)
    units = parse_cdr(cdr_path)
    sources["cdr"] = f"ERCOT Capacity, Demand and Reserves report, Unit Details ({cdr_path.name[4:]})"
    gis_docs = [] if offline else _docs(GIS_RTID)
    colo = [d for d in gis_docs if str(d.get("FriendlyName", "")).startswith("Co-located") and str(d.get("Extension")).lower() == "xlsx"]
    if colo:
        d = sorted(colo, key=lambda d: d["PublishDate"])[-1]
        cpath = _cached(f"colocated_{d['DocID']}.xlsx", DOWNLOAD_URL.format(doc_id=d["DocID"]), offline)
        sources["colocated"] = f"ERCOT {d['FriendlyName']} (published {d['PublishDate'][:10]}), sheet Co-located Operational"
    else:
        cpath = (sorted(CACHE.glob("colocated_*.xlsx")) or [None])[-1]
    if cpath:
        known = {u["code"] for u in units}
        units += [u for u in parse_colocated(cpath) if u["code"] not in known]
    # 3. GIS history
    per_report = []
    reports = gis_reports({"ListDocsByRptTypeRes": {"DocumentList": [{"Document": d} for d in gis_docs]}}) if gis_docs else []
    paths = {f"gis_{r['month']}_{r['doc_id']}.xlsx": r for r in reports}
    for f in sorted(set(paths) | {p.name for p in CACHE.glob("gis_*.xlsx")}):
        r = paths.get(f)
        p = _cached(f, DOWNLOAD_URL.format(doc_id=r["doc_id"]), offline) if r else CACHE / f
        if p is None:
            continue
        try:
            projects, events = parse_gis(p)
        except Exception as e:  # noqa: BLE001 - an old workbook with another layout is skipped, not fatal
            log.warning("skipped %s: %s", f, e)
            continue
        per_report.append((f.split("_")[1], projects, events))
    if reports:
        sources["gis"] = f"ERCOT GIS reports PG7-200-ER, {len(per_report)} monthly workbooks {reports[-1]['month']} to {reports[0]['month']}"
    projects = merge_projects(per_report, {u["inr"] for u in units if u["inr"]})
    out = {
        "source": "ERCOT public records: resource node to unit substation (NP4-160-SG), CDR unit details and co-located battery report, GIS reports",
        "sources": sources,
        "nodeSubstations": node_subs,
        "units": sorted(units, key=lambda u: (u["code"], u["name"] or "")),
        "projects": projects,
    }
    if offline and OUT.exists():
        out["sources"] = json.loads(OUT.read_text()).get("sources", {})
    return out


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--offline", action="store_true")
    args = ap.parse_args()
    out = run(args.offline)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=0, sort_keys=True) + "\n")
    print(f"{len(out['nodeSubstations'])} resource nodes, {len(out['units'])} units, {len(out['projects'])} battery projects; wrote {OUT}")


if __name__ == "__main__":
    main()
