"""Planned and recently finished transmission projects, from ERCOT's monthly TPIT workbook, for the congestion watch.

Source: ERCOT Transmission Project and Information Tracking (TPIT) report, "No-Cost" public version, linked from
https://www.ercot.com/gridinfo/planning (checked 2026-12-13). One xlsx a month, as of the first of the month (the October
2026 file is `ERCOT-October-TPIT-No-Cost-100126.xlsx`). No login. The page is read for the newest link, so the file name is
never hard-coded.

Sheets read: `Planned...` (projects due within about a year), `Future...` (later years) and `Completed...` (finished
since the last base). `Cancelled...`, `RTPProjects` (the regional plan list, which only points back at TPIT numbers) and the
cost sheets are not used. Each sheet has a title line, then the header on row 2; one project a row, with ERCOT project
numbers like `75835A` for phases. A number found on more than one sheet keeps the Completed row, then Planned, then Future.

Which projects are kept (month = the report's own "as of" month, so the same workbook always gives the same file):
- Completed: an actual in-service date (or, lacking one, the projected date) in the 12 months before the as-of month.
- Planned and Future: a projected in-service date in the as-of month or later.
- Planned with a projected date earlier than the as-of month and no actual date: kept when the date is within the last
  12 months, flagged `datePassed: true`. ERCOT leaves many of these on the Planned sheet after the date passes, so they may
  already be in service; the UI says "date passed, not confirmed".

Output (`results/v12/congestion/tpit_projects.json`), one object per project, sorted by in-service date then number:
`id, title, description, owner, status` (`in_service`, `under_construction`, `planned`, `conceptual`), `inService`
("YYYY-MM-DD"), `dateKind` ("actual" or "projected"), `datePassed`, `kv`, `counties` (title case, de-duplicated), `from`
and `to` (terminal names as written), `stations` (normalised keys, see `station_keys`), `sheet`.

`normalize_station` and `station_matches` are the shared name rules for Step 3, which joins these projects to the
FromStation and ToStation of the constraint files. ERCOT constraint files use short codes (`MULBER1`, `TWINBU1`, `HARGRO`);
TPIT uses plain names (`Mulberry`, `Twin Buttes`). Matching is by prefix on the compacted name, never by guessing further.

If the workbook cannot be fetched or read, the old file stays and `tpit_projects.error.json` records why.

CLI:
    python -m data.fetch_tpit                              # newest report from the planning page
    python -m data.fetch_tpit --file data/raw/x.xlsx       # a workbook downloaded by hand
"""

from __future__ import annotations

import argparse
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

PAGE_URL = "https://www.ercot.com/gridinfo/planning"
RAW_DIR = Path(__file__).resolve().parent / "raw"
ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "results" / "v12" / "congestion" / "tpit_projects.json"
HEADERS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36"}
MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
LINK_RE = re.compile(r"""href=["']([^"']*TPIT[^"']*\.xlsx)["']""", re.IGNORECASE)
# sheet name prefix -> sheet key, in the order a duplicated project number is resolved
SHEET_PREFIXES = [("Completed", "completed"), ("Planned", "planned"), ("Future", "future")]
# header text starts, as written on row 2 of every sheet
COLUMNS = {
    "id": "ERCOT Project Number",
    "title": "Project Title",
    "description": "Project Description",
    "from": 'Terminal "from" Location',
    "to": 'Terminal "to" Location',
    "status": "Transmission Status",
    "owner": "Transmission Owner (text)",
    "projected": "Projected In-Service Date",
    "actual": "Actual In-Service Date",
    "kv": "Service Level kV",
    "county_a": "County Location for Substation or Starting Point",
    "county_b": "County Location for Ending Point",
}
STATUS = {"in-service": "in_service", "under construction": "under_construction", "planned": "planned", "conceptual": "conceptual"}
FILLER = {"SUBSTATION", "SUB", "SWITCHING", "SWITCH", "STATION", "STA", "SS", "TAP", "BUS", "NEW", "EXISTING", "KV", "THE", "TERMINAL"}


# ---------- station names ----------

