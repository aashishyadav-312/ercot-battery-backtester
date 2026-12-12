"""Build `assets/batteries.json` for the shared data branch (`data-live`): batteries operating, planned and in the ERCOT queue.

Inputs (all in the repo, so the build is repeatable offline):
  results/v5/batteries/tx_batteries.json   EIA-860M units with coordinates (data/fetch_eia860m.py): operating and planned
  results/v7/assets/queue.json             ERCOT GIS battery projects, no coordinates (data/fetch_queue.py)
  results/v4/geo/county_index.json         county centres, used to place queue projects
  scripts/assets_overrides.json            hand fixes for name matching (see below)

Output: `<out-dir>/assets/batteries.json` and `through.queue` in `<out-dir>/meta.json` (the `.data-live` worktree).

  { generated, source, asOf, sources: [{id, name, url, asOf, note?}], counts, units: [
      { name, owner, county, lat, lon, mw, mwh, status: "operating" | "planned" | "queue", online, source, approx?: "county",
        inr?, stage?, ia? } ] }

Rules
- EIA units keep their coordinates. `online` is the online month (operating) or the planned month (planned).
- A queue project becomes a unit with status "queue" at its county centre, `approx: "county"`, `online` = projected COD,
  `source` "ercot-gis", plus `inr`, `stage` (ERCOT study phase) and `ia` (interconnection agreement signed).
- A queue project that is already in EIA-860M is not counted twice. Same county plus a matching name: if the EIA unit is
  operating, the queue row is dropped; if the EIA unit is planned, the planned unit stays (it has real coordinates) and
  gets the queue project's `inr`, `stage` and `ia`. Matching: lower-case word sets with generic words removed;
  equal sets match; otherwise phase marks ("2", "II") must agree and at least 60% of the words be shared with capacities
  within a factor of two; a word-subset match also needs a factor of two and only counts against planned units (so
  "Ferdinand Grid BESS II" is not dropped for the operating "Ferdinand Energy Center"). A match against an operating
  unit only counts when the queue project's COD is at most 12 months after the unit came online; a later COD is an
  expansion and stays in the queue.
- `scripts/assets_overrides.json`: `match` { INR: EIA plant name } forces a match, `keep` [INR] never matches, `drop` [INR]
  removes a project (for example one known to be cancelled).
- The file is deterministic: no clock is read. `generated` is the newest source date.

CLI:
    python -m scripts.build_assets --out-dir .data-live
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EIA_PATH = ROOT / "results" / "v5" / "batteries" / "tx_batteries.json"
QUEUE_PATH = ROOT / "results" / "v7" / "assets" / "queue.json"
COUNTY_PATH = ROOT / "results" / "v4" / "geo" / "county_index.json"
OVERRIDES_PATH = ROOT / "scripts" / "assets_overrides.json"
GIS_PAGE = "https://www.ercot.com/mp/data-products/data-product-details?id=PG7-200-ER"
GENERIC = {"llc", "lp", "inc", "project", "projects", "energy", "storage", "bess", "battery", "solar", "power", "center", "facility",
           "slf", "hybrid", "the", "and", "of", "ess", "system", "systems", "co", "plant", "pv", "full", "repower"}
STATUS_ORDER = {"operating": 0, "planned": 1, "queue": 2}


NUMERAL = re.compile(r"^(\d+|i{1,3}|iv|v|vi{0,3}|ix|x)$")


def name_words(name: str) -> frozenset[str]:
    """Distinguishing words of a project name. Falls back to all words when nothing distinctive is left.
    Letters and digits split ("BESS2" is "bess", "2")."""
    words = re.findall(r"[a-z]+|[0-9]+", name.lower().replace("&", " and "))
    kept = [w for w in words if w not in GENERIC]
    return frozenset(kept or words)


def numerals(words: frozenset[str]) -> frozenset[str]:
    """The phase marks in a name ("1", "II"). Names with different marks are different phases, never the same project."""
    return frozenset(w for w in words if NUMERAL.match(w))


def months_between(a: str, b: str) -> int:
    """Whole months from 'YYYY-MM' a to b (b minus a)."""
    return (int(b[:4]) - int(a[:4])) * 12 + int(b[5:7]) - int(a[5:7])


def county_key(county: str) -> str:
    return re.sub(r"\s+county$", "", county.strip().lower())


def _ratio(a: float, b: float) -> float:
    return min(a, b) / max(a, b) if a > 0 and b > 0 else 0.0


def match_score(q_words: frozenset[str], q_mw: float, unit: dict) -> tuple[float, float] | None:
    """(word overlap, capacity ratio) when the queue project matches this EIA unit under the rules above, else None."""
    u_words = name_words(unit["name"])
    if not q_words or not u_words:
        return None
    inter = len(q_words & u_words)
    if inter == 0:
        return None
    jac = inter / len(q_words | u_words)
    ratio = _ratio(q_mw, unit["mw"])
    if q_words == u_words:
        return (jac, ratio)
    if numerals(q_words) != numerals(u_words):
        return None
    if jac >= 0.6 and ratio >= 0.5:
        return (jac, ratio)
    if (q_words <= u_words or u_words <= q_words) and ratio >= 0.5 and unit["status"] == "planned":
        return (jac, ratio)
    return None


def build_units(eia: dict, queue: dict | None, counties: dict[str, tuple[float, float]], overrides: dict) -> tuple[list[dict], dict]:
    counts = {"eia_operating": 0, "eia_planned": 0, "queue_in": 0, "queue_dup_operating": 0, "queue_matched_planned": 0,
              "queue_dropped_override": 0, "queue_no_county": 0, "queue_kept": 0}
    units: list[dict] = []
    for u in eia["units"]:
        out = {"name": u["name"], "owner": u["owner"], "county": u["county"], "lat": u["lat"], "lon": u["lon"], "mw": u["mw"],
               "mwh": u["mwh"], "status": u["status"], "online": u["online"], "source": "eia860m"}
        units.append(out)
        counts["eia_operating" if u["status"] == "operating" else "eia_planned"] += 1
    if not queue:
        return units, counts
    by_county: dict[str, list[dict]] = {}
    for u in units:
        by_county.setdefault(county_key(u["county"]), []).append(u)
    by_name = {u["name"]: u for u in units}
    forced, keep, drop = overrides.get("match", {}), set(overrides.get("keep", [])), set(overrides.get("drop", []))
    for p in sorted(queue["projects"], key=lambda r: r["inr"]):
        counts["queue_in"] += 1
        if p["inr"] in drop:
            counts["queue_dropped_override"] += 1
            continue
        target: dict | None = by_name.get(forced[p["inr"]]) if p["inr"] in forced else None
        if target is None and p["inr"] not in keep:
            best: tuple[float, float] | None = None
            qw = name_words(p["name"])
            for u in by_county.get(county_key(p["county"]), []):
                s = match_score(qw, p["mw"], u)
                if s and (best is None or s > best):
                    best, target = s, u
        if target is not None:
            if target["status"] == "operating" and p["inr"] not in forced and p["cod"] and target["online"] and months_between(target["online"], p["cod"]) > 12:
                target = None  # a later COD than the unit's online month: an expansion, not the same project
        if target is not None:
            if target["status"] == "operating":
                counts["queue_dup_operating"] += 1
            else:
                counts["queue_matched_planned"] += 1
                if "inr" not in target:  # one project can span several INRs: the first (lowest) one is kept
                    target["inr"], target["stage"], target["ia"] = p["inr"], p["stage"], p["ia"]
            continue
        centre = counties.get(county_key(p["county"]))
        if centre is None:
            counts["queue_no_county"] += 1
            continue
        counts["queue_kept"] += 1
        units.append({"name": p["name"], "owner": p["owner"], "county": p["county"], "lat": centre[0], "lon": centre[1], "mw": round(p["mw"], 1),
                      "mwh": None, "status": "queue", "online": p["cod"], "source": "ercot-gis", "approx": "county",
                      "inr": p["inr"], "stage": p["stage"], "ia": p["ia"]})
    units.sort(key=lambda u: (STATUS_ORDER[u["status"]], u["name"], u["county"], u.get("inr", "")))
    return units, counts


def load_counties(path: Path = COUNTY_PATH) -> dict[str, tuple[float, float]]:
    return {county_key(c["name"]): (c["lat"], c["lon"]) for c in json.loads(path.read_text())}


def build(eia: dict, queue: dict | None, queue_error: dict | None, counties: dict[str, tuple[float, float]], overrides: dict) -> dict:
    units, counts = build_units(eia, queue, counties, overrides)
    sources = [{"id": "eia860m", "name": f"EIA-860M monthly generator inventory, {eia['release']} release", "url": eia["sourceUrl"], "asOf": eia["asOf"]}]
    if queue:
        g = {"id": "ercot-gis", "name": f"ERCOT Generator Interconnection Status report, {queue['report']}", "url": GIS_PAGE, "asOf": queue["asOf"]}
        if queue_error:
            g["note"] = "Not refreshed this month: " + queue_error["reason"]
        sources.append(g)
    elif queue_error:
        sources.append({"id": "ercot-gis", "name": "ERCOT Generator Interconnection Status report", "url": GIS_PAGE, "asOf": None,
                        "note": "Not available: " + queue_error["reason"]})
    asof = max(s["asOf"] for s in sources if s["asOf"])
    by = {k: [u for u in units if u["status"] == k] for k in STATUS_ORDER}
    return {
        "generated": f"{asof}T00:00:00Z",
        "source": "EIA-860M (operating and planned) and ERCOT GIS report (queue)",
        "asOf": asof,
        "sources": sources,
        "counts": {k: {"units": len(v), "mw": round(sum(u["mw"] for u in v), 1)} for k, v in by.items()} | {"matching": counts},
        "units": units,
    }


def _read(path: Path):
    return json.loads(path.read_text()) if path.exists() else None


def update_meta(meta_path: Path, queue_asof: str | None) -> None:
    """Set through.queue in meta.json. Nothing else changes: `generated` belongs to the price refresh (Step 1)."""
    if not meta_path.exists() or not queue_asof:
        return
    meta = json.loads(meta_path.read_text())
    meta.setdefault("through", {})["queue"] = queue_asof
    meta_path.write_text(json.dumps(meta, indent=2) + "\n")


def main(argv: list[str] | None = None) -> dict:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--out-dir", default=str(ROOT / ".data-live"), help="the data-live worktree")
    ap.add_argument("--eia", default=str(EIA_PATH))
    ap.add_argument("--queue", default=str(QUEUE_PATH))
    ap.add_argument("--counties", default=str(COUNTY_PATH))
    ap.add_argument("--overrides", default=str(OVERRIDES_PATH))
    a = ap.parse_args(argv)
    queue_path = Path(a.queue)
    out = build(json.loads(Path(a.eia).read_text()), _read(queue_path), _read(queue_path.with_name("queue.error.json")),
                load_counties(Path(a.counties)), _read(Path(a.overrides)) or {})
    d = Path(a.out_dir)
    p = d / "assets" / "batteries.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    update_meta(d / "meta.json", next((s["asOf"] for s in out["sources"] if s["id"] == "ercot-gis"), None))
    c = out["counts"]
    print(f"wrote {p}: " + ", ".join(f"{k} {c[k]['units']} ({c[k]['mw']:,.0f} MW)" for k in STATUS_ORDER))
    print(f"matching: {c['matching']}")
    return out


if __name__ == "__main__":
    main()
