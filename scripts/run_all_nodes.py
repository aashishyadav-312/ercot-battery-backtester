"""Run the daily battery LP at every ERCOT resource node for one configuration.

Phase 12. Prices come from the all-settlement-point monthly caches written by
data/fetch_all_nodes.py (one ERCOT file holds every point, so no per-node
requests). For each resource node with complete data for the year, this runs
the same code as the 10 detailed locations:

* model.run_year.run_year: perfect-foresight daily LP on RT 15-min prices
* model.forecast.run_da_schedule: schedule on DA hourly prices, settle at RT

and keeps only summary metrics, written to results/nodes_{year}_{hours}h.json:
$/kW-yr (perfect foresight and DA-scheduled), capture rate, top-10-day share,
cycles, average spread captured, correlation of 15-min RT prices with the
node's load-zone hub, and monthly revenue for the sparkline. The five hubs
are run through the same pipeline so node-vs-hub comparisons use identical data.

A node is "complete" when both runs solve every day of the year (no day with
more than model.run_year.MAX_GAP_INTERVALS missing RT intervals, no DA gaps).
Others are counted, with reasons, in the file's meta block.

Coordinates and load zones are merged from results/node_locations.json
(python -m scripts.build_locations --all-nodes) when it exists.

From price files (V7): with --prices-dir <path to prices/nodes> the prices are read from the compact EBP files
(data.price_files) instead of the monthly caches, so no ERCOT download is needed. Every location in the folder's
index.json is run: resource nodes, the five hubs and the eight load zones (zones go in a separate "zones" list).
The file then also carries meta.partial, meta.through and meta.monthsComplete (12 booleans), `mdays` (days solved
per month) on every row, and no run times, so the same inputs write the same bytes.

CLI:
    python -m scripts.run_all_nodes --year 2025 --hours 2 --rte 0.85 --deg-cost 10
    python -m scripts.run_all_nodes --year 2025 --hours 2 --prices-dir .data-live/prices/nodes --out .data-live/runs

Day range (V9): with --prices-dir and --from / --to (ISO dates, Central time, both days included; the range may cross a
year) only those days are solved, perfect foresight, and a small file `range_<from>_<to>_<h>h.json` is written with, per
location, the revenue in $/kW and the 2 h price spread of every day that solved. The weekly digest (scripts/build_digest.py)
uses it for the month to date, the last 30 days and the same days a year earlier:
    python -m scripts.run_all_nodes --prices-dir .data-live/prices/nodes --from 2026-12-01 --to 2026-12-06 --out /tmp/range
"""

from __future__ import annotations

import argparse
import calendar
import json
import logging
import time
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

from data.fetch_all_nodes import fetch_year
from data.fetch_prices import _fill_gaps
from data.price_files import read as read_price_file
from model.forecast import run_da_schedule, summarize_da
from model.metrics import summarize
from model.run_year import RESULTS_DIR, SOC0_FRAC, result_path, run_year
from scripts.export_node_prices import day_spreads_dated
from scripts.rank_nodes import HUBS, ZONE_HUB

log = logging.getLogger(__name__)

POWER_MW = 100.0
NODE_TYPES = ("RN",)  # ERCOT settlement point type for resource nodes
LOCATIONS_FILE = RESULTS_DIR / "node_locations.json"


def nodes_path(year: int, hours: float, out_dir: Path | None = None):
    return (out_dir or RESULTS_DIR) / f"nodes_{year}_{hours:g}h.json"


def _series(df: pd.DataFrame, market: str, year: int) -> pd.DataFrame:
    """One point's rows from the all-point cache, in the shape data.fetch_prices.fetch returns."""
    out = df[["interval_start_utc", "price"]].copy()
    out["location"] = str(df["location"].iloc[0])
    out["market"] = market
    out = out.sort_values("interval_start_utc").reset_index(drop=True)
    return _fill_gaps(out, market, year)


