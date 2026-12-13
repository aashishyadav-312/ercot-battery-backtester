"""Build the congestion files for the site (V12 Step 3): binding constraints, the nodes they go with, and projects that may relieve them.

Reads  <data>/prices/nodes/       price files (every resource node and the trading hubs, real-time 15 minutes)
       data/raw/CONSTRAINTS_RT_*  binding constraints (python -m data.fetch_constraints), real-time and day-ahead
       results/v12/congestion/tpit_projects.json   planned transmission projects (python -m data.fetch_tpit)
       results/v8/fleet/ercot_units.json           unit codes with a county (a second source of station counties)
Writes <data>/congestion/index.json                 { years, through, projectsAsOf }
       <data>/congestion/constraints_<YEAR>.json    per constraint with at least 20 binding hours that year: binding hours by month,
                                                    mean and max shadow price by month, day-ahead hours by month
       <data>/congestion/nodes_<YEAR>.json          per resource node: up to 3 constraints associated with its premium over its hub
       <data>/congestion/projects.json              planned projects that may relieve a constraint, with the match kind
and moves meta.json `through.congestion` forward.

Definitions are in model/congestion.py ("associated with", never "caused by"). A year is a Central calendar year, the
same as the price files. Deterministic: the same inputs give the same bytes (`generated` is meta.json's or --generated).

    python -m scripts.build_congestion --data .data-live
    python -m scripts.build_congestion --data .data-live --current-year   # the refresh: only the newest price year
"""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path

import numpy as np
import pandas as pd

from data import fetch_constraints as fc
from data.price_files import read as read_price_file
from model import congestion as cg
from scripts.rank_nodes import ZONE_HUB

log = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent.parent
TPIT_FILE = ROOT / "results" / "v12" / "congestion" / "tpit_projects.json"
UNITS_FILE = ROOT / "results" / "v8" / "fleet" / "ercot_units.json"
FORMAT = 1
SOURCE_RT = "ERCOT NP6-86-CD SCED Shadow Prices and Binding Transmission Constraints"
SOURCE_DA = "ERCOT NP4-191-CD DAM Shadow Prices"
SOURCE_NODES = "constraints: NP6-86-CD; prices: NP6-905-CD real-time 15-minute SPP; basis = node minus its trading hub; association method in model/congestion.py"
SOURCE_TPIT = "ERCOT Transmission Project and Information Tracking (TPIT) report"


# ---------------------------------------------------------------- reading

def _read_json(path: Path, default=None):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return default


def price_index_years(data: Path) -> dict:
    index = _read_json(data / "prices" / "nodes" / "index.json", {}) or {}
    return index.get("years", {})


def year_bounds(year: int) -> tuple[pd.Timestamp, pd.Timestamp]:
    """First instant of the Central year and of the next one, in UTC (the price files' grid starts there)."""
    a = pd.Timestamp(f"{year}-01-01", tz="US/Central").tz_convert("UTC")
    b = pd.Timestamp(f"{year + 1}-01-01", tz="US/Central").tz_convert("UTC")
    return a, b


