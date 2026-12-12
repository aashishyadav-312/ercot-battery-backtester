"""Build the V8 fleet scorecard files (estimated revenue, opportunity, capture, ranks) for every ERCOT battery.

Reads (all cached under data/raw/, fetched through the ERCOT public API archive when missing):
  disclosure_sced_<M>.parquet, disclosure_dam_<M>.parquet   data/fetch_disclosure.py (60-day disclosure, batteries only)
  ANCILLARY_RT15_<M>.parquet                                 data/fetch_ancillary.fetch_rt_mcpc_month
  RT15_ALLSP_<year>-<M>.parquet                              data/fetch_all_nodes.fetch_month (real-time price at every node)
  results/v8/fleet/resource_map.json                         scripts/build_resource_map.py
  results/node_locations.json                                load zone of each node

Writes, under <out>/fleet/ (default out: .data-live, the `data-live` worktree; files are served at /data/fleet/):
  index.json                      months (oldest first), latest, series per month, assumptions, source, generated, asOf
  <YYYY-MM>.json                  one row per reporting battery, ranked by $/kW-month (fields in docs/v8-progress-2.md)
  assets/<ID>.json                every month of one battery plus its daily dollars
  output/<YYYY-MM>/<ID>.json      15-minute net output and state of charge, latest 3 months only (older months are deleted)

An asset is one ERCOT plant (resources that share a settlement point); its id is the settlement point name.
A day counts for an asset when the archive has its SCED and day-ahead rows, it could operate, and the node's real-time
prices solve. Dollars are sums over counted days; $/kW-month figures are scaled to the whole month (days / daysInMonth).
Same inputs, same bytes: a fixed `--generated` date makes a run repeatable.

CLI:
    python -m scripts.build_fleet                  # every complete month in data/raw, oldest first
    python -m scripts.build_fleet --month 2026-10  # add one month (the monthly refresh)
    python -m scripts.build_fleet --out /tmp/x --generated 2026-12-12 --jobs 4
"""

from __future__ import annotations

import argparse
import json
import logging
import statistics
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

from data import fetch_ancillary, fetch_all_nodes, fetch_disclosure
from model import fleet as F

log = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
MAP_FILE = ROOT / "results" / "v8" / "fleet" / "resource_map.json"
LOCATIONS_FILE = ROOT / "results" / "node_locations.json"
DEFAULT_OUT = ROOT / ".data-live"
SOURCE = (
    "ERCOT 60-Day SCED and DAM Disclosure Reports (NP3-965-ER, NP3-966-ER), real-time settlement point prices (NP6-905-CD) "
    "and real-time ancillary clearing prices (NP6-331-CD), public API archive"
)
RANK_MIN_SHARE = 0.5  # an asset is ranked when it has at least this share of the fleet's best-covered days
RANK_MIN_DAYS = 7
OUTPUT_MONTHS = 3
CAPTURE_FLAG = 1.1  # capture above this is reported in the progress note, never trimmed
FORMAT = 1


def _opp_path(month: str) -> Path:
    return RAW / f"fleet_opp_{month}.parquet"


# ---------------------------------------------------------------- assets

def _zones(locations_file: Path | None = None) -> dict[str, str | None]:
    locations_file = locations_file or LOCATIONS_FILE
    if not locations_file.exists():
        return {}
    return {r["code"]: r.get("load_zone") for r in json.loads(locations_file.read_text())["nodes"]}