def run_point(job: tuple) -> dict:
    """Perfect-foresight and DA-scheduled runs for one settlement point; summary only."""
    code, rt_raw, da_raw, hub_rt, year, hours, rte, deg = job
    rt = _series(rt_raw, "RT15", year)
    da = _series(da_raw, "DA", year)
    return solve_point(code, rt, da, hub_rt, year, hours, rte, deg)


@lru_cache(maxsize=16)
def _price_file(path: str) -> tuple:
    _, rt, da = read_price_file(path)
    return rt, da


def run_file(job: tuple) -> dict:
    """Same as run_point, reading the point (and its hub) from EBP price files."""
    code, path, hub_path, year, hours, rte, deg = job
    rt, da = _price_file(path)
    hub_rt = _price_file(hub_path)[0][["interval_start_utc", "price"]] if hub_path else None
    return solve_point(code, rt, da, hub_rt, year, hours, rte, deg)


def solve_point(code: str, rt: pd.DataFrame, da: pd.DataFrame, hub_rt, year: int, hours: float, rte: float, deg: float) -> dict:
    logging.getLogger("model").setLevel(logging.ERROR)  # per-day skip warnings are summarised below
    logging.getLogger("data").setLevel(logging.ERROR)
    pf = run_year(code, year, POWER_MW, hours, rte, deg, prices=rt)
    m = summarize(pf)
    dar = run_da_schedule(rt, da, POWER_MW, hours, rte, deg, SOC0_FRAC, days=pf["daily"]["date"].tolist())
    scale = 365 / m["days_covered"] if m["annualized"] else 1.0
    d = summarize_da(pf["daily"][["date", "revenue"]], dar["daily"], POWER_MW, scale)

    corr = None
    if hub_rt is not None:
        both = rt[["interval_start_utc", "price"]].merge(hub_rt, on="interval_start_utc", suffixes=("", "_hub")).dropna()
        if len(both) > 100:
            corr = round(float(np.corrcoef(both["price"], both["price_hub"])[0, 1]), 3)

    da_month = dar["daily"].groupby(pd.to_datetime(dar["daily"]["date"]).dt.month)["da_rt_revenue"].sum() / (POWER_MW * 1000)
    # Days solved per month by both runs (a day the plan skipped does not count), for the 90% rule of a complete month.
    pf_days = pd.to_datetime(pf["daily"]["date"])
    da_days = pd.to_datetime(dar["daily"]["date"])
    both_days = pf_days[pf_days.isin(da_days)]
    mdays = both_days.dt.month.value_counts()
    return {
        "code": code,
        "days_solved": int(len(pf["daily"])),
        "skipped_pf": len(pf["skipped_days"]),
        "skipped_da": len(dar["skipped_days"]),
        "rev": m["revenue_per_kw_year"],
        "da_rev": d["da_rt_revenue_per_kw_year"],
        "capture": d["capture_rate"],
        "top10": m["top10_day_share"],
        "cycles": m["cycles_per_year"],
        "spread": m["avg_spread_captured"],
        "corr_hub": corr,
        "mean_price": round(float(rt["price"].mean()), 2),
        "monthly": [round(m["monthly_revenue_per_kw"].get(i, 0.0), 2) for i in range(1, 13)],
        "monthly_da": [round(float(da_month.get(i, 0.0)), 2) for i in range(1, 13)],
        "mdays": [int(mdays.get(i, 0)) for i in range(1, 13)],
    }


PARITY_TOL = 0.02  # 2% of $/kW-yr
# From price files the hubs are as first posted by the ERCOT API while the detailed runs use the annual archive with later price
# corrections (docs/v7-progress-1.md), so a hub can differ by a few percent. Ten percent still catches a wrong file or timestamps.
PARITY_TOL_PRICE_FILES = 0.10


