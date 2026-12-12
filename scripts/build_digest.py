"""Build the weekly digest for the site (V9 Step 1): what changed at each node last week.

Reads  <data>/prices/nodes/       price files (through scripts.run_all_nodes day ranges: 2 h perfect-foresight revenue per day)
       <data>/runs/nodes_<latest year>_2h.json   node positions (for "batteries added nearby")
       <data>/assets/batteries.json              operating, planned and queued batteries
       <data>/fleet/index.json, <month>.json     the newest fleet scorecard month
Writes <data>/digest/<DATE>.json   one per week; DATE = the Monday after the week (the day it is built)
       <data>/digest/latest.json   a copy of the newest one
       <data>/digest/index.json    { weeks: [ { date, from, to, file } ] }, newest first
       <data>/digest/feed.xml      Atom feed, one entry per week (newest 26)
       <data>/digest/assets/<DATE>.json   the batteries seen at that build, so the next build can say what was added
and moves meta.json `through.digest` to the end of the week.

A week is Monday to Sunday, Central time, and is the newest one the price index covers completely. Per location (every
resource node, hub and zone in the price index):

  spread7      mean daily 2 h spread over the 7 days of the week, $/MWh (the 8 highest minus the 8 lowest 15-minute prices of a
               day, the rule of prices/nodes/stats_<year>.json)
  spread28     the same over the 28 days before the week (not including it)
  spreadChange spread7 / spread28 - 1, a fraction; null when spread28 is zero or less
  spreadWeeks  five weekly means, oldest first, the last one is the week
  mtd          perfect-foresight 2 h revenue (100 MW, RTE 0.85, $10/MWh degradation, the site's run settings), $/kW, from the 1st
               of the month to the end of the week
  mtdLastYear  the same calendar days one year earlier
  pct30        percentile (0 to 100, the v7 rule in scripts.build_reports) of the 30-day 2 h revenue ending with the week, among
               resource nodes; pct30Prev the same for the 30 days before; null for hubs and zones
Revenue windows need every day solved; a spread mean needs at least 80% of its days. Otherwise the value is null.

Deterministic: the same price files, batteries and fleet files give the same bytes (no clock in the output; `generated` comes from
meta.json or --generated).

    python -m scripts.build_digest --data .data-live --cache-dir /tmp/digest-cache
"""

from __future__ import annotations

import argparse
import json
import logging
import math
import re
from calendar import monthrange
from datetime import date, timedelta
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np

from scripts.build_reports import percentiles
from scripts.run_all_nodes import solve_range

log = logging.getLogger(__name__)

HOURS = 2.0
RTE = 0.85
DEG_COST = 10.0
#: "Batteries added nearby" reaches this far from a node (the same default as web/src/v7/assets/config.ts, miles).
NEARBY_MILES = 50.0
KM_PER_MILE = 1.609344
#: A spread mean needs this share of its days (revenue sums need all of them).
MIN_SPREAD_SHARE = 0.8
FEED_ENTRIES = 26
TOP_MOVERS = 3
TOP_FLEET = 3
FLEET_MOVERS = 2
QUEUE_ITEMS = 5
SITE_ROOT = "https://aashishyadav-312.github.io/ercot-battery-backtester/"
#: Where the feed entries point. The page lives in the newest version of the site; change it when a newer version takes over.
SITE_LINK = SITE_ROOT + "v9/#/watch"
SOURCE = ("prices/nodes (ERCOT public API archive: NP6-905-CD real-time 15 min), assets/batteries.json (EIA-860M, ERCOT GIS report) "
          "and fleet/ (ERCOT 60-day disclosure) on data-live; daily battery LP, 2 h, 100 MW, RTE 0.85, $10/MWh degradation")
FIELDS = {
    "spread7": "mean daily 2 h price spread over the week, $/MWh",
    "spread28": "mean daily 2 h price spread over the 28 days before the week, $/MWh",
    "spreadChange": "spread7 / spread28 - 1 (a fraction); null when spread28 <= 0",
    "spreadWeeks": "five weekly mean spreads, oldest first; the last is the week, $/MWh",
    "mtd": "perfect-foresight 2 h revenue, 1st of the month to the end of the week, $/kW",
    "mtdLastYear": "the same calendar days a year earlier, $/kW",
    "pct30": "percentile (0 to 100) of the 30-day 2 h revenue among resource nodes; null for hubs and zones",
    "pct30Prev": "the same for the 30 days before",
    "nearNodes": f"resource nodes within {NEARBY_MILES:g} miles of the battery, nearest first",
}