def load_assets(map_file: Path = MAP_FILE, locations_file: Path = LOCATIONS_FILE) -> list[dict]:
    """One dict per plant: id, name, owner, ..., resources, mw, mwh, duration."""
    res = pd.DataFrame(json.loads(map_file.read_text())["resources"])
    zones = _zones(locations_file)
    assets = []
    for plant, g in res.groupby("plant", sort=True):
        g = g.sort_values("resource")
        units = g.dropna(subset=["unit"]).drop_duplicates("unit")
        matched = len(units) > 0
        mw = float(sum(max(r.mw or 0.0, r.maxDischargeMw or 0.0) for r in g.itertuples()))
        eia_mwh = float(units["mwh"].dropna().sum()) if matched else None
        soc = float(g["socMaxMwh"].dropna().sum())
        dur, src = F.duration_hours(mw, eia_mwh or None, soc or None)
        if src == "eia":
            mwh = eia_mwh
        elif src == "telemetry":
            mwh = soc
        else:
            mwh = dur * mw
        top = units.sort_values("mw", ascending=False).iloc[0] if matched else g.iloc[0]
        node = str(g["node"].iloc[0])
        first = lambda col: next((v for v in g[col] if isinstance(v, str) and v), None) if col in g else None  # noqa: E731
        conf = first("confidence")
        assets.append(
            {
                "id": node,
                "name": str(top["unit"]) if matched else (first("name") or node),
                "owner": top["owner"] if matched and isinstance(top["owner"], str) else first("owner"),
                "county": next((c for c in g["county"] if isinstance(c, str)), None),
                "lat": _num(top["lat"]) if matched else _num(next((x for x in g["lat"] if pd.notna(x)), None)),
                "lon": _num(top["lon"]) if matched else _num(next((x for x in g["lon"] if pd.notna(x)), None)),
                "zone": zones.get(node),
                "node": node,
                "mw": round(mw, 1),
                "mwh": round(float(mwh), 1),
                "duration": dur,
                "durSource": src,
                "matched": bool(matched),
                "identity": "eia" if matched else ("ercot" if first("name") else None),
                "confidence": conf if (matched or first("name")) else None,
                "inr": first("inr"),
                "online": top["online"] if matched and isinstance(top["online"], str) else None,
                "resources": [str(r) for r in g["resource"]],
            }
        )
    return assets


def with_unmapped(assets: list[dict], sced: pd.DataFrame, dam: pd.DataFrame) -> list[dict]:
    """Add what the resource map does not know: new batteries after the map was built, and mapped ones with no size.

    A resource in the day-ahead file that is not in any asset becomes an unmatched asset (id = its most common
    settlement point, size from this month's telemetry: largest HSL, discharge or SOC, duration from peak SOC).
    A resource that joins an existing plant adds its MW to that asset. An asset whose size is zero is sized the same way.
    """
    known = {r for a in assets for r in a["resources"]}
    zero = {r for a in assets if a["mw"] <= 0 for r in a["resources"]}
    todo = sorted((set(dam["resource"].astype(str)) - known) | zero)
    if not todo:
        return assets
    by_id = {a["id"]: dict(a) for a in assets}
    peak_s = sced[sced["resource"].isin(todo)].groupby("resource", observed=True).agg(net=("net_mw", "max"), hsl=("hsl_mw", "max"), soc=("soc_mwh", "max"))
    d = dam[dam["resource"].isin(todo)]
    peak_d = d.groupby("resource", observed=True)["hsl_mw"].max()
    node_of = d.groupby("resource", observed=True)["settlement_point"].agg(lambda x: x.astype(str).value_counts().index[0] if len(x) else None)
    fresh: dict[str, dict] = {}
    changed: set[str] = set()
    zones = _zones()
    for r in todo:
        mw = float(max(peak_s["net"].get(r, 0.0), peak_s["hsl"].get(r, 0.0), peak_d.get(r, 0.0) or 0.0, 0.0))
        node = node_of.get(r)
        if mw <= 0 or not isinstance(node, str):
            continue
        soc = float(peak_s["soc"].get(r, 0.0) or 0.0)
        old = next((a for a in by_id.values() if r in a["resources"]), None)
        if old is not None:  # mapped but unsized: replace
            old["mw"] = round(old["mw"] + mw, 1)
            old["mwh"] = round(old["mwh"] + soc, 1)
            changed.add(old["id"])
            continue
        a = fresh.setdefault(node, {"id": node, "name": node, "owner": None, "county": None, "lat": None, "lon": None, "zone": zones.get(node), "node": node,
                                    "mw": 0.0, "mwh": 0.0, "matched": False, "online": None, "resources": []})
        a["mw"] = round(a["mw"] + mw, 1)
        a["mwh"] = round(a["mwh"] + soc, 1)
        a["resources"].append(r)
    for node, a in fresh.items():
        if node in by_id:  # a new resource at a plant we know
            by_id[node]["resources"] = sorted(by_id[node]["resources"] + a["resources"])
            by_id[node]["mw"] = round(by_id[node]["mw"] + a["mw"], 1)
            by_id[node]["mwh"] = round(by_id[node]["mwh"] + a["mwh"], 1)
            changed.add(node)
        else:
            by_id[node] = a
            changed.add(node)
    out = []
    for a in by_id.values():
        if a["mw"] <= 0:
            continue
        if a["id"] not in changed:
            out.append(a)
            continue
        a["duration"], a["durSource"] = F.duration_hours(a["mw"], None, a["mwh"] or None)
        if a["durSource"] == "assumed":
            a["mwh"] = round(a["duration"] * a["mw"], 1)
        out.append(a)
    log.info("sized %d resources from this month's telemetry (not in the resource map or without a size)", len(todo))
    return sorted(out, key=lambda a: a["id"])


