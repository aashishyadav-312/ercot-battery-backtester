"""Map every ERCOT battery resource in the 60-day disclosure to its settlement point and, where possible, to an EIA-860M unit.

Inputs
  data/raw/disclosure_dam_*.parquet   (data/fetch_disclosure.py) resource, QSE, settlement point, HSL for every battery
  results/v4/geo/node_index.json      county and coordinates for about 425 resource nodes
  assets/batteries.json               EIA-860M operating batteries (build_assets.py output; on `data-live`, or --assets)
  scripts/fleet_overrides.json        hand fixes, each with a source note (see below)

Output  results/v8/fleet/resource_map.json
  { source, asOf, counts, resources: [ { resource, qse, node, mw, plant, unit, owner, county, lat, lon, mwh, online,
                                         matched, maxDischargeMw, socMaxMwh, socToEiaMwh } ] }
  `node`      day-ahead settlement point from the DAM ESR file (the most common one; two resources moved node once).
  `plant`     resources that share a node are one plant; MW and EIA matching are done per plant.
  `mw`        the resource's largest HSL in the disclosure (what it can discharge).
  `unit`      EIA-860M unit name, or null. `matched` is "auto", "override" or null.
  `maxDischargeMw`, `socMaxMwh`  largest telemetered discharge and state of charge in the SCED cache (null when not cached or
              the column is absent). Step 2 uses them for resources without an EIA unit.
  `socToEiaMwh`  for matched plants: sum of the resources' peak state of charge over the EIA unit's MWh. Near 1 (0.9 to 1.4
              for most) supports the match; far from 1 means the match or the EIA MWh is doubtful.

How a plant is matched to an EIA unit (every rule is local and testable, see tests/test_build_resource_map.py)
  1. Name: the plant's resource prefix (4 letters or more for the in-order rule) ("ANOL" in ANOL_ESS_ESR1) must be the start of one word of the unit name, or its letters
     must appear in order in that word starting from its first letter ("EBNY" in "Ebony"). Prefixes under 3 letters never match.
  2. Capacity: the plant's MW and the unit's MW must be within a factor of two.
  3. One unit goes to one plant: the best score wins; ties and near-ties are left unmatched rather than guessed.
  Score = (prefix match, county agrees, MW ratio). The county of a plant comes from node_index.json when it has the node.

scripts/fleet_overrides.json
  { "match": { "<resource>": { "unit": "<EIA unit name>", "source": "<why>" } },
    "node":  { "<resource>": { "node": "<settlement point>", "source": "<why>" } },
    "drop":  { "<resource>": "<why it is not a grid battery>" } }

The output has no clock: the same inputs give the same bytes.

CLI:
    python -m scripts.build_resource_map [--assets PATH]
"""

from __future__ import annotations

import argparse
import glob
import json
import re
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
NODE_INDEX = ROOT / "results" / "v4" / "geo" / "node_index.json"
OVERRIDES = ROOT / "scripts" / "fleet_overrides.json"
OUT = ROOT / "results" / "v8" / "fleet" / "resource_map.json"
DEFAULT_ASSETS = ROOT / ".data-live" / "assets" / "batteries.json"
MIN_STEM = 3
MW_FACTOR = 2.0
# Suffix words of a resource name that are not part of the plant's name.
SUFFIX = re.compile(r"(_(ESR|ESS|BESS|BES|BE|ES|BAT|BATT|STOR|STORAGE)\d*)+$")


def stem(resource: str) -> str:
    """Plant prefix of a resource name, letters and digits only, lower case: ANOL_ESS_ESR1 -> anol."""
    name = resource.upper()
    name = re.sub(r"_?ESR\d*$", "", name)
    name = SUFFIX.sub("", name)
    return re.sub(r"[^a-z0-9]", "", name.lower())


def node_stem(node: str) -> str:
    """Plant prefix of a settlement point name: RN_QTUM_SLR -> qtum, ANOL_ESS_RN -> anol, ANCHOR_ALL -> anchor."""
    name = re.sub(r"^RN_", "", node.upper())
    name = re.sub(r"_(RN\d*|ALL|ALL_RN|BES\d*|EN|1)$", "", name)
    return stem(name + "_ESR1")


def unit_words(name: str) -> list[str]:
    return re.findall(r"[a-z]+|[0-9]+", name.lower().replace("&", " and "))