# ---------------------------------------------------------------- windows

def iso(d: date) -> str:
    return d.isoformat()


def week_end(through: date) -> date:
    """The last Sunday on or before `through`: the week Monday to that Sunday is complete."""
    return through - timedelta(days=(through.weekday() + 1) % 7)


def windows(week_to: date) -> dict:
    """All the date windows of one digest, as inclusive (first, last) date pairs."""
    week_from = week_to - timedelta(days=6)
    month_start = week_to.replace(day=1)
    ly_month = week_to.month
    ly_year = week_to.year - 1
    ly_last = min(week_to.day, monthrange(ly_year, ly_month)[1])
    return {
        "week": (week_from, week_to),
        "weeks": [(week_from - timedelta(days=7 * k), week_to - timedelta(days=7 * k)) for k in range(4, -1, -1)],
        "before": (week_from - timedelta(days=28), week_from - timedelta(days=1)),
        "d30": (week_to - timedelta(days=29), week_to),
        "d30prev": (week_to - timedelta(days=59), week_to - timedelta(days=30)),
        "mtd": (month_start, week_to),
        "mtdLastYear": (date(ly_year, ly_month, 1), date(ly_year, ly_month, ly_last)),
        # one solve covers the week, the 28 days before it, both 30-day windows and the month to date
        "solve": (week_to - timedelta(days=59), week_to),
    }


def days_in(w: tuple[date, date]) -> list[str]:
    return [iso(w[0] + timedelta(days=i)) for i in range((w[1] - w[0]).days + 1)]


# ---------------------------------------------------------------- per node numbers

def _spread_mean(spreads: dict[str, float | None], w: tuple[date, date]) -> float | None:
    days = days_in(w)
    vals = [spreads[d] for d in days if spreads.get(d) is not None]
    if len(vals) < MIN_SPREAD_SHARE * len(days):
        return None
    return round(float(np.mean(vals)), 2)


def _revenue_sum(days: dict[str, list], w: tuple[date, date]) -> float | None:
    want = days_in(w)
    if any(d not in days for d in want):
        return None
    return round(float(sum(days[d][0] for d in want)), 3)


def node_numbers(now: dict[str, dict], last_year: dict[str, dict], kinds: dict[str, str], win: dict) -> dict[str, dict]:
    """Digest numbers per location from the two day-range solves (`now`, `last_year`: {code: {date: [$/kW, spread]}})."""
    sums30 = {c: _revenue_sum(d, win["d30"]) for c, d in now.items()}
    prev30 = {c: _revenue_sum(d, win["d30prev"]) for c, d in now.items()}
    rows_now = [{"code": c, "rev": v} for c, v in sums30.items() if kinds[c] == "node" and v is not None]
    rows_prev = [{"code": c, "rev": v} for c, v in prev30.items() if kinds[c] == "node" and v is not None]
    pct_now = percentiles(rows_now) if rows_now else {}
    pct_prev = percentiles(rows_prev) if rows_prev else {}
    out = {}
    for code in sorted(now):
        days = now[code]
        spreads = {d: v[1] for d, v in days.items()}
        s7 = _spread_mean(spreads, win["week"])
        s28 = _spread_mean(spreads, win["before"])
        change = None if s7 is None or s28 is None or s28 <= 0 else round(s7 / s28 - 1, 4)
        out[code] = {
            "spread7": s7, "spread28": s28, "spreadChange": change,
            "spreadWeeks": [_spread_mean(spreads, w) for w in win["weeks"]],
            "mtd": _revenue_sum(days, win["mtd"]),
            "mtdLastYear": _revenue_sum(last_year.get(code, {}), win["mtdLastYear"]),
            "pct30": pct_now.get(code), "pct30Prev": pct_prev.get(code),
        }
    return out


# ---------------------------------------------------------------- batteries

def _key(u: dict) -> str:
    """A battery's identity across statuses: name and county (a planned project keeps both when it comes online)."""
    return f"{u['name'].strip().lower()}|{(u.get('county') or '').strip().lower()}"


def snapshot_of(units: list[dict]) -> dict[str, list[str]]:
    """{status: sorted keys}. When two units share a key the more built one wins (operating over planned over queue)."""
    rank = {"operating": 0, "planned": 1, "queue": 2}
    best: dict[str, str] = {}
    for u in sorted(units, key=lambda u: rank.get(u["status"], 9)):
        best.setdefault(_key(u), u["status"])
    out: dict[str, list[str]] = {"operating": [], "planned": [], "queue": []}
    for k, s in sorted(best.items()):
        out.setdefault(s, []).append(k)
    return out