def check_parity(rows: list[dict], year: int, hours: float, rte: float, deg: float, tol: float = PARITY_TOL) -> list[dict]:
    """Compare against the detailed runs of the same configuration (results/{code}_...json).

    Hubs there come from ERCOT's annual archive (with later price corrections) and nodes from
    the per-node API, so small differences are expected; a large one means the bulk data or
    its timestamps are wrong, and the run stops.
    """
    out = []
    for r in rows:
        path = result_path(r["code"], year, hours, rte, deg)
        if not path.exists():
            continue
        m = json.loads(path.read_text())["metrics"]
        diff = (r["rev"] - m["revenue_per_kw_year"]) / m["revenue_per_kw_year"]
        out.append({"code": r["code"], "rev": r["rev"], "detailed_rev": m["revenue_per_kw_year"], "rel_diff": round(diff, 4),
                    "da_rev": r["da_rev"], "detailed_da_rev": m.get("da_rt_revenue_per_kw_year")})
        log.info("parity %-12s %7.2f vs detailed %7.2f (%+.2f%%)", r["code"], r["rev"], m["revenue_per_kw_year"], 100 * diff)
    bad = [p for p in out if abs(p["rel_diff"]) > tol]
    if bad:
        raise RuntimeError(f"All-node results disagree with the detailed runs by more than {tol:.0%}: {bad}")
    return out


def location_fields(code: str, locs: dict) -> dict:
    """Load zone, hub and map position for a node from results/node_locations.json.
    prec is "plant" (EIA plant coordinates) or "county" (GIS queue match, drawn at the county's Census point)."""
    loc = locs.get(code, {})
    zone = loc.get("load_zone")
    return {"lz": zone, "hub": ZONE_HUB.get(zone), "sub": loc.get("substation"), "lat": loc.get("lat"), "lon": loc.get("lon"),
            "geo": loc.get("method"), "prec": loc.get("precision"), "county": loc.get("county")}


def remerge(path) -> None:
    """Refresh only the location fields of an existing all-node file (after re-geocoding), without re-solving."""
    doc = json.loads(path.read_text())
    locs = _locations()
    fields = list(location_fields("", {}).keys())
    order = ["code", *fields]
    doc["nodes"] = [{**{k: n[k] for k in ("code",)}, **location_fields(n["code"], locs),
                     **{k: v for k, v in n.items() if k not in order}} for n in doc["nodes"]]
    doc["meta"]["n_nodes_geocoded"] = sum(n["lat"] is not None for n in doc["nodes"])
    doc["meta"]["n_nodes_county_level"] = sum(n["prec"] == "county" for n in doc["nodes"])
    path.write_text(json.dumps(doc, separators=(",", ":")))
    log.info("Re-merged locations into %s: %d placed (%d county-level)", path.name, doc["meta"]["n_nodes_geocoded"], doc["meta"]["n_nodes_county_level"])


def _locations() -> dict:
    if not LOCATIONS_FILE.exists():
        log.warning("%s not found; nodes will have no coordinates or load zone", LOCATIONS_FILE.name)
        return {}
    return {r["code"]: r for r in json.loads(LOCATIONS_FILE.read_text())["nodes"]}


def months_complete(year: int, through: str) -> list[bool]:
    """Months with at least 90% of their days on file (the plan's "complete month" rule)."""
    t = pd.Timestamp(through)
    out = []
    for m in range(1, 13):
        n = calendar.monthrange(year, m)[1]
        avail = max(0, min(n, (t - pd.Timestamp(year=year, month=m, day=1)).days + 1))
        out.append(avail >= 0.9 * n)
    return out


