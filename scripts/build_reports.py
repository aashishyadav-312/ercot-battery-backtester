"""Build the node report files for the site from the all-node run files (V7 Step 2).

Reads  <data>/runs/nodes_<YEAR>_<DUR>h.json   (scripts.run_all_nodes --prices-dir ...)
Writes <data>/runs/index.json                  which run files exist (the Nodes map and Home read it)
       <data>/reports/nodes/<CODE>.json        one per location: monthly $/kW by year, percentile, premium over hub, range
       <data>/reports/top.json                 the 25 nodes with the highest 2 h P50 (day-ahead plan) range among nodes with prices in the latest year
       <data>/reports/index.json               { codes, durations }
and moves meta.json `through.nodeRuns` forward.

Definitions are the ones in docs/PLAN_V7.md ("Shared contracts"): a month is complete when at least 90% of its days were
solved; premium over hub = node minus its hub, same duration and month; percentile = 100 * (nodes with rev <= this one) / nodes
over resource nodes only; the range is month-block resampling (model.ranges). Deterministic: same runs, same bytes.

    python -m scripts.build_reports --data .data-live
    python -m scripts.build_reports --data .data-live --current-year   # first re-solve the latest year (monthly refresh)
"""

from __future__ import annotations

import argparse
import calendar
import json
import logging
import re
from pathlib import Path

from model.ranges import month_block_range

log = logging.getLogger(__name__)

DURATIONS = (1, 2, 4)
COMPLETE_SHARE = 0.9
TOP_COUNT = 25
PCT_DECIMALS = 3
_RUN = re.compile(r"^nodes_(\d{4})_(\d+)h\.json$")
#: County of each placed node (results/v4/geo/node_index.json, built from EIA-860 plant records). The run files carry a county
#: only for county-level placements, so without this most reports and the Home list would show no county.
NODE_INDEX = Path(__file__).resolve().parent.parent / "results" / "v4" / "geo" / "node_index.json"
SOURCE = "runs/ (ERCOT public API archive: NP6-905-CD real-time, NP4-190-CD day-ahead; daily battery LP, 100 MW, RTE 0.85, $10/MWh degradation)"


# ---------------------------------------------------------------- reading

def load_runs(runs_dir: Path) -> dict[tuple[int, int], dict]:
    """{(year, duration): document} for every run file in the folder, oldest year first."""
    out = {}
    for p in sorted(runs_dir.glob("nodes_*.json")):
        m = _RUN.match(p.name)
        if not m:
            continue
        out[(int(m.group(1)), int(m.group(2)))] = json.loads(p.read_text())
    return dict(sorted(out.items()))


def complete_months(doc: dict, row: dict) -> list[bool]:
    """Which months of this row count: at least 90% of the month's days solved (falls back to the file's list)."""
    year = doc["meta"]["year"]
    days = row.get("mdays")
    if days is None:
        flags = doc["meta"].get("monthsComplete")
        return list(flags) if flags else [True] * 12
    return [days[m] >= COMPLETE_SHARE * calendar.monthrange(year, m + 1)[1] for m in range(12)]


def masked(values: list[float], ok: list[bool]) -> list[float | None]:
    return [round(float(v), 2) if ok[m] else None for m, v in enumerate(values)]


def percentiles(nodes: list[dict]) -> dict[str, float]:
    """Percent of resource nodes whose revenue is at or below this node's (best = 100)."""
    revs = sorted(r["rev"] for r in nodes)
    n = len(revs)
    out = {}
    import bisect
    for r in nodes:
        out[r["code"]] = round(100 * bisect.bisect_right(revs, r["rev"]) / n, PCT_DECIMALS)
    return out


# ---------------------------------------------------------------- building

def _counties() -> dict[str, str]:
    try:
        raw = json.loads(NODE_INDEX.read_text())
    except (OSError, ValueError):
        return {}
    return {code: e["county"] for code, e in raw.items() if isinstance(e, dict) and isinstance(e.get("county"), str) and e["county"]}