def _num(x):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else round(float(x), 4)


# ---------------------------------------------------------------- opportunity (parallel)

def _solve_node(job: tuple[str, float, pd.Series]) -> tuple[str, float, dict[str, float]]:
    node, hours, prices = job
    return node, hours, F.opportunity_by_day(prices, hours)


def opportunity(month: str, need: set[tuple[str, float]], rt_all: pd.DataFrame, jobs: int) -> dict[tuple[str, float], dict[str, float]]:
    """$/kW per day for each (node, duration), from the month cache or by solving (4 ms a day)."""
    path = _opp_path(month)
    have: dict[tuple[str, float], dict[str, float]] = {}
    if path.exists():
        c = pd.read_parquet(path)
        for (n, h), g in c.groupby(["node", "hours"]):
            have[(str(n), float(h))] = dict(zip(g["date"], g["perKw"]))
    todo = sorted(k for k in need if k not in have)
    if todo:
        nodes = {n for n, _ in todo}
        sub = rt_all[rt_all["location"].isin(nodes)]
        grid = pd.date_range(rt_all["interval_start_utc"].min(), rt_all["interval_start_utc"].max(), freq="15min")
        series = {
            str(n): g.set_index("interval_start_utc")["price"].reindex(grid) for n, g in sub.groupby("location", observed=True)
        }
        work = [(n, h, series[n]) for n, h in todo if n in series]
        log.info("%s: solving %d node-durations", month, len(work))
        if jobs > 1 and len(work) > 8:
            with ProcessPoolExecutor(jobs) as ex:
                done = list(ex.map(_solve_node, work, chunksize=4))
        else:
            done = [_solve_node(w) for w in work]
        for n, h, d in done:
            have[(n, h)] = d
        for k in todo:
            have.setdefault(k, {})
        rows = [(n, h, day, v) for (n, h), d in sorted(have.items()) for day, v in sorted(d.items())]
        pd.DataFrame(rows, columns=["node", "hours", "date", "perKw"]).to_parquet(path, index=False)
    return have


# ---------------------------------------------------------------- one month

def month_grid(month: str) -> tuple[pd.Timestamp, int]:
    """UTC start of the local month and its number of 15-minute intervals (DST months are 1 hour shorter or longer)."""
    a = pd.Timestamp(f"{month}-01").tz_localize(F.TZ)
    b = (pd.Timestamp(f"{month}-01") + pd.offsets.MonthBegin(1)).tz_localize(F.TZ)
    return a.tz_convert("UTC"), int((b - a) / pd.Timedelta(minutes=15))