def run_from_price_files(args) -> None:
    """One year and duration from the EBP price files (see the module docstring). Deterministic: no clock in the output."""
    t0 = time.monotonic()
    root = Path(args.prices_dir)
    index = json.loads((root / "index.json").read_text())
    entry = index["years"][str(args.year)]
    through = entry["through"]
    partial = through != f"{args.year}-12-31"
    locs = _locations()
    all_rows = sorted(entry["locations"], key=lambda r: r["code"])
    if args.limit:
        nodes_first = [x["code"] for x in all_rows if x["kind"] == "node"][: args.limit]
        keep = {r["code"] for r in all_rows if r["kind"] != "node"} | set(nodes_first)
        all_rows = [r for r in all_rows if r["code"] in keep]

    def zone_of(r: dict) -> str | None:
        if r["kind"] == "zone":
            return r["code"]
        return (locs.get(r["code"]) or {}).get("load_zone") or r.get("zone")

    jobs = []
    for r in all_rows:
        hub = r["code"] if r["kind"] == "hub" else ZONE_HUB.get(zone_of(r))
        hub_path = str(root / str(args.year) / f"{hub}.ebp") if hub and r["kind"] != "hub" else None
        jobs.append((r["code"], str(root / str(args.year) / f"{r['code']}.ebp"), hub_path, args.year, args.hours, args.rte, args.deg_cost))
    log.info("%s %d: %d locations (%d nodes) on %d workers", root, args.year, len(jobs), sum(r["kind"] == "node" for r in all_rows), args.workers)

    t1 = time.monotonic()
    # Optional per-location cache, so a run that is stopped part way can continue (each row is a pure function of its inputs).
    cache = Path(args.cache_dir) / f"{args.year}_{args.hours:g}h" if args.cache_dir else None
    if cache:
        cache.mkdir(parents=True, exist_ok=True)
    cached = {j[0]: json.loads((cache / f"{j[0]}.json").read_text()) for j in jobs if cache and (cache / f"{j[0]}.json").exists()}
    todo = [j for j in jobs if j[0] not in cached]
    if cached:
        log.info("%d locations from the cache, %d to solve", len(cached), len(todo))
    with ProcessPoolExecutor(args.workers) as pool:
        for i, res in enumerate(pool.map(run_file, todo, chunksize=4), 1):
            cached[res["code"]] = res
            if cache:
                (cache / f"{res['code']}.json").write_text(json.dumps(res))
            if i % 50 == 0:
                log.info("%d / %d done (%.0fs)", i, len(todo), time.monotonic() - t1)
    done = [cached[j[0]] for j in jobs]
    t_solve = time.monotonic() - t1

    kind = {r["code"]: r["kind"] for r in all_rows}
    zone = {r["code"]: zone_of(r) for r in all_rows}
    hubs_out, zones_out, nodes_out = [], [], []
    excluded: dict[str, list[str]] = {"days_skipped": []}
    for r in done:
        c = r["code"]
        row_extra = {k: v for k, v in r.items() if k not in ("code", "skipped_pf", "skipped_da", "days_solved")}
        if kind[c] == "hub":
            hubs_out.append({"code": c, "days_solved": r["days_solved"], **row_extra})
        elif kind[c] == "zone":
            zones_out.append({"code": c, "hub": ZONE_HUB.get(c), "days_solved": r["days_solved"], **row_extra})
        elif r["skipped_pf"] or r["skipped_da"]:
            excluded["days_skipped"].append(c)
        else:
            f = location_fields(c, locs)
            f["lz"] = f["lz"] or zone[c]
            f["hub"] = f["hub"] or ZONE_HUB.get(f["lz"])
            nodes_out.append({"code": c, **f, **row_extra})
    nodes_out.sort(key=lambda r: -r["rev"])
    for i, r in enumerate(nodes_out, 1):
        r["rank"] = i

    parity = [] if partial else check_parity(hubs_out + nodes_out, args.year, args.hours, args.rte, args.deg_cost, PARITY_TOL_PRICE_FILES)
    revs = np.array([r["rev"] for r in nodes_out])
    meta = {
        "year": args.year, "duration_h": args.hours, "power_mw": POWER_MW, "rte": args.rte, "deg_cost_per_mwh": args.deg_cost,
        "partial": partial, "through": through, "monthsComplete": months_complete(args.year, through),
        "method": "same daily LP as the detailed runs (model.run_year perfect foresight; model.forecast DA-schedule / RT-settle), summary metrics only",
        "price_source": "ERCOT public API archive (NP6-905-CD RT 15-min SPP, NP4-190-CD DA hourly SPP), as compact price files on the data-live branch",
        "complete_rule": "both runs solve every day on file (a day is skipped when more than 4 RT intervals are missing, or the DA day has a gap)",
        "n_nodes_in_data": sum(v == "node" for v in kind.values()), "n_nodes": len(nodes_out),
        "n_nodes_geocoded": sum(r["lat"] is not None for r in nodes_out),
        "n_nodes_county_level": sum(r["prec"] == "county" for r in nodes_out),
        "excluded_counts": {k: len(v) for k, v in excluded.items()}, "excluded": excluded,
        "quantiles_rev": {f"p{q}": round(float(np.percentile(revs, q)), 2) for q in (10, 25, 50, 75, 90)} if len(revs) else {},
        "fields": {
            "rev": "perfect-foresight revenue, $/kW-yr (a partial year is scaled to 365 days)", "da_rev": "DA-scheduled, RT-settled revenue, $/kW-yr",
            "capture": "da_rev / rev on the same days", "top10": "share of PF revenue from the 10 best days",
            "cycles": "PF full cycles per year", "spread": "PF average discharge minus charge price, $/MWh",
            "corr_hub": "correlation of 15-min RT prices with the load-zone hub", "mean_price": "average RT price, $/MWh",
            "monthly": "PF revenue by month, $/kW, net of degradation cost (a month with no days on file is 0)",
            "monthly_da": "DA-scheduled revenue by month, $/kW", "mdays": "days solved by both runs in each month",
            "lz": "ERCOT settlement load zone", "hub": "trading hub of that load zone", "sub": "substation",
            "geo": "how lat/lon were found (see results/geocoding_log_all_nodes.md)",
            "prec": "plant: EIA plant coordinates; county: county-level, drawn at the county's Census internal point",
            "county": "county for county-level placements",
        },
        "parity_with_detailed_runs": parity,
    }
    doc = {"generated": args.generated or index.get("generated"), "source": "prices/nodes (ERCOT public API archive)", "asOf": through,
           "meta": meta, "hubs": hubs_out, "zones": zones_out, "nodes": nodes_out}
    path = nodes_path(args.year, args.hours, Path(args.out))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, separators=(",", ":")))
    log.info("Wrote %s: %d nodes, %d hubs, %d zones, %.0f KB, solve %.0fs on %d workers (total %.0fs); excluded %s",
             path, len(nodes_out), len(hubs_out), len(zones_out), path.stat().st_size / 1024, t_solve, args.workers,
             time.monotonic() - t0, meta["excluded_counts"])