_COUNTY: dict[str, str] | None = None


def county_of(code: str, row: dict) -> str | None:
    """The run file's county, else the county of the node's plant in the geo index."""
    global _COUNTY
    if row.get("county"):
        return row["county"]
    if _COUNTY is None:
        _COUNTY = _counties()
    return _COUNTY.get(code)


def _info(row: dict, kind: str) -> dict:
    county = county_of(row["code"], row) if kind == "node" else row.get("county")
    return {"kind": kind, "hub": row.get("hub"), "lz": row.get("lz"), "county": county, "lat": row.get("lat"), "lon": row.get("lon")}


def build(runs: dict[tuple[int, int], dict]) -> tuple[dict[str, dict], list[dict]]:
    """(reports by code, top list)."""
    years = sorted({y for y, _ in runs})
    durs = sorted({d for _, d in runs})
    generated = max((d.get("generated") or "") for d in runs.values()) or None
    through = max(d["meta"]["through"] if d["meta"].get("through") else f"{d['meta']['year']}-12-31" for d in runs.values())

    reports: dict[str, dict] = {}
    pct_by: dict[tuple[int, int], dict[str, float]] = {}

    def rep(code: str, info: dict) -> dict:
        r = reports.get(code)
        if r is None:
            r = reports[code] = {"code": code, **info, "through": through, "years": {}, "pct": {}, "premium": {}, "range": {},
                                 "generated": generated, "source": SOURCE, "asOf": through}
        else:  # the newest file describing a location decides where it sits
            for k, v in info.items():
                if v is not None:
                    r[k] = v
        return r

    for (year, dur), doc in runs.items():
        pct = percentiles(doc["nodes"]) if doc["nodes"] else {}
        pct_by[(year, dur)] = pct
        hubs = {h["code"]: h for h in doc["hubs"]}
        for kind, rows in (("hub", doc["hubs"]), ("zone", doc.get("zones", [])), ("node", doc["nodes"])):
            for row in rows:
                info = _info(row, kind)
                if kind == "hub":
                    info.update(hub=row["code"])
                elif kind == "zone":
                    info.update(lz=row["code"])
                r = rep(row["code"], info)
                ok = complete_months(doc, row)
                pf, plan = masked(row["monthly"], ok), masked(row["monthly_da"], ok)
                r["years"].setdefault(str(year), {})[str(dur)] = {"pf": pf, "plan": plan}
                if kind == "node":
                    r["pct"].setdefault(str(dur), {})[str(year)] = pct[row["code"]]
                    hub = hubs.get(row.get("hub") or "")
                    if hub is not None:
                        hub_pf = masked(hub["monthly"], complete_months(doc, hub))
                        prem = r["premium"].setdefault(str(dur), [])
                        for m in range(12):
                            if pf[m] is not None and hub_pf[m] is not None:
                                prem.append([f"{year}-{m + 1:02d}", round(pf[m] - hub_pf[m], 2)])

    for r in reports.values():
        r["years"] = {y: r["years"][y] for y in sorted(r["years"])}
        for dur in durs:
            d = str(dur)
            r["pct"].setdefault(d, {})
            r["premium"].setdefault(d, [])
            r["premium"][d].sort(key=lambda p: p[0])
            by_year = {y: r["years"][y][d] for y in r["years"] if d in r["years"][y]}
            rng_pf = month_block_range({y: v["pf"] for y, v in by_year.items()})
            rng_plan = month_block_range({y: v["plan"] for y, v in by_year.items()})
            r["range"][d] = None if rng_pf is None or rng_plan is None else {
                "pf": [rng_pf["p90"], rng_pf["p50"], rng_pf["p10"]], "plan": [rng_plan["p90"], rng_plan["p50"], rng_plan["p10"]],
                "years": rng_plan["years"], "months": rng_plan["months"]}
        r["pct"] = {d: r["pct"][d] for d in sorted(r["pct"])}

    top = []
    last_year = str(years[-1])
    for code, r in reports.items():
        rng = r["range"].get("2")
        if r["kind"] != "node" or not rng or "2" not in r["years"].get(last_year, {}):
            continue  # a node that has no prices in the latest year (retired or renamed) is not a lead
        latest = r["pct"].get("2", {})
        top.append({"code": code, "hub": r["hub"], "county": r["county"], "p50": rng["plan"][1],
                    "pct": latest[max(latest)] if latest else None})
    top.sort(key=lambda t: (-t["p50"], t["code"]))
    return dict(sorted(reports.items())), top[:TOP_COUNT]