def name_score(stem_: str, name: str) -> int:
    """2 when the stem starts a word of the unit name, 1 when it fits as in-order letters of one, else 0."""
    if len(stem_) < MIN_STEM:
        return 0
    best = 0
    words = unit_words(name)
    joined = "".join(words)
    if joined.startswith(stem_):
        return 2
    for w in words:
        if w.startswith(stem_):
            return 2
        if len(stem_) > MIN_STEM and w[0] == stem_[0] and _subsequence(stem_, w):
            best = 1
    return best


def _subsequence(small: str, big: str) -> bool:
    """True when `small` is the start of `big` with only vowels dropped (EBNY, EVLN, BLVN in ebony, evelyn, blevins)."""
    i = 0
    for ch in big:
        if i == len(small):
            return True
        if ch == small[i]:
            i += 1
        elif ch not in "aeiouy":
            return False
    return i == len(small)


def _ratio(a: float, b: float) -> float:
    return min(a, b) / max(a, b) if a > 0 and b > 0 else 0.0


def county_key(c: str | None) -> str:
    return re.sub(r"\s+county$", "", (c or "").strip().lower())


def load_dam(pattern: str | None = None) -> pd.DataFrame:
    files = sorted(glob.glob(pattern or str(RAW / "disclosure_dam_*.parquet")))
    if not files:
        raise SystemExit("No DAM disclosure cache; run python -m data.fetch_disclosure first")
    return pd.concat([pd.read_parquet(f, columns=["resource", "qse", "hour_utc", "settlement_point", "hsl_mw"]) for f in files])


def sced_stats(pattern: str | None = None) -> dict[str, dict]:
    """Per resource from the cached SCED months: largest discharge (MW) and largest state of charge seen (MWh, or None).

    The state of charge column only exists in newer ERCOT files, so its maximum is a lower bound of the usable energy
    (it is the telemetered level, and a battery rarely sits at 100%). Used when an EIA unit is not matched."""
    best: dict[str, dict] = {}
    for f in sorted(glob.glob(pattern or str(RAW / "disclosure_sced_*.parquet"))):
        df = pd.read_parquet(f, columns=["resource", "net_mw", "soc_mwh"])
        g = df.groupby("resource", observed=True).agg(mw=("net_mw", "max"), soc=("soc_mwh", "max"))
        for res, row in g.iterrows():
            b = best.setdefault(str(res), {"maxDischargeMw": 0.0, "socMaxMwh": None})
            b["maxDischargeMw"] = max(b["maxDischargeMw"], float(row["mw"]))
            if pd.notna(row["soc"]):
                b["socMaxMwh"] = max(b["socMaxMwh"] or 0.0, float(row["soc"]))
    return {k: {"maxDischargeMw": round(v["maxDischargeMw"], 3),
                "socMaxMwh": None if v["socMaxMwh"] is None else round(v["socMaxMwh"], 3)} for k, v in best.items()}


def resource_table(dam: pd.DataFrame, overrides: dict) -> pd.DataFrame:
    """One row per resource: QSE, node (most common settlement point), largest HSL."""
    dam = dam.assign(resource=dam["resource"].astype(str), settlement_point=dam["settlement_point"].astype(str))
    rows = []
    for res, g in dam.groupby("resource"):
        node = g["settlement_point"].value_counts().sort_index().idxmax() if len(g) else None
        node = (overrides.get("node", {}).get(res) or {}).get("node", node)
        rows.append({"resource": res, "qse": str(g["qse"].iloc[0]), "node": node, "mw": float(g["hsl_mw"].max())})
    return pd.DataFrame(rows).sort_values("resource").reset_index(drop=True)