def build_month(month: str, assets: list[dict], jobs: int = 4, keep_output: bool = True) -> dict:
    """Per-asset results for one month: {id: {..., daily: {...}, output: {...}}} plus month facts."""
    sced = fetch_disclosure.fetch_month("sced", month)
    dam = fetch_disclosure.fetch_month("dam", month)
    mcpc = fetch_ancillary.fetch_rt_mcpc_month(month).set_index("interval_start_utc")
    y, m = int(month[:4]), int(month[5:])
    rt_all = fetch_all_nodes.fetch_month(y, m, "RT15")
    t0, n_int = month_grid(month)
    days_in_month = int(pd.Period(month).days_in_month)

    assets = with_unmapped(assets, sced, dam)
    by_res = {str(r): g for r, g in sced.groupby("resource", observed=True)}
    dam_res = {str(r): g for r, g in dam.groupby("resource", observed=True)}
    need = {(a["node"], a["duration"]) for a in assets}
    opp = opportunity(month, need, rt_all, jobs)
    nodes = {str(n): g.set_index("interval_start_utc")["price"] for n, g in rt_all[rt_all["location"].isin({a["node"] for a in assets})].groupby("location", observed=True)}

    out: dict[str, dict] = {}
    for a in assets:
        daily_parts, ivs, days_all = [], [], set()
        price = nodes.get(a["node"])
        od = opp.get((a["node"], a["duration"]), {})
        if price is None or not od:
            continue
        for r in a["resources"]:
            if r not in by_res or r not in dam_res:
                continue
            s, d = by_res[r], dam_res[r]
            days = F.active_days(s) & F.dam_days(d) & set(od)
            if not days:
                continue
            iv = F.settlement_intervals(s)
            daily_parts.append(F.settle(iv, d, price, mcpc, days))
            ivs.append(iv)
            days_all |= days
        if not days_all:
            continue
        daily = pd.concat(daily_parts).groupby(level=0).sum().reindex(sorted(days_all)).fillna(0.0)
        energy_d = daily["energy_da"] + daily["energy_rt"]
        as_d = daily["as_da"] + daily["as_rt"]
        opp_days = pd.Series({d: od[d] for d in daily.index})
        scale = days_in_month / len(daily)
        energy, ancillary = float(energy_d.sum()), float(as_d.sum())
        opp_kw = float(opp_days.sum())
        opp_usd = opp_kw * a["mw"] * 1000.0
        rec = {
            "energy": round(energy, 2),
            "as": round(ancillary, 2),
            "total": round(energy + ancillary, 2),
            "perKw": round((energy + ancillary) / (a["mw"] * 1000.0) * scale, 3),
            "opportunity": round(opp_kw * scale, 3),
            "capture": None if F.capture(energy, opp_usd) is None else round(F.capture(energy, opp_usd), 4),
            "days": int(len(daily)),
            "daysInMonth": days_in_month,
            "rtMissing": int(daily["rt_missing"].sum()),
        }
        daily_json = {
            d: {"energy": round(float(energy_d[d]), 2), "as": round(float(as_d[d]), 2), "mwhOut": round(float(daily.loc[d, "mwh_out"]), 2), "mwhIn": round(float(daily.loc[d, "mwh_in"]), 2)}
            for d in daily.index
        }
        output = None
        if keep_output:
            cat = pd.concat(ivs)
            net = cat["net_mw"].groupby(level=0).sum()
            soc = cat["soc_mwh"].groupby(level=0).sum()
            keep = F.local_date(net.index).isin(daily.index).to_numpy()
            net, soc = net[keep], soc[keep]
            idx = ((net.index - t0) / pd.Timedelta(minutes=15)).astype(int)
            ok = (idx >= 0) & (idx < n_int)
            nm, sm = [None] * n_int, [None] * n_int
            for i, v, w in zip(idx[ok], net[ok], soc[ok]):
                nm[i], sm[i] = round(float(v), 1), round(float(w), 1)
            output = {"id": a["id"], "month": month, "t0": t0.strftime("%Y-%m-%dT%H:%M:%SZ"), "stepMin": 15, "netMw": nm, "socMwh": sm}
        out[a["id"]] = {"rec": rec, "daily": daily_json, "output": output}
    gaps = fetch_disclosure.gap_days("sced", month)
    last = max((d for v in out.values() for d in v["daily"]), default=None)
    return {"assets": out, "assetList": assets, "missingDays": gaps, "lastDay": last, "daysInMonth": days_in_month}


# ---------------------------------------------------------------- assemble and write

