"""Refresh the shared live data in one command (V7 Step 1).

Fetches the current year's prices up to yesterday (complete months from the cache, downloading the ones it lacks, plus the
current month so far), exports every location's price file, merges the year into prices/nodes/index.json and updates
meta.json. When a `.data-prices` worktree exists it also re-exports the same year there, so /v6/ keeps getting fresh
prices. Prints what changed. Needs the ERCOT_API_* secrets (see data/fetch_prices.py).

    python -m scripts.refresh_live                       # current year into .data-live
    python -m scripts.refresh_live --year 2025           # a past year (no partial month)
    python -m scripts.refresh_live --dry-run             # compute and print, write nothing
    python -m scripts.refresh_live --fleet-only --max-minutes 9   # only the Fleet scorecard (V8); re-run until it says "up to date"
    python -m scripts.refresh_live --fleet               # prices, then the Fleet scorecard (for a laptop run; no time limit unless --max-minutes)
    python -m scripts.refresh_live --congestion-only     # only the congestion files (V12): constraints, TPIT projects, associations
    python -m scripts.refresh_live --congestion          # prices, then the congestion files
    python -m scripts.refresh_live --track-only          # only the track record (V13): hub daily revenue, next month's range, scores
    python -m scripts.refresh_live --track               # prices, then the track record

A plain run is prices only (about 5 minutes), so it stays inside one foreground tool call. V8: the Fleet step takes every month whose 60-day disclosure is fully published and that fleet/index.json does not list yet is
fetched (SCED, DAM, real-time ancillary prices) and built with `scripts.build_fleet --month`. The step stops between stages
once `--max-minutes` has passed; re-running resumes (caches in data/raw, finished months in fleet/index.json).

meta.json is {generated, through: {prices, ...}}; keys other steps added (nodeRuns, fleet, queue) are kept as they are.
`generated` is today's date (US/Central): the app uses it as the cache-busting `?v=`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Callable

import pandas as pd

from data.fetch_prices import TZ
from scripts import export_node_prices as ex

log = logging.getLogger(__name__)

DEFAULT_OUT = Path(".data-live")
V6_OUT = Path(".data-prices")


def today() -> str:
    return f"{pd.Timestamp.now(tz=TZ):%Y-%m-%d}"


def _read_years(nodes_dir: Path) -> dict:
    path = nodes_dir / "index.json"
    return json.loads(path.read_text())["years"] if path.exists() else {}


def _summary(entry: dict | None) -> dict | None:
    if entry is None:
        return None
    return {"count": entry["count"], "bytes": entry["bytes"], "through": entry["through"]}


def _digests(year_dir: Path) -> dict[str, str]:
    return {p.name: hashlib.md5(p.read_bytes()).hexdigest() for p in year_dir.glob("*.ebp")}


def _write_meta(out: Path, through: str, generated: str) -> dict:
    """Update meta.json; `through.prices` only moves forward (refreshing a past year must not set it back)."""
    path = out / "meta.json"
    meta = json.loads(path.read_text()) if path.exists() else {}
    through = max(through, meta.get("through", {}).get("prices", ""))
    meta["generated"] = generated
    meta["through"] = {**meta.get("through", {}), "prices": through}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(meta, indent=2) + "\n")
    return meta


def refresh(
    year: int,
    out: Path = DEFAULT_OUT,
    dry_run: bool = False,
    load: Callable[[int, bool], tuple[pd.DataFrame, pd.DataFrame]] | None = None,
    v6_out: Path | None = V6_OUT,
    generated: str | None = None,
    zones: dict[str, str] | None = None,
    current_year: int | None = None,
) -> dict:
    """Refresh one year and return {"before", "after", "files_changed", "through"}. `load` is the (rt, da) loader."""
    generated = generated or today()
    load = load or ex.load_year
    current = current_year or pd.Timestamp.now(tz=TZ).year
    zones = ex._zones() if zones is None else zones

    live_nodes = out / "prices" / "nodes"
    before = _summary(_read_years(live_nodes).get(str(year)))
    old = _digests(live_nodes / str(year))

    rt, da = load(year, year == current)
    # A dry run writes into a scratch copy of the index, so it computes everything and changes nothing.
    scratch = tempfile.TemporaryDirectory() if dry_run else None
    try:
        target = Path(scratch.name) if scratch else out / "prices"
        if scratch:
            (target / "nodes").mkdir(parents=True)
            if (live_nodes / "index.json").exists():
                (target / "nodes" / "index.json").write_text((live_nodes / "index.json").read_text())
        entry = ex.export_year(year, rt, da, target, zones)
        ex.write_index(target, year, entry)
        new = _digests(target / "nodes" / str(year))
        changed = sorted(n for n, h in new.items() if old.get(n) != h)
        if not dry_run:
            _write_meta(out, entry["through"], generated)
            if v6_out is not None and (v6_out / "nodes").is_dir() and year == current:
                v6_entry = ex.export_year(year, rt, da, v6_out, zones)
                ex.write_index(v6_out, year, v6_entry)
                log.info("Also refreshed %s (v6): through %s", v6_out, v6_entry["through"])
    finally:
        if scratch:
            scratch.cleanup()
    return {
        "before": before,
        "after": _summary(entry),
        "files_changed": len(changed),
        "left_out": {k: len(v) for k, v in entry["left_out"].items()},
        "dry_run": dry_run,
    }


def report(year: int, r: dict) -> str:
    b, a = r["before"], r["after"]
    lines = [("DRY RUN, nothing written. " if r["dry_run"] else "") + f"Year {year}"]
    if b is None:
        lines.append(f"  new year: {a['count']} locations, {a['bytes'] / 1e6:.1f} MB, through {a['through']}")
    elif b == a and r["files_changed"] == 0:
        lines.append(f"  no change: {a['count']} locations, through {a['through']}")
    else:
        lines.append(f"  locations {b['count']} -> {a['count']}")
        lines.append(f"  through   {b['through']} -> {a['through']}")
        lines.append(f"  size      {b['bytes'] / 1e6:.1f} MB -> {a['bytes'] / 1e6:.1f} MB")
        lines.append(f"  price files that changed: {r['files_changed']}")
    lines.append(f"  left out: {r['left_out']}")
    return "\n".join(lines)


# ------------------------------------------------------------------ V8: the Fleet scorecard

def _month_end(month: str) -> str:
    return f"{pd.Timestamp(f'{month}-01') + pd.offsets.MonthEnd(0):%Y-%m-%d}"


def fleet_months_done(out: Path) -> list[str]:
    """Months fleet/index.json already lists (none when the scorecard was never built)."""
    path = out / "fleet" / "index.json"
    if not path.exists():
        return []
    return sorted(json.loads(path.read_text()).get("months", []))


def pending_fleet_months(out: Path, now: pd.Timestamp | None = None) -> list[str]:
    """Months whose SCED and DAM disclosure days are all published (60 days later) and that the scorecard lacks, oldest first."""
    from data import fetch_disclosure as fd

    complete = set(fd.complete_months("sced", now)) & set(fd.complete_months("dam", now))
    return sorted(complete - set(fleet_months_done(out)))


def _fetch_stage(kind: str, month: str) -> None:
    from data import fetch_ancillary as fa
    from data import fetch_disclosure as fd

    if kind == "rt":
        fa.fetch_rt_mcpc_month(month)
    else:
        fd.fetch_month(kind, month)


def _cached(kind: str, month: str) -> bool:
    from data import fetch_ancillary as fa
    from data import fetch_disclosure as fd

    return (fa.rt_mcpc_path(month) if kind == "rt" else fd.month_path(kind, month)).exists()


def _build_month(month: str, out: Path) -> None:
    subprocess.run([sys.executable, "-m", "scripts.build_fleet", "--month", month, "--out", str(out)], check=True)


def _write_fleet_meta(out: Path, generated: str) -> str | None:
    """through.fleet = last day of the newest month in fleet/index.json (only moves forward); `generated` moves so `?v=` changes."""
    months = fleet_months_done(out)
    if not months:
        return None
    path = out / "meta.json"
    meta = json.loads(path.read_text()) if path.exists() else {}
    through = max(_month_end(months[-1]), meta.get("through", {}).get("fleet", ""))
    meta["generated"] = generated
    meta["through"] = {**meta.get("through", {}), "fleet": through}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(meta, indent=2) + "\n")
    return through


def refresh_fleet(
    out: Path = DEFAULT_OUT,
    max_minutes: float = 0,
    dry_run: bool = False,
    now: pd.Timestamp | None = None,
    generated: str | None = None,
    fetch: Callable[[str, str], None] | None = None,
    cached: Callable[[str, str], bool] | None = None,
    build: Callable[[str, Path], None] | None = None,
) -> dict:
    """Fetch the disclosure caches and build the scorecard for every newly complete month. Returns what happened.

    Stages per month are SCED, DAM, real-time ancillary prices, then the build. The time limit is checked before each stage that
    has work to do, so a run stops cleanly and the next run resumes. `fetch`, `cached` and `build` are injectable for tests.
    """
    fetch, cached, build = fetch or _fetch_stage, cached or _cached, build or _build_month
    pending = pending_fleet_months(out, now)
    result: dict = {"pending": pending, "built": [], "stopped": None, "through": None, "dry_run": dry_run}
    if dry_run or not pending:
        return result
    t0 = time.monotonic()

    def out_of_time() -> bool:
        return bool(max_minutes) and time.monotonic() - t0 > max_minutes * 60

    for month in pending:
        for kind in ("sced", "dam", "rt"):
            if cached(kind, month):
                continue
            if out_of_time():
                result["stopped"] = f"{month} {kind}"
                break
            log.info("Fleet %s: fetching %s", month, kind)
            fetch(kind, month)
        if result["stopped"]:
            break
        if out_of_time():
            result["stopped"] = f"{month} build"
            break
        log.info("Fleet %s: building", month)
        build(month, out)
        if month not in fleet_months_done(out):
            raise RuntimeError(f"build_fleet --month {month} finished but fleet/index.json does not list it")
        result["built"].append(month)
    result["through"] = _write_fleet_meta(out, generated or today()) if result["built"] else None
    return result


def _fetch_constraints(year: int) -> None:
    from data import fetch_constraints as fc

    fc.fan.quiet_gridstatus()
    for market in ("RT", "DA"):
        fc.load_range((year, 1), market)


def _fetch_tpit() -> bool:
    from data import fetch_tpit

    return fetch_tpit.main([]) is not None


def _build_congestion(out: Path) -> dict:
    from scripts import build_congestion

    return build_congestion.build(out, current_year_only=True)


def refresh_congestion(
    out: Path = DEFAULT_OUT,
    dry_run: bool = False,
    year: int | None = None,
    generated: str | None = None,
    fetch: Callable[[int], None] | None = None,
    tpit: Callable[[], bool] | None = None,
    build: Callable[[Path], dict] | None = None,
) -> dict:
    """V12: fetch the current year's binding constraints (cached months are kept, the current month is re-fetched), refresh the
    TPIT project list (monthly report; a failure keeps the old list and is reported, the rest still runs), then rebuild the
    congestion files of the newest price year (`congestion/` on data-live) and move meta.json `through.congestion`.

    Run it after the price refresh: the build reads the price index for the year. Past years are not touched.
    """
    year = year or pd.Timestamp.now(tz=TZ).year
    result: dict = {"year": year, "dry_run": dry_run, "tpit_ok": None, "built": None}
    if dry_run:
        return result
    (fetch or _fetch_constraints)(year)
    result["tpit_ok"] = (tpit or _fetch_tpit)()
    result["built"] = (build or _build_congestion)(out)
    path = out / "meta.json"
    meta = json.loads(path.read_text()) if path.exists() else {}
    meta["generated"] = generated or today()
    path.write_text(json.dumps(meta, indent=2) + "\n")
    return result


def congestion_report(r: dict) -> str:
    if r["dry_run"]:
        return f"Congestion: DRY RUN, would fetch constraints for {r['year']}, refresh TPIT projects and rebuild congestion/ (nothing written)."
    b = r["built"] or {}
    lines = [f"Congestion {r['year']}: through {b.get('through')}"]
    for y, v in (b.get("built") or {}).items():
        lines.append(f"  {y}: {v['nodes']} of {v['nodesTotal']} nodes with an association")
    pr = b.get("projects") or {}
    if pr:
        lines.append(f"  projects: {pr['projects']} with a match ({pr['element']} by element), {pr['constraintsMatched']} of {pr['constraints']} constraints")
    if r["tpit_ok"] is False:
        lines.append("  TPIT projects were NOT refreshed (see results/v12/congestion/tpit_projects.error.json); the old list was used")
    return "\n".join(lines)


def refresh_track(out: Path = DEFAULT_OUT, dry_run: bool = False, today_: str | None = None, workers: int = 4,
                  run: Callable[..., dict] | None = None) -> dict:
    """V13: after the price refresh, solve the hub days that are new, rebuild the backtest when a month completed, publish next
    month's range (on the first run of the month, once, before the month begins) and score every published month that is complete.
    All of it is `scripts.build_track.run_auto`; a published file is never rewritten."""
    from scripts import build_track

    return (run or build_track.run_auto)(out, today_, workers, dry_run)


def track_report(r: dict) -> str:
    from scripts import build_track

    return build_track.report(r)


def fleet_report(r: dict) -> str:
    if not r["pending"]:
        return "Fleet scorecard: up to date (no newly complete month)."
    if r["dry_run"]:
        return f"DRY RUN, nothing fetched or built. Fleet months pending: {', '.join(r['pending'])}"
    lines = [f"Fleet scorecard: pending {', '.join(r['pending'])}; built {', '.join(r['built']) or 'none'}"]
    if r["through"]:
        lines.append(f"  meta through.fleet = {r['through']}")
    if r["stopped"]:
        lines.append(f"  stopped before {r['stopped']} (time limit); run the same command again to continue")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--year", type=int, default=None, help="default: the current year (US/Central)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT, help="the data-live worktree (default .data-live)")
    ap.add_argument("--dry-run", action="store_true", help="compute and print what would change; write nothing")
    ap.add_argument("--no-v6", action="store_true", help="do not also refresh a .data-prices worktree")
    ap.add_argument("--fleet", action="store_true", help="after the prices, also run the Fleet scorecard step (V8)")
    ap.add_argument("--fleet-only", action="store_true", help="only the Fleet scorecard step; skip the prices")
    ap.add_argument("--congestion", action="store_true", help="after the prices, also refresh the congestion files (V12)")
    ap.add_argument("--congestion-only", action="store_true", help="only the congestion files; skip the prices")
    ap.add_argument("--track", action="store_true", help="after the prices, also run the track record step (V13)")
    ap.add_argument("--track-only", action="store_true", help="only the track record step; skip the prices")
    ap.add_argument("--max-minutes", type=float, default=0, help="Fleet step: stop between stages after this long (0 = no limit)")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if not (args.fleet_only or args.congestion_only or args.track_only):
        year = args.year or pd.Timestamp.now(tz=TZ).year
        r = refresh(year, args.out, args.dry_run, v6_out=None if args.no_v6 else V6_OUT)
        print(report(year, r))
    if args.fleet or args.fleet_only:
        print(fleet_report(refresh_fleet(args.out, args.max_minutes, args.dry_run)))
    if args.congestion or args.congestion_only:
        print(congestion_report(refresh_congestion(args.out, args.dry_run)))
    if args.track or args.track_only:
        print(track_report(refresh_track(args.out, args.dry_run)))


if __name__ == "__main__":
    main()