def _haversine_km(lat1, lon1, lat2, lon2) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 12742.0 * math.asin(math.sqrt(a))


def near_nodes(lat, lon, node_pos: dict[str, tuple[float, float]], miles: float = NEARBY_MILES) -> list[str]:
    """Resource nodes within `miles` of a point, nearest first (ties by code)."""
    if lat is None or lon is None:
        return []
    hits = []
    for code, (nlat, nlon) in node_pos.items():
        d = _haversine_km(lat, lon, nlat, nlon)
        if d <= miles * KM_PER_MILE:
            hits.append((d, code))
    return [c for _, c in sorted(hits)]


def _asset_item(u: dict, node_pos: dict) -> dict:
    return {"name": u["name"], "mw": u["mw"], "status": u["status"], "county": u.get("county"), "inr": u.get("inr"),
            "online": u.get("online"), "nearNodes": near_nodes(u.get("lat"), u.get("lon"), node_pos)}


def diff_assets(units: list[dict], previous: dict[str, list[str]] | None, node_pos: dict) -> tuple[list[dict], list[dict]]:
    """(added, changed) against the previous snapshot. Both are empty when there is no snapshot to compare with."""
    if previous is None:
        return [], []
    before = {k: s for s, keys in previous.items() for k in keys}
    now = snapshot_of(units)
    now_status = {k: s for s, keys in now.items() for k in keys}
    rank = {"operating": 0, "planned": 1, "queue": 2}
    by_key: dict[str, dict] = {}
    for u in sorted(units, key=lambda u: (rank.get(u["status"], 9), u["name"])):
        by_key.setdefault(_key(u), u)
    added, changed = [], []
    for k in sorted(now_status):
        u = by_key[k]
        if k not in before:
            added.append(_asset_item(u, node_pos))
        elif before[k] != now_status[k]:
            item = _asset_item(u, node_pos)
            item.pop("status")
            changed.append({"name": item.pop("name"), "mw": item.pop("mw"), "from": before[k], "to": now_status[k], **item})
    added.sort(key=lambda a: (-(a["mw"] or 0), a["name"]))
    changed.sort(key=lambda a: (-(a["mw"] or 0), a["name"]))
    return added, changed


# ---------------------------------------------------------------- fleet

def _fleet_item(a: dict) -> dict:
    return {"id": a["id"], "name": a.get("name") or a["id"], "owner": a.get("owner"), "rank": a.get("rank"),
            "rankPrev": a.get("rankPrev"), "perKw": a.get("perKw"), "mw": a.get("mw")}


def fleet_latest(data: Path) -> dict | None:
    idx_path = data / "fleet" / "index.json"
    if not idx_path.exists():
        return None
    month = json.loads(idx_path.read_text()).get("latest")
    path = data / "fleet" / f"{month}.json"
    if not month or not path.exists():
        return None
    assets = json.loads(path.read_text())["assets"]
    ranked = sorted((a for a in assets if a.get("rank") is not None), key=lambda a: (a["rank"], a["id"]))
    top = [_fleet_item(a) for a in ranked[:5]]
    moved = [a for a in ranked if a.get("rankPrev") is not None and a["rankPrev"] > a["rank"]]
    moved.sort(key=lambda a: (-(a["rankPrev"] - a["rank"]), a["id"]))
    return {"month": month, "top": top, "movers": [_fleet_item(a) for a in moved[:5]]}


# ---------------------------------------------------------------- the brief

def _pct(x: float) -> str:
    return f"{abs(x) * 100:.0f}%"


def month_name(month: str) -> str:
    y, m = month.split("-")
    return date(int(y), int(m), 1).strftime("%B %Y")