def _write(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":"), sort_keys=False) + "\n")


def _read(path: Path):
    return json.loads(path.read_text()) if path.exists() else None


def _median(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 4) if xs else None


def write_month(out: Path, month: str, assets: list[dict], built: dict, generated: str, keep_output: bool) -> dict:
    """Ranks, month file, asset files (merged with earlier months), output files. Returns the month's index row."""
    fleet_dir = out / "fleet"
    by_id = {a["id"]: a for a in built["assetList"]}
    recs = built["assets"]
    fleet_days = max((v["rec"]["days"] for v in recs.values()), default=0)
    eligible = {i for i, v in recs.items() if v["rec"]["days"] >= max(RANK_MIN_DAYS, RANK_MIN_SHARE * fleet_days)}
    ranks = F.rank({i: recs[i]["rec"]["perKw"] for i in eligible})
    prev = _read(fleet_dir / f"{_prev_month(month)}.json")
    prev_rank = {r["id"]: r["rank"] for r in prev["assets"]} if prev else {}
    rows = []
    for i, v in recs.items():
        a = by_id[i]
        rows.append(
            {
                "id": i, "name": a["name"], "owner": a["owner"], "county": a["county"], "lat": a["lat"], "lon": a["lon"],
                "zone": a["zone"], "node": a["node"], "mw": a["mw"], "mwh": a["mwh"], "duration": a["duration"],
                "durSource": a["durSource"], "matched": a["matched"], "identity": a.get("identity"), "confidence": a.get("confidence"),
                "inr": a.get("inr"), "online": a["online"],
                **v["rec"],
                "rank": ranks.get(i), "rankPrev": prev_rank.get(i) if i in ranks else None,
            }
        )
    rows.sort(key=lambda r: (r["rank"] is None, r["rank"] or 0, r["id"]))
    asof = built["lastDay"]
    _write(
        fleet_dir / f"{month}.json",
        {
            "month": month, "generated": generated, "source": SOURCE, "asOf": asof, "daysInMonth": built["daysInMonth"],
            "fleetDays": fleet_days, "missingDays": built["missingDays"], "ranked": len(ranks), "assets": rows,
        },
    )
    for i, v in recs.items():
        a = by_id[i]
        path = fleet_dir / "assets" / f"{i}.json"
        cur = _read(path) or {}
        months = [m for m in cur.get("months", []) if m["month"] != month]
        months.append({"month": month, **{k: r for k, r in next(x for x in rows if x["id"] == i).items() if k in ("energy", "as", "total", "perKw", "opportunity", "capture", "rank", "rankPrev", "days", "daysInMonth", "rtMissing")}, "daysCovered": v["rec"]["days"]})
        months.sort(key=lambda m: m["month"])
        daily = {d: x for d, x in cur.get("daily", {}).items() if not d.startswith(month)}
        daily.update(v["daily"])
        _write(
            path,
            {
                "id": i, "name": a["name"], "owner": a["owner"], "county": a["county"], "lat": a["lat"], "lon": a["lon"],
                "zone": a["zone"], "node": a["node"], "mw": a["mw"], "mwh": a["mwh"], "duration": a["duration"],
                "durSource": a["durSource"], "matched": a["matched"], "identity": a.get("identity"), "confidence": a.get("confidence"),
                "inr": a.get("inr"), "online": a["online"],
                "generated": generated, "source": SOURCE, "asOf": asof,
                "months": months, "daily": dict(sorted(daily.items())),
            },
        )
        if keep_output and v["output"]:
            _write(fleet_dir / "output" / month / f"{i}.json", v["output"])
    mws = [r["mw"] for r in rows]
    return {
        "month": month, "assets": len(rows), "ranked": len(ranks), "mw": round(sum(mws), 1), "days": fleet_days,
        "medianPerKw": _median([r["perKw"] for r in rows if r["id"] in ranks]),
        "medianCapture": _median([r["capture"] for r in rows if r["id"] in ranks]),
        "weightedPerKw": _weighted(rows, ranks),
    }