def normalize_station(name: str | None) -> str:
    """Compact key for a station name: upper case, bus numbers, kV, brackets and filler words (Substation, Switch...) removed,
    letters and digits only. 'Twin Buttes Switch (bus # 3831)' -> 'TWINBUTTES'; '59420 Filter Plant' -> 'FILTERPLANT'."""
    if not name:
        return ""
    s = re.sub(r"\(.*?\)|\[.*?\]", " ", str(name))
    s = re.sub(r"\b\d{2,3}\s*-?\s*kv\b", " ", s, flags=re.IGNORECASE)
    words = [w for w in re.split(r"[^A-Za-z0-9]+", s.upper()) if w]
    words = [w for w in words if not (w.isdigit() and len(w) >= 4) and w not in FILLER]
    return "".join(words)


def station_keys(*names: str | None) -> list[str]:
    """Sorted, de-duplicated normalised keys of the station names of one project; empty names are dropped.
    A name with several stations ('59420 Filter Plant, 59500 South Plant') gives one key each."""
    keys: set[str] = set()
    for n in names:
        if not n:
            continue
        for part in re.split(r"[,;/]|\band\b", str(n)):
            k = normalize_station(part)
            if len(k) >= 3:
                keys.add(k)
    return sorted(keys)


def station_matches(code: str | None, keys: list[str]) -> bool:
    """True when an ERCOT station code (as in FromStation/ToStation of a constraint) names one of a project's stations.
    The code is cut at '_' and its trailing digits are dropped. A stem of 5 or more letters must be a prefix of a key
    ('MULBER1' matches 'MULBERRY'); a stem of 4 letters must equal a key ('SAGE'). Shorter codes never match: too many
    stations share them. Prefix matching is a lead, not proof, so Step 3 stores how a project was matched."""
    if not code:
        return False
    first = re.split(r"[_\s]", str(code).upper().strip())[0]
    stem = re.sub(r"\d+$", "", first)
    if len(stem) < 4:
        return False
    if len(stem) == 4:
        return stem in keys
    return any(k.startswith(stem) for k in keys)


# ---------- download ----------

def _get(url: str) -> requests.Response:
    last: Exception | None = None
    for _ in range(2):
        try:
            r = requests.get(url, headers=HEADERS, timeout=120)
            r.raise_for_status()
            return r
        except requests.RequestException as e:
            last = e
            log.warning("retrying %s: %s", url, e)
    raise RuntimeError(f"could not download {url}: {last}")


def _link_date(url: str) -> tuple[int, int, int]:
    """Sort key for a TPIT link: the MMDDYY code at the end of the file name, else the month word, else the folder date."""
    name = url.rsplit("/", 1)[-1]
    m = re.search(r"(\d{2})(\d{2})(\d{2})\.xlsx$", name, re.IGNORECASE)
    if m:
        mm, dd, yy = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if 1 <= mm <= 12 and 1 <= dd <= 31:
            return (2000 + yy, mm, dd)
    low = name.lower()
    month = next((i + 1 for i, w in enumerate(MONTHS) if w in low), 0)
    f = re.search(r"/docs/(\d{4})/(\d{2})/(\d{2})/", url)
    return (int(f.group(1)) if f else 0, month, 0)


def newest_link(html: str, base: str = PAGE_URL) -> str:
    """The newest public (No-Cost) TPIT workbook link on the planning page."""
    links = []
    for href in LINK_RE.findall(html):
        url = requests.compat.urljoin(base, href)
        if url not in links:
            links.append(url)
    if not links:
        raise RuntimeError("no TPIT .xlsx link on " + base)
    public = [u for u in links if "no-cost" in u.lower() or "nocost" in u.lower()] or links
    return max(public, key=_link_date)


def download_latest() -> tuple[bytes, str]:
    url = newest_link(_get(PAGE_URL).text)
    r = _get(url)
    if not zipfile.is_zipfile(io.BytesIO(r.content)):
        raise RuntimeError(f"{url} did not download as a workbook")
    return r.content, url


# ---------- parse ----------

def _clean(v) -> str | None:
    if v is None or v is pd.NaT or (isinstance(v, float) and pd.isna(v)):
        return None
    s = re.sub(r"_x000D_|\r", " ", str(v))
    s = re.sub(r"\s+", " ", s).strip()
    return s or None