# ---------------------------------------------------------------- day ranges (V9)

def solve_days(job: tuple) -> dict:
    """One location, the days from `start` to `end` (ISO, Central, inclusive): {"code", "days": {date: [$/kW, spread $/MWh | None]}}.

    Revenue is the perfect-foresight daily LP net of the degradation cost (the same number as `monthly` in the year files, per kW);
    a day that does not solve (more than MAX_GAP_INTERVALS missing prices) is left out. The spread is the 2 h rule of the price
    stats (mean of the 8 highest minus the 8 lowest 15-minute prices); the two lists of days can differ at the edges only.
    """
    code, paths, start, end, hours, rte, deg = job
    logging.getLogger("model").setLevel(logging.ERROR)
    logging.getLogger("data").setLevel(logging.ERROR)
    frames = [_price_file(p)[0] for p in paths]
    rt = frames[0] if len(frames) == 1 else pd.concat(frames, ignore_index=True)
    local = rt["interval_start_local"].dt.tz_localize(None).dt.normalize()
    rt = rt[(local >= pd.Timestamp(start)) & (local <= pd.Timestamp(end))]
    if rt.empty:
        return {"code": code, "days": {}}
    spread_dates, spreads = day_spreads_dated(rt)
    spread = dict(zip(spread_dates, spreads))
    try:
        daily = run_year(code, pd.Timestamp(start).year, POWER_MW, hours, rte, deg, prices=rt)["daily"]
    except ValueError:  # no day solved
        return {"code": code, "days": {}}
    days = {}
    for d, rev in zip(daily["date"], daily["revenue"]):
        sp = spread.get(d)
        days[d] = [round(float(rev) / (POWER_MW * 1000), 4), None if sp is None else round(float(sp), 2)]
    return {"code": code, "days": days}


