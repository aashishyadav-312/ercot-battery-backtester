"""Publish a price file for every ERCOT settlement point that can host a battery (v6 Step 1).

Reads the all-settlement-point monthly caches written by data/fetch_all_nodes.py
(data/raw/{RT15,DA}_ALLSP_{year}-{month}.parquet) and writes, under <out>/nodes/:

    <YEAR>/<LOC>.ebp        one EBP1 price file per location (format: data/price_files.py)
    index.json              years -> { through, count, bytes, locations: [ { code, kind, zone, bytes } ] }
    stats_<YEAR>.json       years -> per location { mean, std, p5, p95, negShare, spread2h }

Which locations are kept:

* resource nodes (ERCOT type RN) that pass the completeness rule of scripts/run_all_nodes.py: a DA series exists
  and RT has at least 99% of the year's intervals. (That script's later "every day solves" check needs the LP and is
  not repeated here: a price file with a few gappy days is still useful, and the browser skips those days itself.)
* the five trading hubs (HB_HOUSTON, HB_NORTH, HB_SOUTH, HB_WEST, HB_PAN) and the eight load zones (LZ_*).

Each series is shaped like data.fetch_prices.fetch returns it (complete UTC grid from the year's first interval to
the last one seen, single missing intervals forward-filled, longer gaps left missing) using the same helper.
Output is deterministic: same caches in, same bytes out.

CLI:
    python -m scripts.export_node_prices --year 2025 --out .data-prices
    python -m scripts.export_node_prices --year 2026 --out .data-prices --partial   # also the current month so far
"""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path

import numpy as np
import pandas as pd

from data import price_files
from data.fetch_all_nodes import fetch_year
from data.fetch_prices import TZ, _fill_gaps
from model.run_year import MAX_GAP_INTERVALS, RESULTS_DIR

log = logging.getLogger(__name__)

HUBS = ("HB_HOUSTON", "HB_NORTH", "HB_SOUTH", "HB_WEST", "HB_PAN")
NODE_TYPE = "RN"
ZONE_TYPES = ("LZ", "LZEW")
MIN_RT_SHARE = 0.99  # same cheap rule as scripts/run_all_nodes.py
SOURCES = {"rt": "ERCOT public API archive NP6-905-CD", "da": "ERCOT public API archive NP4-190-CD"}
FORMAT = "EBP1 per location-year (see data/price_files.py); index and stats are described in docs/PLAN_V6.md"
LOCATIONS_FILE = RESULTS_DIR / "node_locations.json"


def kind_of(code: str, loc_type: str) -> str | None:
    """"node", "zone", "hub" or None when the settlement point is not offered."""
    if loc_type == NODE_TYPE:
        return "node"
    if code in HUBS:
        return "hub"
    if code.startswith("LZ_") and loc_type in ZONE_TYPES:
        return "zone"
    return None


def _series(df: pd.DataFrame, market: str, year: int) -> pd.DataFrame:
    """One point's rows from the all-point cache, in the shape data.fetch_prices.fetch returns."""
    out = df[["interval_start_utc", "price"]].copy()
    out["location"] = str(df["location"].iloc[0])
    out["market"] = market
    out = out.sort_values("interval_start_utc").reset_index(drop=True)
    return _fill_gaps(out, market, year)


def day_spreads_dated(rt: pd.DataFrame) -> tuple[list[str], np.ndarray]:
    """Per local day (ISO dates, values): mean of the 8 highest 15-minute prices minus mean of the 8 lowest.

    Only days present in full in the grid and missing at most MAX_GAP_INTERVALS prices count, the same rule the
    daily model uses (a short day at the end of a year-to-date file is left out).
    """
    price = rt["price"].to_numpy(dtype=float)
    day = rt["interval_start_local"].dt.strftime("%Y-%m-%d").to_numpy()
    starts = np.flatnonzero(np.r_[True, day[1:] != day[:-1]])
    bounds = np.r_[starts, len(day)]
    dates, out = [], []
    for a, b in zip(bounds[:-1], bounds[1:]):
        n = b - a
        v = price[a:b]
        v = v[np.isfinite(v)]
        if n < 92 or n - len(v) > MAX_GAP_INTERVALS or len(v) < 16:
            continue
        s = np.sort(v)
        dates.append(str(day[a]))
        out.append(s[-8:].mean() - s[:8].mean())
    return dates, np.asarray(out)


def day_spreads(rt: pd.DataFrame) -> np.ndarray:
    """The values of day_spreads_dated (the 2 h spread rule used by the stats files)."""
    return day_spreads_dated(rt)[1]


def stats_of(rt: pd.DataFrame) -> dict:
    p = rt["price"].to_numpy(dtype=float)
    p = p[np.isfinite(p)]
    sp = day_spreads(rt)
    return {
        "mean": round(float(p.mean()), 2),
        "std": round(float(p.std()), 2),
        "p5": round(float(np.percentile(p, 5)), 2),
        "p95": round(float(np.percentile(p, 95)), 2),
        "negShare": round(float((p < 0).mean()), 4),
        "spread2h": round(float(sp.mean()), 2) if len(sp) else None,
    }