def brief_of(nodes: dict, kinds: dict, added: list[dict], fleet: dict | None) -> dict:
    movers = []
    for code, n in nodes.items():
        if kinds.get(code) != "node" or n["spread7"] is None or n["spread28"] is None or n["spread28"] <= 0:
            continue
        movers.append((round(n["spread7"] - n["spread28"], 2), code, n))
    movers.sort(key=lambda m: (-m[0], m[1]))
    picks = [m for m in movers[:TOP_MOVERS] if m[0] > 0] + [m for m in reversed(movers[-TOP_MOVERS:]) if m[0] < 0]
    mv = []
    for delta, code, n in picks:
        up = delta > 0
        mv.append({"code": code, "change": n["spreadChange"], "delta": delta, "spread7": n["spread7"], "spread28": n["spread28"],
                   "direction": "up" if up else "down",
                   "text": f"{code}: 2 h spread ${n['spread7']:,.2f}/MWh, {'up' if up else 'down'} {_pct(n['spreadChange'])} on the 4 weeks before"})
    queue = []
    for a in [a for a in added if a["status"] == "queue"][:QUEUE_ITEMS]:
        where = f", {a['county']} County" if a.get("county") else ""
        inr = f" (INR {a['inr']})" if a.get("inr") else ""
        queue.append({"name": a["name"], "mw": a["mw"], "county": a.get("county"), "inr": a.get("inr"), "online": a.get("online"),
                      "text": f"New in the ERCOT queue: {a['name']}, {a['mw']:g} MW{where}{inr}"})
    fl = []
    if fleet:
        label = month_name(fleet["month"])
        for f in fleet["top"][:TOP_FLEET]:
            fl.append({"kind": "top", "month": fleet["month"], **f,
                       "text": f"{label}: #{f['rank']} {f['name']}, ${f['perKw']:.2f}/kW"})
        shown = {f["id"] for f in fleet["top"][:TOP_FLEET]}
        for f in [m for m in fleet["movers"] if m["id"] not in shown][:FLEET_MOVERS]:
            fl.append({"kind": "mover", "month": fleet["month"], **f,
                       "text": f"{label}: {f['name']} moved up from #{f['rankPrev']} to #{f['rank']}"})
    return {"movers": mv, "queue": queue, "fleet": fl}


# ---------------------------------------------------------------- feed

ATOM = "http://www.w3.org/2005/Atom"


def feed_text(entries: list[dict], link: str = SITE_LINK) -> str:
    """Atom feed for the digests (newest first). Each entry is a digest document."""
    ET.register_namespace("", ATOM)
    feed = ET.Element(f"{{{ATOM}}}feed")
    ET.SubElement(feed, f"{{{ATOM}}}title").text = "Chargeline: ERCOT storage, week by week"
    ET.SubElement(feed, f"{{{ATOM}}}id").text = "tag:chargeline,2026:digest"
    ET.SubElement(feed, f"{{{ATOM}}}link", {"rel": "self", "href": SITE_ROOT + "data/digest/feed.xml"})
    ET.SubElement(feed, f"{{{ATOM}}}link", {"rel": "alternate", "href": link})
    updated = f"{entries[0]['date']}T12:00:00Z" if entries else "2026-01-01T00:00:00Z"
    ET.SubElement(feed, f"{{{ATOM}}}updated").text = updated
    for e in entries:
        d = e["doc"]
        w = d["week"]
        ent = ET.SubElement(feed, f"{{{ATOM}}}entry")
        ET.SubElement(ent, f"{{{ATOM}}}title").text = f"ERCOT storage, week of {w['from']}"
        ET.SubElement(ent, f"{{{ATOM}}}id").text = f"tag:chargeline,2026:digest:{e['date']}"
        ET.SubElement(ent, f"{{{ATOM}}}updated").text = f"{e['date']}T12:00:00Z"
        ET.SubElement(ent, f"{{{ATOM}}}link", {"rel": "alternate", "href": link})
        lines = [x["text"] for k in ("movers", "queue", "fleet") for x in d["brief"][k]]
        ET.SubElement(ent, f"{{{ATOM}}}summary").text = f"Week {w['from']} to {w['to']}. " + (" | ".join(lines) if lines else "No changes to report.")
    ET.indent(feed)
    return '<?xml version="1.0" encoding="utf-8"?>\n' + ET.tostring(feed, encoding="unicode") + "\n"


# ---------------------------------------------------------------- build and write

def dump(path: Path, doc) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, separators=(",", ":")))


def _node_positions(data: Path) -> dict[str, tuple[float, float]]:
    runs = sorted((data / "runs").glob("nodes_*_2h.json"))
    if not runs:
        return {}
    doc = json.loads(runs[-1].read_text())
    return {n["code"]: (n["lat"], n["lon"]) for n in doc["nodes"] if n.get("lat") is not None and n.get("lon") is not None}


def _previous_snapshot(data: Path, built: str) -> tuple[str | None, dict | None]:
    older = sorted(p for p in (data / "digest" / "assets").glob("*.json") if p.stem < built) if (data / "digest" / "assets").is_dir() else []
    if not older:
        return None, None
    return older[-1].stem, json.loads(older[-1].read_text())["units"]


