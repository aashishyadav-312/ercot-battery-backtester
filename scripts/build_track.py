"""Build the V13 track record on `data-live`: daily hub revenue, next month's published range, its score, and a backtest.

Next month's range for each hub, duration (1, 2, 4 h) and strategy (`pf` perfect foresight, `plan` day-ahead plan settled in real
time) is built from history only (`model.track`), published before the month begins and never changed, then scored once the month
is over. Everything is deterministic: the same price files and arguments write the same bytes.

Files written under `<out>/track/` (shapes are in each file's `fields`):

    daily_<YEAR>.json     per hub, duration and strategy, $/kW per day net of degradation, one value per day of the year (null = not
                          solved or not yet on file). From the hub price files; a past year is built once, the current year again
                          whenever prices moved.
    <YYYY-MM>.json        the published range for that month: { month, published, hubs: { HB: { "1": { pf: [p90,p50,p10], plan: [..] } } } }
    scores.json           one row per published cell once its month is complete: actual, inside / below / above, pinball losses
    backtest.json         the same method run for every month of 2025 and 2026 using only data before each month, labelled as a
                          backtest (it was not published in advance)
    index.json            what exists: published months with their commit-history link, scored months, backtest span

Commands (run from the repository root, with the data-live worktree at .data-live):

    python -m scripts.build_track --daily                       # hub daily revenue for every price year (about 90 s on 4 cores)
    python -m scripts.build_track --backtest                    # backtest.json
    python -m scripts.build_track --publish 2027-01             # publish a month (refuses if it exists or has begun)
    python -m scripts.build_track --score                       # score every published month that is complete
    python -m scripts.build_track --auto                        # all of the above as the weekly task needs them
    python -m scripts.build_track --rebuild-check 2027-01       # rebuild a published month in memory and compare the bytes
"""

from __future__ import annotations

import argparse
import json
import logging
import time
from concurrent.futures import ProcessPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

from model import track as T

log = logging.getLogger(__name__)

REPO = "aashishyadav-312/ercot-battery-backtester"
POWER_MW = 100.0
RTE = 0.85
DEG_COST = 10.0
BACKTEST_FROM, BACKTEST_TO = "2025-01", "2026-12"
# --auto publishes next month on the first run in this month or later. The current method only reads windows that end at least ten
# months before the month it ranges, so the bytes are the same whatever day it runs; publishing early gives more lead time and means one
# run in the month is enough, whether the scheduled task is weekly or monthly (V13 review). A method that reads recent days would need
# a later day here.
PUBLISH_FROM_DAY = 1
LATE_AFTER_DAYS = 14  # a month scored more than this many days after it ended is marked late
LABEL = "Next month's range from history, scored after the fact"
BACKTEST_LABEL = "Backtest of the method, not published in advance"
SOURCE = "prices/nodes (ERCOT public API archive: NP6-905-CD real-time 15 min, NP4-190-CD day-ahead hourly), solved as track/daily_<year>.json"
_BATTERY = f"{POWER_MW:g} MW battery, round-trip efficiency {RTE:g}, wear cost ${DEG_COST:g}/MWh, net of degradation"
UNITS = f"$/kW for the month, {_BATTERY}"
METHOD_LINES = [
    "Take what each hub earned every day in the same month, plus 15 days either side, in every earlier year on file.",
    "Build 10,000 synthetic months from random 7-day blocks of those days, using only days before the month begins.",
    "P90 (downside) is the 10th percentile, P50 the median, P10 (upside) the 90th percentile. No price model, no fleet growth.",
]
RANGE_FIELDS = {
    "pf": "[P90 (downside), P50, P10 (upside)] of the month's perfect-foresight revenue, $/kW",
    "plan": "[P90 (downside), P50, P10 (upside)] of the month's day-ahead-plan revenue (planned day ahead, settled real time), $/kW",
}
SCORE_FIELDS = {
    "actual": "the month's revenue, $/kW (scaled to the full month when some days did not solve, see daysSolved)",
    "inside": "P90 <= actual <= P10", "below": "actual < P90", "above": "actual > P10",
    "pinball90": "pinball loss of the P90 (downside) value at quantile level 0.1, $/kW",
    "pinball50": "pinball loss of the P50 value at level 0.5, $/kW",
    "pinball10": "pinball loss of the P10 (upside) value at level 0.9, $/kW",
    "late": "scored more than 14 days after the month ended (its prices were incomplete until then)",
}


