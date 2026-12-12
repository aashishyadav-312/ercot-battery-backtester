"""Refresh the shared live data in one command (V7 Step 1).

Fetches the current year's prices up to yesterday (complete months from the cache, downloading the ones it lacks, plus the
current month so far), exports every location's price file, merges the year into prices/nodes/index.json and updates
meta.json. When a `.data-prices` worktree exists it also re-exports the same year there, so /v6/ keeps getting fresh
prices. Prints what changed. Needs the ERCOT_API_* secrets (see data/fetch_prices.py).

    python -m scripts.refresh_live                       # current year into .data-live
    python -m scripts.refresh_live --year 2025           # a past year (no partial month)
    python -m scripts.refresh_live --dry-run             # compute and print, write nothing

meta.json is {generated, through: {prices, ...}}; keys other steps added (nodeRuns, fleet, queue) are kept as they are.
`generated` is today's date (US/Central): the app uses it as the cache-busting `?v=`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import tempfile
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


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--year", type=int, default=None, help="default: the current year (US/Central)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT, help="the data-live worktree (default .data-live)")
    ap.add_argument("--dry-run", action="store_true", help="compute and print what would change; write nothing")
    ap.add_argument("--no-v6", action="store_true", help="do not also refresh a .data-prices worktree")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    year = args.year or pd.Timestamp.now(tz=TZ).year
    r = refresh(year, args.out, args.dry_run, v6_out=None if args.no_v6 else V6_OUT)
    print(report(year, r))


if __name__ == "__main__":
    main()