def _weighted(rows: list[dict], ranks: dict) -> float | None:
    """MW-weighted $/kW-month of the ranked batteries (what a fleet index such as Modo's measures; the median is the typical battery)."""
    r = [x for x in rows if x["id"] in ranks]
    den = sum(x["mw"] * x["days"] / x["daysInMonth"] for x in r)
    return round(sum(x["total"] for x in r) / (den * 1000.0), 3) if den else None


def _prev_month(month: str) -> str:
    return str(pd.Period(month) - 1)


def write_index(out: Path, series: list[dict], generated: str, asof: str, missing: dict[str, list[str]]) -> None:
    fleet_dir = out / "fleet"
    old = (_read(fleet_dir / "index.json") or {}).get("series", [])
    merged = {s["month"]: s for s in old}
    merged.update({s["month"]: s for s in series})
    rows = [merged[m] for m in sorted(merged)]
    months = [r["month"] for r in rows]
    prev_missing = (_read(fleet_dir / "index.json") or {}).get("missingDays", {})
    prev_missing.update(missing)
    _write(
        fleet_dir / "index.json",
        {
            "format": FORMAT, "months": months, "latest": months[-1], "generated": generated, "source": SOURCE, "asOf": asof,
            "series": rows, "missingDays": dict(sorted(prev_missing.items())),
            "assumptions": [
                "Estimate from ERCOT's public 60-day disclosure, not settlement statements.",
                F.RT_AS_ASSUMPTION,
                "Not included: tolls, hedges and bilateral deals, uplift and fees, AS deployment energy adjustments.",
                "Opportunity: perfect-foresight energy revenue at the battery's node for the same duration, 85% round-trip efficiency, no wear.",
                "$ per kW-month figures are scaled to the whole month from the days with data.",
            ],
        },
    )
    for d in sorted((fleet_dir / "output").glob("*")) if (fleet_dir / "output").exists() else []:
        if d.is_dir() and d.name not in months[-OUTPUT_MONTHS:]:
            for f in d.glob("*.json"):
                f.unlink()
            d.rmdir()


def update_meta(out: Path, asof: str) -> None:
    p = out / "meta.json"
    meta = _read(p)
    if meta is None:
        return
    meta.setdefault("through", {})["fleet"] = asof
    p.write_text(json.dumps(meta, indent=2) + "\n")  # meta.json keeps its two-space layout


def complete_months() -> list[str]:
    return [m for m in fetch_disclosure.complete_months("sced") if m in set(fetch_disclosure.complete_months("dam"))]


def build(months: list[str], out: Path, generated: str, jobs: int = 4, meta: bool = True, assets: list[dict] | None = None) -> list[dict]:
    assets = assets if assets is not None else load_assets()
    all_months = sorted(set(months) | {m for m in (_read(out / "fleet" / "index.json") or {}).get("months", [])})
    keep_from = all_months[-OUTPUT_MONTHS:]
    series, asof = [], ""
    for month in months:
        built = build_month(month, assets, jobs, keep_output=month in keep_from)
        row = write_month(out, month, assets, built, generated, month in keep_from)
        series.append(row)
        asof = max(asof, built["lastDay"] or "", (_read(out / "fleet" / "index.json") or {}).get("asOf", ""))
        write_index(out, [row], generated, asof, {month: built["missingDays"]})  # after every month, so an interrupted run resumes
        if meta:
            update_meta(out, asof)
        log.info("%s: %d assets, %d ranked, median %.3f $/kW-month, last day %s", month, row["assets"], row["ranked"], row["medianPerKw"] or 0, built["lastDay"])
    return series


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--month", help="YYYY-MM; default every complete month")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT, help="data-live worktree (files go to <out>/fleet)")
    ap.add_argument("--generated", default=None, help="date written into the files (default: today)")
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--no-meta", action="store_true", help="leave meta.json alone")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    fetch_all_nodes.quiet_gridstatus()
    generated = args.generated or pd.Timestamp.now(tz=F.TZ).strftime("%Y-%m-%d")
    months = [args.month] if args.month else complete_months()
    build(months, args.out, generated, args.jobs, meta=not args.no_meta)


if __name__ == "__main__":
    main()