def _zones() -> dict[str, str]:
    if not LOCATIONS_FILE.exists():
        log.warning("%s not found; nodes will have no load zone", LOCATIONS_FILE.name)
        return {}
    return {r["code"]: r.get("load_zone") for r in json.loads(LOCATIONS_FILE.read_text())["nodes"]}


def export_year(year: int, rt_all: pd.DataFrame, da_all: pd.DataFrame, out: Path, zones: dict[str, str] | None = None) -> dict:
    """Write every file of one year and return the year's index entry. rt_all and da_all are the all-point frames."""
    zones = zones or {}
    types = rt_all.drop_duplicates("location").set_index("location")["location_type"].astype(str)
    kinds = {c: k for c, t in types.items() if (k := kind_of(str(c), t))}
    n_rt = rt_all["interval_start_utc"].nunique()
    rt_by = {str(k): g for k, g in rt_all.groupby("location", observed=True) if str(k) in kinds}
    da_by = {str(k): g for k, g in da_all.groupby("location", observed=True)}

    year_dir = out / "nodes" / str(year)
    year_dir.mkdir(parents=True, exist_ok=True)
    stats, locations, left_out = {}, [], {"no_da_prices": [], "rt_coverage_below_99pct": []}
    through = None
    for code in sorted(rt_by):
        rt_raw = rt_by[code]
        if code not in da_by:
            left_out["no_da_prices"].append(code)
            continue
        if rt_raw["price"].notna().sum() < MIN_RT_SHARE * n_rt:
            left_out["rt_coverage_below_99pct"].append(code)
            continue
        rt, da = _series(rt_raw, "RT15", year), _series(da_by[code], "DA", year)
        size = price_files.write(year_dir / f"{code}.ebp", code, year, rt, da, SOURCES)
        stats[code] = stats_of(rt)
        kind = kinds[code]
        zone = code if kind == "zone" else (zones.get(code) if kind == "node" else None)
        locations.append({"code": code, "kind": kind, "zone": zone, "bytes": size})
        last = rt["interval_start_local"].iloc[-1].strftime("%Y-%m-%d")
        through = last if through is None else max(through, last)

    (out / "nodes" / f"stats_{year}.json").write_text(
        json.dumps({"year": year, "locations": dict(sorted(stats.items()))}, separators=(",", ":")) + "\n"
    )
    log.info("%d: %d locations (%d nodes), left out %s", year, len(locations), sum(l["kind"] == "node" for l in locations),
             {k: len(v) for k, v in left_out.items()})
    return {
        "through": through,
        "count": len(locations),
        "bytes": sum(l["bytes"] for l in locations),
        "locations": locations,
        "left_out": {k: sorted(v) for k, v in left_out.items()},
    }


def write_index(out: Path, year: int, entry: dict) -> dict:
    """Merge one year's entry into nodes/index.json (other years stay as they are)."""
    path = out / "nodes" / "index.json"
    years = json.loads(path.read_text())["years"] if path.exists() else {}
    years[str(year)] = {k: v for k, v in entry.items() if k != "left_out"}
    years = dict(sorted(years.items()))
    # Deterministic on purpose: the date of the newest data, not the clock.
    doc = {"format": FORMAT, "generated": max(y["through"] for y in years.values()), "years": years}
    path.write_text(json.dumps(doc, separators=(",", ":")) + "\n")
    return doc


def load_partial_month(year: int, market: str):
    """The current month so far (complete days only), fetched straight from the archive and not cached."""
    from data import fetch_all_nodes as fan
    from data.fetch_prices import _api_client

    today = pd.Timestamp.now(tz=TZ).tz_localize(None).normalize()
    if today.year != year or today.day < 2:
        return None
    month = today.month
    report = fan.REPORTS[market]
    api = _api_client()
    docs = fan.list_docs(api, report, *fan._post_window(market, year, month))
    files = fan.download_docs(api, report, [d for d, _ in docs])
    df = fan.parse(market, [(files[d], posted) for d, posted in docs], year, month)
    local_day = df["interval_start_utc"].dt.tz_convert(TZ).dt.tz_localize(None).dt.normalize()
    return df[local_day < today]


def load_year(year: int, partial: bool = False) -> tuple[pd.DataFrame, pd.DataFrame]:
    """The year's RT and DA all-point frames: complete months from the cache (downloaded when missing), and with
    `partial` the current month up to yesterday as well."""
    rt, da = fetch_year(year, "RT15"), fetch_year(year, "DA")
    if partial:
        extra_rt, extra_da = load_partial_month(year, "RT15"), load_partial_month(year, "DA")
        if extra_rt is not None:
            rt = pd.concat([rt, extra_rt], ignore_index=True)
        if extra_da is not None:
            da = pd.concat([da, extra_da], ignore_index=True)
    return rt, da


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--year", type=int, required=True)
    ap.add_argument("--out", type=Path, default=Path(".data-prices"))
    ap.add_argument("--partial", action="store_true", help="add the current month up to yesterday (current year only)")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    rt, da = load_year(args.year, args.partial)
    entry = export_year(args.year, rt, da, args.out, _zones())
    write_index(args.out, args.year, entry)
    log.info("Wrote %s: %d locations, %.1f MB, through %s", args.out / "nodes", entry["count"], entry["bytes"] / 1e6, entry["through"])


if __name__ == "__main__":
    main()