def load_basis(data: Path, year: int, entry: dict) -> tuple[list[str], np.ndarray, pd.Timestamp, int]:
    """(node codes, basis matrix nodes x intervals, grid start, interval count) for the resource nodes of one price year.

    basis = node RT price - RT price of the node's trading hub, per 15-minute interval; NaN where either is missing.
    A node whose load zone has no hub, or whose file is missing, is left out.
    """
    folder = data / "prices" / "nodes" / str(year)
    hubs: dict[str, np.ndarray] = {}
    start = None
    n = 0
    rows: dict[str, np.ndarray] = {}
    for loc in entry["locations"]:
        if loc["kind"] == "hub":
            header, rt, _ = read_price_file(folder / f"{loc['code']}.ebp")
            hubs[loc["code"]] = rt["price"].to_numpy(dtype=float)
            start = pd.Timestamp(header["rt"]["start_utc"])
            n = header["rt"]["count"]
    if not hubs or start is None:
        return [], np.zeros((0, 0)), pd.Timestamp(year_bounds(year)[0]), 0
    for loc in entry["locations"]:
        if loc["kind"] != "node":
            continue
        hub = ZONE_HUB.get(loc.get("zone") or "")
        path = folder / f"{loc['code']}.ebp"
        if hub not in hubs or not path.exists():
            continue
        header, rt, _ = read_price_file(path)
        price = rt["price"].to_numpy(dtype=float)
        if header["rt"]["start_utc"] != start.strftime("%Y-%m-%dT%H:%M:%SZ") or len(price) != n:
            continue
        rows[loc["code"]] = (price - hubs[hub]).astype(np.float32)
    codes = sorted(rows)
    matrix = np.vstack([rows[c] for c in codes]) if codes else np.zeros((0, n), dtype=np.float32)
    return codes, matrix, start, n


# ---------------------------------------------------------------- building

def _doc(payload: dict, generated: str, source: str, as_of: str) -> dict:
    return {"format": FORMAT, "generated": generated, "source": source, "asOf": as_of, **payload}


def _write(path: Path, doc: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, separators=(",", ":"), sort_keys=False) + "\n")


def _local_date(ts: pd.Timestamp) -> str:
    return ts.tz_convert("US/Central").strftime("%Y-%m-%d")


def build_year(
    year: int, rt_all: pd.DataFrame, da_all: pd.DataFrame, nodes: tuple, generated: str, out: Path, prices_through: str = ""
) -> dict:
    """Write constraints_<year>.json and nodes_<year>.json; return {"constraints": records, "through": date, "nodes": n}."""
    lo, hi = year_bounds(year)
    rt = rt_all[(rt_all["t_utc"] >= lo) & (rt_all["t_utc"] < hi)]
    da = da_all[(da_all["t_utc"] >= lo) & (da_all["t_utc"] < hi)]
    records = cg.constraint_year(rt, da)
    # The caches run to yesterday and a day can end with no binding row, so the last row can understate the coverage;
    # the refresh fetches constraints just before it builds, so the price index's `through` is a safe floor.
    last_row = _local_date(rt["t_utc"].max()) if len(rt) else f"{year}-01-01"
    through = max(last_row, prices_through)
    _write(
        out / "congestion" / f"constraints_{year}.json",
        _doc({"year": year, "constraints": records}, generated, f"{SOURCE_RT}; day-ahead hours from {SOURCE_DA}", through),
    )
    codes, basis, start, n = nodes
    assoc: dict[str, list[dict]] = {}
    if records and len(codes):
        bind = cg.binding_matrix(rt, [r["id"] for r in records], start, n)
        for chunk in range(0, len(codes), 100):
            part = cg.associate(basis[chunk : chunk + 100], bind, [r["id"] for r in records])
            for code, rows in zip(codes[chunk : chunk + 100], part):
                if rows:
                    assoc[code] = rows
    _write(
        out / "congestion" / f"nodes_{year}.json",
        _doc({"year": year, "nodes": assoc}, generated, SOURCE_NODES, min(through, prices_through) if prices_through else through),
    )
    return {"constraints": records, "through": through, "nodes": len(assoc), "nodesTotal": len(codes)}