def _date(v) -> date | None:
    if v is None or v is pd.NaT:
        return None
    try:
        d = pd.Timestamp(v)
    except (ValueError, TypeError):
        return None
    if pd.isna(d) or d.year <= 1901 or d.year > 2100:  # ERCOT uses 9999-01-01 and 1900-01-01 as 'no date'
        return None
    return d.date()


def as_of_from_workbook(source) -> date | None:
    """First-of-month date from the title line 'TPIT FUTURE PROJECTS AS OF 10/1/2026' on any project sheet."""
    xl = pd.ExcelFile(source)
    for sheet in xl.sheet_names:
        if not sheet.startswith(tuple(p for p, _ in SHEET_PREFIXES)):
            continue
        top = xl.parse(sheet, header=None, nrows=2)
        for v in top.iloc[:, 0].dropna().astype(str):
            m = re.search(r"AS OF\s+(\d{1,2})/(\d{1,2})/(\d{4})", v, re.IGNORECASE)
            if m:
                return date(int(m.group(3)), int(m.group(1)), int(m.group(2)))
    return None


def _read_sheet(source, sheet: str) -> pd.DataFrame:
    """Rows of one project sheet, columns read by header text so a column ERCOT adds or moves does not shift the others."""
    raw = pd.read_excel(source, sheet_name=sheet, header=None)
    hdr = raw.index[raw.iloc[:, 0].astype(str).str.strip() == COLUMNS["id"]]
    if len(hdr) == 0:
        raise ValueError(f"sheet {sheet!r}: no 'ERCOT Project Number' header row")
    names = [str(c).strip() for c in raw.iloc[hdr[0]]]
    pos: dict[str, int] = {}
    for key, start in COLUMNS.items():
        hit = next((i for i, n in enumerate(names) if n.startswith(start)), None)
        if hit is None and key not in ("description", "county_b", "owner"):
            raise ValueError(f"sheet {sheet!r}: missing column {start!r}")
        if hit is not None:
            pos[key] = hit
    df = raw.iloc[hdr[0] + 1 :]
    df = df[df.iloc[:, pos["id"]].notna()]
    return pd.DataFrame({k: df.iloc[:, i].to_numpy() for k, i in pos.items()})


def _counties(*values) -> list[str]:
    out: list[str] = []
    for v in values:
        s = _clean(v)
        if not s:
            continue
        for part in re.split(r"[,;/&]|\band\b", s):
            c = re.sub(r"\bcounty\b", "", part, flags=re.IGNORECASE).strip().title()
            if c and c not in out:
                out.append(c)
    return out


def _months_back(d: date, n: int) -> date:
    y, m = divmod(d.year * 12 + d.month - 1 - n, 12)
    return date(y, m + 1, 1)