def solve_range(root: Path, start: str, end: str, hours: float = 2.0, rte: float = 0.85, deg: float = 10.0, workers: int = 4,
                cache_dir: Path | None = None) -> dict:
    """Every location of the price index's newest year the range touches, solved for the days of the range.

    Returns {"from", "to", "hours", "kinds": {code: node|hub|zone}, "locations": {code: {date: [$/kW, spread]}}}. A location that
    has no price file for part of the range (a node that did not exist yet) simply has fewer days. `cache_dir` keeps each
    location's answer so a run that is stopped continues; delete it whenever the prices change.
    """
    index = json.loads((root / "index.json").read_text())
    years = list(range(pd.Timestamp(start).year, pd.Timestamp(end).year + 1))
    entries = {y: index["years"].get(str(y)) for y in years}
    if entries[years[-1]] is None:
        raise SystemExit(f"{root}: no prices for {years[-1]}")
    kinds = {r["code"]: r["kind"] for y in years if entries[y] for r in entries[y]["locations"]}
    have = {y: {r["code"] for r in entries[y]["locations"]} for y in years if entries[y]}
    cache = None
    if cache_dir:
        cache = Path(cache_dir) / f"range_{start}_{end}_{hours:g}h"
        cache.mkdir(parents=True, exist_ok=True)
    jobs, rows = [], {}
    for code in sorted(kinds):
        paths = [str(root / str(y) / f"{code}.ebp") for y in years if y in have and code in have[y]]
        if cache and (cache / f"{code}.json").exists():
            rows[code] = json.loads((cache / f"{code}.json").read_text())
        else:
            jobs.append((code, paths, start, end, hours, rte, deg))
    if rows:
        log.info("%d locations from the cache, %d to solve", len(rows), len(jobs))
    t0 = time.monotonic()
    with ProcessPoolExecutor(workers) as pool:
        for i, res in enumerate(pool.map(solve_days, jobs, chunksize=4), 1):
            rows[res["code"]] = res
            if cache:
                (cache / f"{res['code']}.json").write_text(json.dumps(res))
            if i % 100 == 0:
                log.info("%d / %d done (%.0fs)", i, len(jobs), time.monotonic() - t0)
    return {"from": start, "to": end, "hours": hours, "kinds": {c: kinds[c] for c in sorted(kinds)},
            "locations": {c: rows[c]["days"] for c in sorted(rows)}}