def build(data: Path, week_to: date | None = None, generated: str | None = None, workers: int = 4, cache_dir: Path | None = None) -> dict:
    prices = data / "prices" / "nodes"
    index = json.loads((prices / "index.json").read_text())
    last_year = max(int(y) for y in index["years"])
    through = date.fromisoformat(index["years"][str(last_year)]["through"])
    week_to = week_to or week_end(through)
    if week_to.weekday() != 6 or week_to > through:
        raise SystemExit(f"week end {week_to} must be a Sunday on or before the prices' end {through}")
    win = windows(week_to)
    built = iso(week_to + timedelta(days=1))
    log.info("week %s to %s (built %s), prices through %s", iso(week_to - timedelta(days=6)), week_to, built, through)

    s_from, s_to = (iso(d) for d in win["solve"])
    now = solve_range(prices, s_from, s_to, HOURS, RTE, DEG_COST, workers, cache_dir)
    m_from, m_to = (iso(d) for d in win["mtdLastYear"])
    old = solve_range(prices, m_from, m_to, HOURS, RTE, DEG_COST, workers, cache_dir) if str(week_to.year - 1) in index["years"] else {"locations": {}}
    kinds = now["kinds"]
    nodes = node_numbers(now["locations"], old["locations"], kinds, win)

    units = json.loads((data / "assets" / "batteries.json").read_text())["units"] if (data / "assets" / "batteries.json").exists() else []
    node_pos = {c: p for c, p in _node_positions(data).items() if kinds.get(c) == "node"}
    prev_date, prev_units = _previous_snapshot(data, built)
    added, changed = diff_assets(units, prev_units, node_pos)
    fleet = fleet_latest(data)
    meta = json.loads((data / "meta.json").read_text()) if (data / "meta.json").exists() else {}
    generated = generated or meta.get("generated") or built

    doc = {
        "week": {"from": iso(win["week"][0]), "to": iso(win["week"][1])},
        "through": iso(through),
        "fields": FIELDS,
        "nodes": nodes,
        "assetsSince": prev_date,
        "assetsAdded": added,
        "assetsChanged": changed,
        "fleetLatest": fleet,
        "brief": brief_of(nodes, kinds, added, fleet),
        "generated": generated,
        "source": SOURCE,
        "asOf": iso(week_to),
    }
    return {"built": built, "doc": doc, "snapshot": {"generated": generated, "asOf": iso(week_to), "units": snapshot_of(units)}}


def write_all(data: Path, result: dict) -> None:
    out = data / "digest"
    built, doc = result["built"], result["doc"]
    dump(out / f"{built}.json", doc)
    dump(out / "assets" / f"{built}.json", result["snapshot"])
    docs = sorted(((p.stem, json.loads(p.read_text())) for p in out.glob("20??-??-??.json")), reverse=True)
    dump(out / "latest.json", docs[0][1])
    weeks = [{"date": d, "from": x["week"]["from"], "to": x["week"]["to"], "file": f"{d}.json"} for d, x in docs]
    dump(out / "index.json", {"generated": doc["generated"], "source": "digest/", "asOf": doc["asOf"], "weeks": weeks})
    (out / "feed.xml").write_text(feed_text([{"date": d, "doc": x} for d, x in docs[:FEED_ENTRIES]]))
    p = data / "meta.json"
    meta = json.loads(p.read_text()) if p.exists() else {"generated": doc["generated"], "through": {}}
    prev = meta.setdefault("through", {}).get("digest")
    meta["through"]["digest"] = max(prev, doc["asOf"]) if prev else doc["asOf"]
    if doc["generated"] and (not meta.get("generated") or doc["generated"] > meta["generated"]):
        meta["generated"] = doc["generated"]
    p.write_text(json.dumps(meta, indent=2) + "\n")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--data", default=".data-live", help="the data-live worktree (default .data-live)")
    ap.add_argument("--week-end", help="Sunday that ends the week (default: the newest complete week of the price index)")
    ap.add_argument("--generated", help="value for `generated` (default: meta.json's)")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--cache-dir", help="keep solved locations here so a stopped run continues; delete it when prices change")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    data = Path(args.data)
    result = build(data, date.fromisoformat(args.week_end) if args.week_end else None, args.generated, args.workers,
                   Path(args.cache_dir) if args.cache_dir else None)
    write_all(data, result)
    d = result["doc"]
    full = sum(1 for n in d["nodes"].values() if n["mtd"] is not None and n["pct30"] is not None)
    log.info("Wrote digest/%s.json: %d locations (%d with month to date and 30-day rank), %d batteries added, %d changed, %d movers",
             result["built"], len(d["nodes"]), full, len(d["assetsAdded"]), len(d["assetsChanged"]), len(d["brief"]["movers"]))


if __name__ == "__main__":
    main()