def parse_projects(source, asof: date) -> tuple[list[dict], dict]:
    """Kept projects of the Completed, Planned and Future sheets -> (rows, counts). See the module doc for the rules."""
    start = date(asof.year, asof.month, 1)
    window = _months_back(start, 12)
    xl = pd.ExcelFile(source)
    counts = {"rows_in": 0, "dropped_duplicate": 0, "dropped_too_old": 0, "dropped_no_date": 0, "date_passed_kept": 0}
    rows: dict[str, dict] = {}
    for prefix, key in SHEET_PREFIXES:
        sheet = next((s for s in xl.sheet_names if s.startswith(prefix)), None)
        if sheet is None:
            if key == "planned":
                raise ValueError("no sheet whose name starts with 'Planned'")
            log.warning("no %s sheet", prefix)
            continue
        df = _read_sheet(xl, sheet)
        counts["rows_in"] += len(df)
        for _, r in df.iterrows():
            pid = _clean(r["id"])
            if not pid:
                continue
            if pid in rows:
                counts["dropped_duplicate"] += 1
                continue
            actual, projected = _date(r["actual"]), _date(r.get("projected"))
            when, kind = (actual, "actual") if actual else (projected, "projected")
            if when is None:
                counts["dropped_no_date"] += 1
                continue
            status = STATUS.get((_clean(r["status"]) or "").lower(), "planned")
            passed = False
            if key == "completed":
                if when < window:
                    counts["dropped_too_old"] += 1
                    continue
            elif when < start:
                if kind == "actual":
                    if when < window:
                        counts["dropped_too_old"] += 1
                        continue
                elif when >= window:
                    passed = True
                    counts["date_passed_kept"] += 1
                else:
                    counts["dropped_too_old"] += 1
                    continue
            frm, to = _clean(r["from"]), _clean(r["to"])
            title, desc = _clean(r["title"]), _clean(r.get("description"))
            kv = pd.to_numeric(r["kv"], errors="coerce")
            rows[pid] = {
                "id": pid,
                "title": title or frm or pid,
                "description": (desc or "")[:400],
                "owner": _clean(r.get("owner")) or "",
                "status": "in_service" if actual else status,
                "inService": when.isoformat(),
                "dateKind": kind,
                "datePassed": passed,
                "kv": None if pd.isna(kv) else int(kv),
                "counties": _counties(r["county_a"], r.get("county_b")),
                "from": frm or "",
                "to": to or "",
                "stations": station_keys(frm, to),
                "sheet": key,
            }
    return sorted(rows.values(), key=lambda p: (p["inService"], p["id"])), counts


def build(source, asof: date, report_url: str) -> dict:
    rows, counts = parse_projects(source, asof)
    return {
        "source": "ERCOT Transmission Project and Information Tracking (TPIT) report, No-Cost public version",
        "sourceUrl": report_url,
        "pageUrl": PAGE_URL,
        "asOf": asof.isoformat(),
        "scope": "Planned and Future projects from the as-of month on; Completed projects of the 12 months before it. "
        "datePassed marks Planned projects whose projected date is earlier than the as-of month and that have no actual date: "
        "they may already be in service. Cancelled projects are not included.",
        "dropped": counts,
        "count": len(rows),
        "projects": rows,
    }


def write(out: dict, path: Path = OUT_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    path.with_name("tpit_projects.error.json").unlink(missing_ok=True)


def record_failure(reason: str, path: Path = OUT_PATH) -> None:
    p = path.with_name("tpit_projects.error.json")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"reason": reason[:500], "on": date.today().isoformat()}, separators=(",", ":")) + "\n")  # noqa: DTZ011


def main(argv: list[str] | None = None) -> dict | None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--file", help="use this workbook instead of downloading (put hand-downloaded files in data/raw/)")
    ap.add_argument("--asof", help="YYYY-MM-DD to use when the workbook title has no 'AS OF' date")
    ap.add_argument("--out", default=str(OUT_PATH))
    a = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    out_path = Path(a.out)
    try:
        if a.file:
            content, url = Path(a.file).read_bytes(), PAGE_URL
        else:
            content, url = download_latest()
            RAW_DIR.mkdir(parents=True, exist_ok=True)
            (RAW_DIR / url.rsplit("/", 1)[-1]).write_bytes(content)
        asof = as_of_from_workbook(io.BytesIO(content))
        if asof is None and a.asof:
            asof = datetime.strptime(a.asof, "%Y-%m-%d").date()  # noqa: DTZ007
        if asof is None:
            raise RuntimeError("could not read the report date: pass --asof YYYY-MM-DD")
        out = build(io.BytesIO(content), asof, url)
        if out["count"] == 0:
            raise RuntimeError("the TPIT report parsed to zero projects: layout changed?")
    except Exception as e:  # noqa: BLE001  any failure must leave the old file alone and say why
        record_failure(f"{type(e).__name__}: {e}", out_path)
        print(f"TPIT projects NOT refreshed: {e}")
        return None
    write(out, out_path)
    by = pd.Series([p["sheet"] for p in out["projects"]]).value_counts().to_dict()
    print(f"{url.rsplit('/', 1)[-1]} (as of {out['asOf']}): {out['count']} projects {by}")
    print(f"dropped: {out['dropped']}")
    print(f"wrote {out_path}")
    return out


if __name__ == "__main__":
    main()