def match_plants(plants: list[dict], units: list[dict]) -> dict[str, dict]:
    """plant node -> EIA unit. Greedy by score; a unit is used once; ties are left unmatched."""
    cands = []
    for p in plants:
        scored = []
        for u in units:
            ns = max(max(name_score(s, u["name"]), min(name_score(s, u["owner"] or ""), 1)) for s in p["stems"])
            r = _ratio(p["mw"], u["mw"])
            if ns and r >= 1 / MW_FACTOR:
                county = 1 if p["county"] and county_key(u["county"]) == p["county"] else 0
                scored.append(((ns, county, round(r, 3)), u))
        scored.sort(key=lambda x: (x[0], x[1]["name"]), reverse=True)
        if scored:
            top = scored[0][0]
            ties = [s for s in scored[1:] if s[0][:2] == top[:2] and abs(s[0][2] - top[2]) < 0.1]
            if not ties:
                cands.append((top, p["node"], scored[0][1]))
    cands.sort(key=lambda c: (c[0], c[1]), reverse=True)
    used, out = set(), {}
    for score, node, u in cands:
        if u["name"] in used or node in out:
            continue
        used.add(u["name"])
        out[node] = u
    return out


def build(dam: pd.DataFrame, assets: dict, node_index: dict, overrides: dict, sced: dict | None = None) -> dict:
    table = resource_table(dam, overrides)
    table = table[~table["resource"].isin(overrides.get("drop", {}))]
    units = [u for u in assets["units"] if u["status"] == "operating"]
    by_name = {u["name"]: u for u in units}
    plants = []
    for node, g in table.groupby("node"):
        ni = node_index.get(node) or {}
        plants.append(
            {"node": node, "mw": float(g["mw"].sum()), "stems": sorted({stem(r) for r in g["resource"]} | {node_stem(node)}),
             "county": county_key(ni.get("county"))}
        )
    auto = match_plants(plants, units)
    rows = []
    for _, r in table.iterrows():
        ni = node_index.get(r["node"]) or {}
        ov = overrides.get("match", {}).get(r["resource"])
        unit, how = (by_name.get(ov["unit"]), "override") if ov else (auto.get(r["node"]), "auto" if r["node"] in auto else None)
        if ov and unit is None:
            raise SystemExit(f"Override for {r['resource']} names an unknown EIA unit: {ov['unit']}")
        rows.append(
            {
                "resource": r["resource"],
                "qse": r["qse"],
                "node": r["node"],
                "mw": round(r["mw"], 3),
                "plant": r["node"],
                "unit": unit["name"] if unit else None,
                "owner": unit["owner"] if unit else None,
                "county": (unit["county"] if unit else None) or ni.get("county"),
                "lat": unit["lat"] if unit else ni.get("lat"),
                "lon": unit["lon"] if unit else ni.get("lon"),
                "mwh": unit["mwh"] if unit else None,
                "online": unit["online"] if unit else None,
                "matched": how if unit else None,
                "maxDischargeMw": (sced or {}).get(r["resource"], {}).get("maxDischargeMw"),
                "socMaxMwh": (sced or {}).get(r["resource"], {}).get("socMaxMwh"),
            }
        )
    ratio = {}
    for x in rows:  # plant-level check of a match: telemetered peak energy over the EIA unit's MWh
        if x["unit"] and x["mwh"] and x["socMaxMwh"] is not None:
            ratio[(x["node"], x["unit"])] = ratio.get((x["node"], x["unit"]), 0.0) + x["socMaxMwh"]
    for x in rows:
        k = (x["node"], x["unit"])
        x["socToEiaMwh"] = round(ratio[k] / x["mwh"], 2) if k in ratio else None
    matched = [x for x in rows if x["matched"]]
    return {
        "source": "ERCOT 60-Day DAM Disclosure (NP3-966-ER, ESR data) for node and MW; EIA-860M units from assets/batteries.json",
        "asOf": str(dam["hour_utc"].max().date()),
        "counts": {
            "resources": len(rows),
            "matched": len(matched),
            "override": sum(1 for x in rows if x["matched"] == "override"),
            "mw": round(sum(x["mw"] for x in rows), 1),
            "mwMatched": round(sum(x["mw"] for x in matched), 1),
        },
        "resources": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--assets", default=str(DEFAULT_ASSETS))
    args = parser.parse_args()
    overrides = json.loads(OVERRIDES.read_text()) if OVERRIDES.exists() else {}
    out = build(load_dam(), json.loads(Path(args.assets).read_text()), json.loads(NODE_INDEX.read_text()), overrides, sced_stats())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1, sort_keys=True) + "\n")
    c = out["counts"]
    print(f"{c['matched']} of {c['resources']} resources matched ({c['mwMatched']} of {c['mw']} MW); wrote {OUT}")


if __name__ == "__main__":
    main()