def run_index(runs: dict[tuple[int, int], dict]) -> dict:
    files = []
    for (year, dur), doc in runs.items():
        m = doc["meta"]
        files.append({"year": year, "dur": dur, "partial": bool(m.get("partial")), "through": m.get("through") or f"{year}-12-31",
                      "file": f"nodes_{year}_{dur}h.json"})
    generated = max((d.get("generated") or "") for d in runs.values()) or None
    through = max(f["through"] for f in files)
    return {"generated": generated, "source": "runs/", "asOf": through, "files": files}


# ---------------------------------------------------------------- writing

def dump(path: Path, doc) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, separators=(",", ":")))


def update_meta(data: Path, through: str, generated: str | None) -> None:
    p = data / "meta.json"
    meta = json.loads(p.read_text()) if p.exists() else {"generated": generated, "through": {}}
    prev = meta.setdefault("through", {}).get("nodeRuns")
    meta["through"]["nodeRuns"] = max(prev, through) if prev else through
    if generated and (not meta.get("generated") or generated > meta["generated"]):
        meta["generated"] = generated
    p.write_text(json.dumps(meta, indent=2) + "\n")


def write_all(data: Path) -> dict:
    runs = load_runs(data / "runs")
    if not runs:
        raise SystemExit(f"no run files in {data / 'runs'}")
    reports, top = build(runs)
    keep = set()
    for code, r in reports.items():
        dump(data / "reports" / "nodes" / f"{code}.json", r)
        keep.add(f"{code}.json")
    for stale in (data / "reports" / "nodes").glob("*.json"):
        if stale.name not in keep:  # a location that left the run files
            stale.unlink()
    idx = run_index(runs)
    dump(data / "runs" / "index.json", idx)
    asof = idx["asOf"]
    dump(data / "reports" / "top.json", top)
    dump(data / "reports" / "index.json", {"generated": idx["generated"], "source": SOURCE, "asOf": asof,
                                           "codes": list(reports), "durations": sorted({d for _, d in runs})})
    update_meta(data, asof, idx["generated"])
    ranged = sum(1 for r in reports.values() if r["kind"] == "node" and r["range"].get("2"))
    nodes = sum(1 for r in reports.values() if r["kind"] == "node")
    log.info("%d reports (%d nodes, %d with a 2 h range), top %d, through %s", len(reports), nodes, ranged, len(top), asof)
    return {"reports": len(reports), "nodes": nodes, "ranged": ranged, "top": top, "through": asof}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--data", default=".data-live", help="the data-live worktree (default .data-live)")
    ap.add_argument("--current-year", action="store_true", help="first re-solve the latest year of the price index at 1, 2 and 4 h")
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    data = Path(args.data)
    if args.current_year:
        import subprocess, sys
        prices = data / "prices" / "nodes"
        year = max(int(y) for y in json.loads((prices / "index.json").read_text())["years"])
        for h in DURATIONS:
            subprocess.run([sys.executable, "-m", "scripts.run_all_nodes", "--year", str(year), "--hours", str(h),
                            "--prices-dir", str(prices), "--out", str(data / "runs"), "--workers", str(args.workers)], check=True)
    write_all(data)


if __name__ == "__main__":
    main()