# ------------------------------------------------------------------ small helpers

def _today() -> str:
    from data.fetch_prices import TZ

    return f"{pd.Timestamp.now(tz=TZ):%Y-%m-%d}"


def _track(out: Path) -> Path:
    return out / "track"


def _dump(path: Path, doc: dict, indent: int | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(doc, indent=indent, separators=None if indent else (",", ":")) + ("\n" if indent else "")
    path.write_text(text)


def _read(path: Path):
    return json.loads(path.read_text()) if path.exists() else None


def _month_of(day: str) -> str:
    return day[:7]


def _price_index(out: Path) -> dict:
    return json.loads((out / "prices" / "nodes" / "index.json").read_text())["years"]


def prices_through(out: Path) -> str:
    return max(e["through"] for e in _price_index(out).values())


# ------------------------------------------------------------------ daily hub revenue

def solve_hub(job: tuple) -> dict:
    """One hub, year and duration: {date: $/kW} for the perfect-foresight run and for the day-ahead plan (net of degradation)."""
    from model.forecast import run_da_schedule
    from model.run_year import SOC0_FRAC, run_year
    from scripts.run_all_nodes import _price_file

    hub, path, year, hours = job
    logging.getLogger("model").setLevel(logging.ERROR)
    logging.getLogger("data").setLevel(logging.ERROR)
    rt, da = _price_file(path)
    pf = run_year(hub, year, POWER_MW, hours, RTE, DEG_COST, prices=rt)
    dar = run_da_schedule(rt, da, POWER_MW, hours, RTE, DEG_COST, SOC0_FRAC, days=pf["daily"]["date"].tolist())
    scale = POWER_MW * 1000
    return {
        "hub": hub, "year": year, "hours": hours,
        "pf": {d: round(float(v) / scale, 4) for d, v in zip(pf["daily"]["date"], pf["daily"]["revenue"])},
        "plan": {d: round(float(v) / scale, 4) for d, v in zip(dar["daily"]["date"], dar["daily"]["da_rt_revenue"])},
    }


def daily_path(out: Path, year: int) -> Path:
    return _track(out) / f"daily_{year}.json"


def build_daily(out: Path, workers: int = 4, force: bool = False, generated: str | None = None) -> list[int]:
    """Write daily_<year>.json for every price year that has none or whose prices moved. Returns the years written."""
    years = _price_index(out)
    todo = []
    for y, entry in sorted(years.items()):
        old = _read(daily_path(out, int(y)))
        if force or old is None or old["asOf"] != entry["through"]:
            todo.append(int(y))
    if not todo:
        return []
    hubs = [h for h in T.HUBS if all(any(r["code"] == h for r in years[str(y)]["locations"]) for y in todo)]
    jobs = [(h, str(out / "prices" / "nodes" / str(y) / f"{h}.ebp"), y, float(d)) for y in todo for h in hubs for d in T.DURATIONS]
    t0 = time.monotonic()
    with ProcessPoolExecutor(workers) as pool:
        results = list(pool.map(solve_hub, jobs, chunksize=1))
    log.info("solved %d hub-years in %.0f s on %d workers", len(jobs), time.monotonic() - t0, workers)
    for y in todo:
        n = 366 if pd.Timestamp(year=y, month=12, day=31).dayofyear == 366 else 365
        days = [(date(y, 1, 1) + timedelta(days=i)).isoformat() for i in range(n)]
        by_hub: dict = {}
        for r in (r for r in results if r["year"] == y):
            cell = by_hub.setdefault(r["hub"], {}).setdefault(str(int(r["hours"])), {})
            for s in T.STRATEGIES:
                cell[s] = [r[s].get(d) for d in days]
        doc = {
            "year": y, "generated": generated or _today(), "source": SOURCE, "asOf": years[str(y)]["through"],
            "start": days[0], "days": n, "units": f"$/kW per day, {_BATTERY}",
            "fields": {"hubs.<hub>.<hours>.<strategy>": "one value per day from start (null: not solved or not yet on file); strategy pf = perfect foresight, plan = day-ahead plan settled in real time"},
            "hubs": dict(sorted(by_hub.items())),
        }
        _dump(daily_path(out, y), doc)
    return todo


def load_series(out: Path) -> tuple[dict, str]:
    """({(hub, dur, strategy): {iso date: $/kW}}, daily data through) from every daily_<year>.json."""
    series: dict = {}
    through = ""
    for path in sorted(_track(out).glob("daily_*.json")):
        d = json.loads(path.read_text())
        through = max(through, d["asOf"])
        start = date.fromisoformat(d["start"])
        for hub, durs in d["hubs"].items():
            for dur, strats in durs.items():
                for s, vals in strats.items():
                    row = series.setdefault((hub, int(dur), s), {})
                    for i, v in enumerate(vals):
                        if v is not None:
                            row[(start + timedelta(days=i)).isoformat()] = v
    return series, through


# ------------------------------------------------------------------ ranges, publication, scores

def build_ranges(series: dict, month: str) -> tuple[dict, list[int]]:
    """{hub: {dur: {strategy: [p90, p50, p10]}}} for `month` and the past years used. Cells without enough history are left out."""
    hubs: dict = {}
    years: set = set()
    for (hub, dur, s), ser in sorted(series.items()):
        r = T.month_range(ser, month)
        if r is None:
            continue
        years |= set(r["years"])
        hubs.setdefault(hub, {}).setdefault(str(dur), {})[s] = [r["p90"], r["p50"], r["p10"]]
    return hubs, sorted(years)


def published_doc(series: dict, month: str, published: str, as_of: str) -> dict:
    hubs, years = build_ranges(series, month)
    if not hubs:
        raise SystemExit(f"{month}: not enough history to build a range")
    return {
        "month": month, "published": published, "generated": published, "asOf": as_of, "source": SOURCE, "label": LABEL,
        "units": UNITS,
        "method": {"lines": METHOD_LINES, "draws": T.DRAWS, "blockDays": T.BLOCK, "padDays": T.PAD, "seed": T.seed_of(month),
                   "years": years, "rule": "windows are anchored in years before the month's year, so every day used is before the month begins"},
        "fields": RANGE_FIELDS,
        "hubs": hubs,
    }


def publish(out: Path, series: dict, month: str, published: str, as_of: str) -> str:
    """Write track/<month>.json. A published month is never changed: an existing identical file is kept, a different one is refused."""
    if date.fromisoformat(published) >= T.month_start(month):
        raise SystemExit(f"{month}: a range can only be published before the month begins (published-on {published})")
    path = _track(out) / f"{month}.json"
    doc = published_doc(series, month, published, as_of)
    text = json.dumps(doc, separators=(",", ":"))
    if path.exists():
        if path.read_text() == text:
            return "kept"
        raise SystemExit(f"{path} is already published and would change; published months are never rewritten")
    _dump(path, doc)
    return "published"


def _cells(doc: dict):
    for hub, durs in doc["hubs"].items():
        for dur, strats in durs.items():
            for s, rng in strats.items():
                yield hub, int(dur), s, rng


def _published_months(out: Path) -> list[str]:
    return sorted(p.stem for p in _track(out).glob("????-??.json"))


def score_pending(out: Path, series: dict, through: str, today: str, generated: str) -> int:
    """Append a score row for every published cell whose month is over and complete. Returns the rows added."""
    path = _track(out) / "scores.json"
    old = _read(path) or {"scores": []}
    rows = list(old["scores"])
    have = {(r["month"], r["hub"], r["dur"], r["strategy"]) for r in rows}
    added = 0
    for month in _published_months(out):
        if T.month_end(month).isoformat() > through:
            continue
        doc = json.loads((_track(out) / f"{month}.json").read_text())
        for hub, dur, s, rng in _cells(doc):
            if (month, hub, dur, s) in have:
                continue
            tot = T.month_total(series.get((hub, dur, s), {}), month)
            if not tot["complete"]:
                continue
            late = (date.fromisoformat(today) - T.month_end(month)).days > LATE_AFTER_DAYS
            rows.append({"month": month, "hub": hub, "dur": dur, "strategy": s, "range": rng, **T.score_cell(tot["actual"], rng),
                         "daysSolved": tot["solved"], "late": late})
            added += 1
    if not added and path.exists():
        return 0
    rows.sort(key=lambda r: (r["month"], r["hub"], r["dur"], r["strategy"]))
    _dump(path, {"generated": generated, "source": SOURCE, "asOf": through, "label": LABEL, "units": UNITS, "fields": SCORE_FIELDS,
                 "scores": rows, "summary": T.summarize(rows)})
    return added


def build_backtest(out: Path, series: dict, through: str, generated: str) -> dict:
    """Ranges for every month from BACKTEST_FROM to BACKTEST_TO that is complete, from days before each month only, and their scores."""
    cells, months = [], []
    for month in T.months_between(BACKTEST_FROM, BACKTEST_TO):
        if T.month_end(month).isoformat() > through:
            break
        added = 0
        for (hub, dur, s), ser in sorted(series.items()):
            r = T.month_range(ser, month)
            tot = T.month_total(ser, month)
            if r is None or not tot["complete"]:
                continue
            rng = [r["p90"], r["p50"], r["p10"]]
            cells.append({"month": month, "hub": hub, "dur": dur, "strategy": s, "range": rng, **T.score_cell(tot["actual"], rng)})
            added += 1
        if added:
            months.append(month)
    doc = {"generated": generated, "source": SOURCE, "asOf": through, "label": BACKTEST_LABEL, "units": UNITS,
           "method": {"lines": METHOD_LINES, "draws": T.DRAWS, "blockDays": T.BLOCK, "padDays": T.PAD,
                      "rule": "each month's range uses only days before that month begins (look-ahead tested)"},
           "fields": {**RANGE_FIELDS, **SCORE_FIELDS}, "months": months, "cells": cells, "summary": T.summarize(cells)}
    _dump(_track(out) / "backtest.json", doc)
    return doc["summary"]


def write_index(out: Path, generated: str, through: str) -> None:
    published = []
    for m in _published_months(out):
        d = json.loads((_track(out) / f"{m}.json").read_text())
        published.append({"month": m, "file": f"{m}.json", "published": d["published"],
                          "url": f"https://github.com/{REPO}/commits/data-live/track/{m}.json"})
    scores = _read(_track(out) / "scores.json")
    backtest = _read(_track(out) / "backtest.json")
    doc = {
        "generated": generated, "source": SOURCE, "asOf": through, "label": LABEL,
        "hubs": list(T.HUBS), "durations": list(T.DURATIONS), "strategies": list(T.STRATEGIES),
        "published": published,
        "scores": {"file": "scores.json", "months": sorted({r["month"] for r in scores["scores"]}) if scores else []},
        "backtest": {"file": "backtest.json", "months": backtest["months"], "label": BACKTEST_LABEL} if backtest else None,
        "daily": {"years": sorted(int(p.stem.split("_")[1]) for p in _track(out).glob("daily_*.json"))},
    }
    _dump(_track(out) / "index.json", doc, indent=2)
    meta_path = out / "meta.json"
    meta = _read(meta_path) or {"through": {}}
    meta["generated"] = generated
    meta["through"]["track"] = through
    meta_path.write_text(json.dumps(meta, indent=2) + "\n")


# ------------------------------------------------------------------ the weekly step

def run_auto(out: Path, today: str | None = None, workers: int = 4, dry_run: bool = False) -> dict:
    """Prices already refreshed: daily revenue, backtest, publish next month when due, score what is complete, index, meta."""
    today = today or _today()
    result: dict = {"today": today, "daily": [], "published": None, "scored": 0, "backtest": None, "dry_run": dry_run}
    nxt = T.next_month(_month_of(today))
    due = date.fromisoformat(today).day >= PUBLISH_FROM_DAY and not (_track(out) / f"{nxt}.json").exists()
    result["due"] = nxt if due else None
    if dry_run:
        return result
    result["daily"] = build_daily(out, workers, generated=today)
    series, through = load_series(out)
    result["through"] = through
    old_bt = _read(_track(out) / "backtest.json")
    complete = [m for m in T.months_between(BACKTEST_FROM, BACKTEST_TO) if T.month_end(m).isoformat() <= through]
    if old_bt is None or old_bt["months"] != complete:
        result["backtest"] = build_backtest(out, series, through, today)["overall"]
    if due:
        result["published"] = {"month": nxt, "status": publish(out, series, nxt, today, through)}
    result["scored"] = score_pending(out, series, through, today, today)
    write_index(out, today, through)
    return result


def report(r: dict) -> str:
    if r["dry_run"]:
        return f"Track record: DRY RUN. Today {r['today']}; next month to publish: {r['due'] or 'not due'} (nothing written)."
    lines = [f"Track record through {r['through']}: daily revenue built for {r['daily'] or 'no year (up to date)'}"]
    if r["backtest"]:
        b = r["backtest"]
        lines.append(f"  backtest rebuilt: {b['n']} cells, hit rate {b['hitRate']:.1%}")
    lines.append(f"  published: {r['published']['month'] + ' (' + r['published']['status'] + ')' if r['published'] else 'nothing due'}; score rows added: {r['scored']}")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=Path(".data-live"), help="the data-live worktree (default .data-live)")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--today", help="override today's date (ISO), for tests and rebuilds")
    ap.add_argument("--daily", action="store_true", help="build the daily hub revenue files (past years once, the current year when prices moved)")
    ap.add_argument("--force", action="store_true", help="with --daily: rebuild every year")
    ap.add_argument("--backtest", action="store_true", help="write backtest.json")
    ap.add_argument("--publish", metavar="YYYY-MM", help="publish that month's range (before it begins; never changed afterwards)")
    ap.add_argument("--published-on", help="with --publish: the date to record (default today)")
    ap.add_argument("--score", action="store_true", help="score every published month that is complete")
    ap.add_argument("--auto", action="store_true", help="everything the weekly task needs, in order")
    ap.add_argument("--dry-run", action="store_true", help="with --auto: print what is due, write nothing")
    ap.add_argument("--rebuild-check", metavar="YYYY-MM", help="rebuild a published month in memory from the daily files and compare the bytes")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    today = args.today or _today()
    out = args.out
    if args.auto:
        print(report(run_auto(out, today, args.workers, args.dry_run)))
        return
    if args.daily:
        print("daily revenue built for:", build_daily(out, args.workers, args.force, today) or "no year (up to date)")
    if args.backtest or args.publish or args.score or args.rebuild_check:
        series, through = load_series(out)
        if args.backtest:
            s = build_backtest(out, series, through, today)
            print(f"backtest: {s['overall']['n']} cells, hit rate {s['overall']['hitRate']:.1%}")
        if args.publish:
            print(args.publish, publish(out, series, args.publish, args.published_on or today, through))
        if args.score:
            print("score rows added:", score_pending(out, series, through, today, today))
        if args.rebuild_check:
            path = _track(out) / f"{args.rebuild_check}.json"
            old = json.loads(path.read_text())
            new = json.dumps(published_doc(series, args.rebuild_check, old["published"], old["asOf"]), separators=(",", ":"))
            same = new == path.read_text()
            print(f"{args.rebuild_check}: rebuilt file is {'byte-identical' if same else 'DIFFERENT'}")
            raise SystemExit(0 if same else 1)
        write_index(out, today, through)


if __name__ == "__main__":
    main()