def run_range_from_price_files(args) -> None:
    """--from / --to with --prices-dir: write the range file described in the module docstring."""
    t0 = time.monotonic()
    doc = solve_range(Path(args.prices_dir), args.date_from, args.date_to, args.hours, args.rte, args.deg_cost, args.workers,
                      Path(args.cache_dir) if args.cache_dir else None)
    out = Path(args.out or "runs")
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"range_{args.date_from}_{args.date_to}_{args.hours:g}h.json"
    path.write_text(json.dumps(doc, separators=(",", ":")))
    n_days = sum(len(v) for v in doc["locations"].values())
    log.info("Wrote %s: %d locations, %d location-days, %.0f KB in %.0fs on %d workers", path, len(doc["locations"]), n_days,
             path.stat().st_size / 1024, time.monotonic() - t0, args.workers)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--year", type=int, default=2025)
    ap.add_argument("--hours", type=float, default=2.0)
    ap.add_argument("--rte", type=float, default=0.85)
    ap.add_argument("--deg-cost", type=float, default=10.0)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--limit", type=int, help="run only the first N nodes (for a quick test)")
    ap.add_argument("--remerge", action="store_true", help="only refresh coordinates from results/node_locations.json (no solving)")
    ap.add_argument("--prices-dir", help="read prices from the EBP files under this prices/nodes folder (needs index.json) instead of the monthly caches")
    ap.add_argument("--out", help="folder for the output file (default results/; with --prices-dir default ./runs)")
    ap.add_argument("--cache-dir", help="with --prices-dir: keep each solved location here so an interrupted run continues where it stopped")
    ap.add_argument("--generated", help="value for the file's `generated` (default: the price index's)")
    ap.add_argument("--from", dest="date_from", help="with --prices-dir and --to: first Central-time day of a day-range run (ISO date)")
    ap.add_argument("--to", dest="date_to", help="last day of the day-range run (inclusive)")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if args.date_from or args.date_to:
        if not (args.prices_dir and args.date_from and args.date_to):
            ap.error("--from and --to go together and need --prices-dir")
        run_range_from_price_files(args)
        return
    if args.prices_dir:
        args.out = args.out or "runs"
        run_from_price_files(args)
        return
    out_dir = Path(args.out) if args.out else None
    if args.remerge:
        remerge(nodes_path(args.year, args.hours, out_dir))
        return
    t0 = time.monotonic()

    rt_all = fetch_year(args.year, "RT15")
    da_all = fetch_year(args.year, "DA")
    t_load = time.monotonic() - t0
    log.info("Loaded %d RT and %d DA rows in %.0fs", len(rt_all), len(da_all), t_load)

    types = rt_all.drop_duplicates("location").set_index("location")["location_type"].astype(str)
    nodes = sorted(c for c, t in types.items() if t in NODE_TYPES)
    n_rt_intervals = rt_all["interval_start_utc"].nunique()
    rt_by = {k: g for k, g in rt_all.groupby("location", observed=True)}
    da_by = {k: g for k, g in da_all.groupby("location", observed=True)}
    del rt_all, da_all

    locs = _locations()
    hub_rt = {h: _series(rt_by[h], "RT15", args.year)[["interval_start_utc", "price"]] for h in HUBS}

    excluded: dict[str, list[str]] = {"no_da_prices": [], "rt_coverage_below_99pct": [], "days_skipped": []}
    jobs = []
    for code in HUBS + nodes:
        rt = rt_by.get(code)
        if code not in da_by:
            excluded["no_da_prices"].append(code)
            continue
        # Cheap pre-filter: nodes that started or retired mid-year cannot be complete.
        if rt is None or rt["price"].notna().sum() < 0.99 * n_rt_intervals:
            excluded["rt_coverage_below_99pct"].append(code)
            continue
        hub = code if code in HUBS else ZONE_HUB.get((locs.get(code) or {}).get("load_zone"))
        jobs.append((code, rt, da_by[code], None if code in HUBS else hub_rt.get(hub), args.year, args.hours, args.rte, args.deg_cost))
    if args.limit:
        jobs = jobs[: len(HUBS) + args.limit]
    log.info("%d resource nodes in the RT data; running %d nodes + %d hubs on %d workers",
             len(nodes), len(jobs) - len(HUBS), len(HUBS), args.workers)

    t1 = time.monotonic()
    rows = []
    with ProcessPoolExecutor(args.workers) as pool:
        for i, r in enumerate(pool.map(run_point, jobs, chunksize=4), 1):
            rows.append(r)
            if i % 50 == 0:
                log.info("%d / %d done (%.0fs)", i, len(jobs), time.monotonic() - t1)
    t_solve = time.monotonic() - t1

    hubs_out, nodes_out = [], []
    for r in rows:
        complete = r["skipped_pf"] == 0 and r["skipped_da"] == 0
        if r["code"] in HUBS:
            hubs_out.append({k: v for k, v in r.items() if not k.startswith("skipped") and k != "mdays"})
            continue
        if not complete:
            excluded["days_skipped"].append(r["code"])
            continue
        nodes_out.append({"code": r["code"], **location_fields(r["code"], locs),
                          **{k: v for k, v in r.items() if k not in ("code", "skipped_pf", "skipped_da", "days_solved", "mdays")}})
    nodes_out.sort(key=lambda r: -r["rev"])
    for i, r in enumerate(nodes_out, 1):
        r["rank"] = i

    parity = check_parity(hubs_out + nodes_out, args.year, args.hours, args.rte, args.deg_cost)

    revs = np.array([r["rev"] for r in nodes_out])
    meta = {
        "year": args.year,
        "duration_h": args.hours,
        "power_mw": POWER_MW,
        "rte": args.rte,
        "deg_cost_per_mwh": args.deg_cost,
        "method": "same daily LP as the detailed runs (model.run_year perfect foresight; model.forecast DA-schedule / RT-settle), "
        "summary metrics only",
        "price_source": "ERCOT public API archive: NP6-905-CD (RT 15-min SPP, one file per interval holding every settlement point) "
        "and NP4-190-CD (DA hourly SPP, one file per day)",
        "complete_rule": "both runs solve every day of the year (a day is skipped when more than 4 RT intervals are missing, "
        "or the DA day has a gap)",
        "n_nodes_in_data": len(nodes),
        "n_nodes": len(nodes_out),
        "n_nodes_geocoded": sum(r["lat"] is not None for r in nodes_out),
        "n_nodes_county_level": sum(r["prec"] == "county" for r in nodes_out),
        "excluded_counts": {k: len(v) for k, v in excluded.items()},
        "excluded": excluded,
        "quantiles_rev": {f"p{q}": round(float(np.percentile(revs, q)), 2) for q in (10, 25, 50, 75, 90)} if len(revs) else {},
        "fields": {
            "rev": "perfect-foresight revenue, $/kW-yr", "da_rev": "DA-scheduled, RT-settled revenue, $/kW-yr",
            "capture": "da_rev / rev on the same days", "top10": "share of PF revenue from the 10 best days",
            "cycles": "PF full cycles per year", "spread": "PF average discharge minus charge price, $/MWh",
            "corr_hub": "correlation of 15-min RT prices with the load-zone hub", "mean_price": "average RT price, $/MWh",
            "monthly": "PF revenue by month, $/kW", "monthly_da": "DA-scheduled revenue by month, $/kW",
            "lz": "ERCOT settlement load zone", "hub": "trading hub of that load zone", "sub": "substation",
            "geo": "how lat/lon were found (see results/geocoding_log_all_nodes.md)",
            "prec": "plant: EIA plant coordinates; county: county-level, drawn at the county's Census internal point",
            "county": "county for county-level placements",
        },
        "parity_with_detailed_runs": parity,
        "runtime_s": {"load_prices": round(t_load), "solve": round(t_solve), "total": round(time.monotonic() - t0)},
        "workers": args.workers,
    }
    path = nodes_path(args.year, args.hours, out_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"meta": meta, "hubs": hubs_out, "nodes": nodes_out}, separators=(",", ":")))
    log.info("Wrote %s: %d nodes (%d geocoded), %.0f KB, solve %.0fs on %d workers",
             path.name, len(nodes_out), meta["n_nodes_geocoded"], path.stat().st_size / 1024, t_solve, args.workers)
    log.info("Excluded: %s", meta["excluded_counts"])


if __name__ == "__main__":
    main()