def build_projects(
    per_year: dict[int, list[dict]], tpit: dict, units: list[dict], generated: str, out: Path
) -> dict:
    constraints = cg.dedupe_constraints(per_year[y] for y in sorted(per_year))
    projects = tpit.get("projects", [])
    st = cg.station_counties(projects, units)
    matched = cg.match_projects(constraints, projects, st)
    keep = (
        "id", "title", "owner", "status", "inService", "dateKind", "datePassed", "kv", "counties", "from", "to", "stations", "sheet",
    )
    listed = [{**{k: p.get(k) for k in keep}, "matched": matched[p["id"]]} for p in projects if p["id"] in matched]
    listed.sort(key=lambda p: (p["inService"] is None, p["inService"] or "", p["id"]))
    _write(
        out / "congestion" / "projects.json",
        _doc({"projects": listed}, generated, f"{SOURCE_TPIT}, as of {tpit.get('asOf')}; match rules in model/congestion.py", tpit.get("asOf") or ""),
    )
    return {"projects": len(listed), "element": sum(1 for p in listed if any(m["kind"] == "element" for m in p["matched"])),
            "constraintsMatched": len({m["c"] for p in listed for m in p["matched"]}), "constraints": len(constraints)}


def build(
    data: Path,
    years: list[int] | None = None,
    current_year_only: bool = False,
    generated: str | None = None,
    rt_all: pd.DataFrame | None = None,
    da_all: pd.DataFrame | None = None,
    tpit_file: Path = TPIT_FILE,
    units_file: Path = UNITS_FILE,
) -> dict:
    meta_path = data / "meta.json"
    meta = _read_json(meta_path, {}) or {}
    generated = generated or meta.get("generated") or ""
    price_years = price_index_years(data)
    wanted = sorted(int(y) for y in price_years)
    if current_year_only and wanted:
        wanted = wanted[-1:]
    if years:
        wanted = [y for y in wanted if y in years]
    first = (wanted[0], 1) if wanted else fc.FIRST_MONTH
    if rt_all is None:
        rt_all = fc.read_cached(first, "RT")
    if da_all is None:
        da_all = fc.read_cached(first, "DA")

    built: dict[int, dict] = {}
    for year in wanted:
        nodes = load_basis(data, year, price_years[str(year)])
        built[year] = build_year(year, rt_all, da_all, nodes, generated, data, price_years[str(year)].get("through") or "")
        log.info("%d: %d constraints, %d of %d nodes with an association, through %s", year, len(built[year]["constraints"]),
                 built[year]["nodes"], built[year]["nodesTotal"], built[year]["through"])

    # Years not rebuilt this run still feed the project match (and the index): read what is on disk.
    on_disk = sorted(int(p.stem.split("_")[1]) for p in (data / "congestion").glob("constraints_*.json"))
    per_year = {}
    for y in on_disk:
        per_year[y] = built[y]["constraints"] if y in built else _read_json(data / "congestion" / f"constraints_{y}.json")["constraints"]
    tpit = _read_json(tpit_file, {}) or {}
    units = (_read_json(units_file, {}) or {}).get("units", [])
    pr = build_projects(per_year, tpit, units, generated, data) if per_year else {}

    through = max((b["through"] for b in built.values()), default=None)
    old = _read_json(data / "congestion" / "index.json", {}) or {}
    through = max([t for t in (through, old.get("through")) if t], default=None)
    index = _doc(
        {"years": on_disk, "through": through, "projectsAsOf": tpit.get("asOf")},
        generated, f"{SOURCE_RT}; {SOURCE_TPIT}", through or "",
    )
    _write(data / "congestion" / "index.json", index)
    if through and meta_path.exists():
        meta["through"] = {**meta.get("through", {}), "congestion": through}
        meta_path.write_text(json.dumps(meta, indent=2) + "\n")
    return {"built": {y: {k: v for k, v in b.items() if k != "constraints"} for y, b in built.items()}, "projects": pr, "through": through}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--data", default=".data-live", help="the data-live worktree (default .data-live)")
    ap.add_argument("--years", type=int, nargs="*", help="only these years (default: every year in the price index)")
    ap.add_argument("--current-year", action="store_true", help="only the newest price year (the refresh)")
    ap.add_argument("--generated", help="value for `generated` (default: meta.json's)")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    r = build(Path(args.data), args.years, args.current_year, args.generated)
    print(json.dumps(r, indent=2))


if __name__ == "__main__":
    main()
