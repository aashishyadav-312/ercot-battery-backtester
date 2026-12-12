"""Map every ERCOT battery resource in the 60-day disclosure to its settlement point and, where possible, to an EIA-860M unit.

Inputs
  data/raw/disclosure_dam_*.parquet   (data/fetch_disclosure.py) resource, QSE, settlement point, HSL for every battery
  results/v4/geo/node_index.json      county and coordinates for about 425 resource nodes
  assets/batteries.json               EIA-860M operating batteries (build_assets.py output; on `data-live`, or --assets)
  How the rest are identified from ERCOT's own records (results/v8/fleet/ercot_units.json, data/fetch_ercot_units.py)
  4. Substation: ERCOT's Resource_Node_to_Unit file gives the plant's substation (JAR_RN -> JAR). The CDR report's unit
     codes start with the substation (JAR_BES1), so the CDR rows at that substation give the battery's project name ("Jarvis
     BESS") and county, and the co-located report does the same for newer co-located batteries. This is ERCOT's own link,
     not a guess: `confidence` "high". When the substation has only solar or wind rows, only the county is taken.
  5. Queue (GIS) project: the CDR row's INR, or a battery project in the same county whose name shares a distinctive word
     with the CDR name (one project, or several with one interconnecting entity) gives the owner of record and the INR.
     A plant with no CDR row (newer than the last CDR) is linked to a commissioned project only when its resource prefix
     abbreviates the project's name (TSECA -> Tierra Seca), the MW agree within 1.5x, the county agrees when known and no
     other project fits: `confidence` "medium".
  6. EIA unit: an unused EIA-860M operating unit in the same county, MW within 2x, whose name shares a distinctive word with
     the ERCOT or queue name, or whose owner shares one with the queue entity. One candidate, or one clearly closest in MW;
     otherwise none. `matched` "ercot".
  Distinctive words leave out words like storage, energy, BESS, solar, LLC, U1 (GENERIC below).

scripts/fleet_overrides.json        hand fixes, each with a source note (see below)

Output  results/v8/fleet/resource_map.json
  { source, asOf, counts, resources: [ { resource, qse, node, mw, plant, unit, owner, county, lat, lon, mwh, online,
                                         matched, maxDischargeMw, socMaxMwh, socToEiaMwh } ] }
  `node`      day-ahead settlement point from the DAM ESR file (the most common one; two resources moved node once).
  `plant`     resources that share a node are one plant; MW and EIA matching are done per plant.
  `mw`        the resource's largest HSL in the disclosure (what it can discharge).
  `unit`      EIA-860M unit name, or null. `matched` is "auto", "override", "ercot" (rule 6) or null.
  `name`      display name: the EIA unit, else ERCOT's project name, else null. `ercotName`, `inr`: from rules 4 and 5.
  `owner`     EIA owner, else the queue's interconnecting entity (rule 5), else null.
  `confidence` "high" (EIA rules 1 to 3, hand overrides, ERCOT substation link), "medium" (queue name abbreviation only) or null.
  `basis`     the sources behind the row, for example ["ercot-cdr", "ercot-gis", "eia"].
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
from collections import Counter
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
NODE_INDEX = ROOT / "results" / "v4" / "geo" / "node_index.json"
OVERRIDES = ROOT / "scripts" / "fleet_overrides.json"
OUT = ROOT / "results" / "v8" / "fleet" / "resource_map.json"
DEFAULT_ASSETS = ROOT / ".data-live" / "assets" / "batteries.json"
ERCOT_UNITS = ROOT / "results" / "v8" / "fleet" / "ercot_units.json"
MIN_STEM = 3
MW_FACTOR = 2.0
COMMON_WORD = 5  # a name word in more EIA units than this (Regis, SMT, Creek) does not link two names on its own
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


def _title_county(c: str | None) -> str | None:
    return " ".join(w.capitalize() for w in c.split()) if c else None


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


# ---------------------------------------------------------------- ERCOT records (rules 4 to 6)

GENERIC = set(
    "storage energy bess battery batteries ess esr es bes project projects llc lp inc center centre solar wind hybrid grid power "
    "station system systems slf the of and facility plant electric phase tx texas county clean park unit alt poi repower "
    "repowering holdings assets co company farm windpower generating generation resource resources ltd corp services "
    "renewables renewable usa america americas na north south east west new ercot cec ec ii iii iv".split()
)


def tokens(*names: str | None) -> set[str]:
    """Distinctive words of names: lower case, 3 letters or more, not GENERIC, a final plural s dropped."""
    out = set()
    for n in names:
        for w in re.findall(r"[a-z]+", (n or "").lower().replace("&", " and ")):
            w = w[:-1] if len(w) > 4 and w.endswith("s") and not w.endswith("ss") else w
            if len(w) >= 3 and w not in GENERIC:
                out.add(w)
    return out


def ercot_name(name: str | None) -> str | None:
    """CDR unit name to a project name: 'JARVIS BESS U1' -> 'Jarvis BESS', 'RIVER BEND (BRAZOS BEND BESS)' -> 'River Bend
    (Brazos Bend BESS)'. Unit suffixes (U1, SLF, UNIT 2) go; short all-capital words (BESS, ESS, LLC) stay capitals."""
    if not name:
        return None
    n = re.sub(r"\b(U|UNIT)\s*\d+\b|\bSLF\b", " ", name.upper())
    n = re.sub(r"\s+", " ", n).replace("( ", "(").replace(" )", ")").strip(" -")
    keep = {"BESS", "ESS", "LLC", "TX", "LP", "II", "III", "IV", "CEC", "BRP", "SMT", "MRG", "DGR", "ESR"}

    def case(w: str) -> str:
        core = w.strip("()")
        return w if core in keep or any(c.isdigit() for c in core) else w.replace(core, core.capitalize())

    return " ".join(case(w) for w in n.split()) or None


def abbreviates(stem_: str, name: str) -> bool:
    """True when `stem_` (4+ letters) is the distinctive words of `name` with letters dropped, in order, starting at the
    first letter of the first word and taking at least one letter of each word it reaches: tseca / Tierra Seca, tdwlpr /
    Tidwell Prairie. Digits in the stem must appear as they are."""
    words = [w for w in re.findall(r"[a-z0-9]+", name.lower()) if w not in GENERIC]
    if len(stem_) < 4 or not words or stem_[0] != words[0][0]:
        return False
    joined = "".join(words)
    starts = set()
    pos = 0
    for w in words:
        starts.add(pos)
        pos += len(w)
    i = 0
    for j, ch in enumerate(joined):
        if i < len(stem_) and ch == stem_[i]:
            i += 1
        elif j in starts and i < len(stem_) and j > 0:
            return False  # a word's first letter is skipped: not an abbreviation of it
    return i == len(stem_)


def code_substation(code: str, substations: set[str]) -> str | None:
    """The substation of a CDR unit code: the longest known substation that the code starts with, followed by '_'."""
    best = None
    for k in range(len(code) - 1, 0, -1):
        if code[k] == "_" and code[:k] in substations:
            best = code[:k]
            break
    return best


def ercot_identity(plants: list[dict], ercot: dict) -> dict[str, dict]:
    """plant node -> {ercotName, county, inr, entity, projects, confidence, basis} from ERCOT records (rules 4 and 5)."""
    node_subs = ercot.get("nodeSubstations", {})
    subs_all = {s for v in node_subs.values() for s in v}
    by_sub: dict[str, list[dict]] = {}
    for u in ercot.get("units", []):
        sub = code_substation(u["code"], subs_all)
        if sub:
            by_sub.setdefault(sub, []).append(u)
    projects = ercot.get("projects", [])
    by_inr = {p["inr"]: p for p in projects}
    out: dict[str, dict] = {}
    for p in plants:
        rows = [u for s in node_subs.get(p["node"], []) for u in by_sub.get(s, [])]
        ba = [u for u in rows if (u.get("tech") or "").upper() == "BA"]
        counties = {county_key(u["county"]) for u in (ba or rows) if u.get("county")}
        county = counties.pop() if len(counties) == 1 else None
        names = sorted({ercot_name(u["name"]) for u in ba if u.get("name")} - {None})
        ident: dict = {"ercotName": None, "county": county, "inr": None, "entity": None, "gisName": None, "confidence": None, "basis": []}
        if names:
            # several unit names at one substation (Photon Storage U1, U2) collapse to their shared name
            ident["ercotName"] = names[0] if len(names) == 1 else _common_name(names)
            ident["confidence"] = "high"
            ident["basis"].append("ercot-cdr")
        elif county:
            ident["basis"].append("ercot-cdr-county")  # county only: no name, so no confidence to report
        site = sorted({ercot_name(u["name"]) for u in rows if u not in ba and u.get("name")} - {None})
        ident["siteNames"] = site  # solar or wind units at the same substation: the battery shares their site
        # rule 5: queue project
        cands = [by_inr[i] for i in sorted({u["inr"] for u in ba if u.get("inr")}) if i in by_inr]
        if not cands and county and (names or site):
            tk = tokens(*(names or site))
            cands = [q for q in projects if county_key(q["county"]) == county and tokens(q["name"]) & tk]
            if cands and not names:
                ident["basis"].append("ercot-gis-site")
        if not cands and not names:
            for part in sorted(p["parts"], key=lambda x: (-len(x), x)):  # the most specific prefix that fits one project wins
                fit = [q for q in projects if _abbreviation_fit(part, p, q, county)]
                if fit:
                    if len({(q["entity"] or "").lower() for q in fit}) == 1:
                        cands = fit
                        ident["basis"].append("ercot-gis-name")
                    break
        if cands and not names:
            # the battery's own name is the queue project's; the confidence is high only when ERCOT's substation county agrees
            ident["ercotName"] = _common_name(sorted({ercot_name(q["name"]) for q in cands}))
            ident["confidence"] = "high" if county and "ercot-gis-site" in ident["basis"] else "medium"
            ident["county"] = ident["county"] or county_key(cands[0]["county"])
        ents = {(q.get("entity") or "") for q in cands}
        if cands and len(ents) == 1:
            ident["entity"] = ents.pop() or None
            ident["inr"] = ", ".join(sorted(q["inr"] for q in cands))
            ident["gisName"] = " / ".join(sorted({q["name"] for q in cands if q.get("name")}))
            ident["basis"].append("ercot-gis")
            nice = [q["name"] for q in cands if q.get("name") and q["name"] != q["name"].upper()]
            if len(cands) == 1 and nice and (not ident["ercotName"] or tokens(nice[0]) & tokens(ident["ercotName"])):
                # the queue spells names in mixed case (Telview BESS), the CDR in capitals (AE-TELVIEW ESS)
                ident["ercotName"] = re.sub(r"\s+", " ", re.sub(r"\bSLF\b", "", nice[0].replace("_", " "))).strip()
        if ident["basis"]:
            out[p["node"]] = ident
    return out


def _abbreviation_fit(s_: str, p: dict, q: dict, county: str | None) -> bool:
    """Rule 5 for a plant with no CDR battery row: a commissioned queue project whose name the plant's resource prefix
    abbreviates (4+ letters), or starts (3 letters, MW within 1.25x), in the same county when the county is known, with MW
    within 1.5x (a plant with no MW yet only on a 4+ letter abbreviation)."""
    if not q.get("name") or not q.get("mw") or not (q.get("synced") or q.get("cod") or q.get("energized")):
        return False
    qc = county_key(q["county"])
    if (county and qc != county) or (p["county"] and qc != p["county"]):
        return False
    first = next(iter(sorted(tokens(q["name"]), key=lambda t: q["name"].lower().find(t))), "")
    r = p["mw"] / q["mw"] if p["mw"] > 0 else None
    long_ = len(s_) >= 4 and (abbreviates(s_, q["name"]) or first.startswith(s_))
    short = len(s_) == 3 and first.startswith(s_) and r is not None and 1 / 1.25 <= r <= 1.25
    return bool((long_ and (r is None or 1 / 1.5 <= r <= 1.5)) or short)


def parts(resource_or_node: str) -> set[str]:
    """Letter prefixes of a name for rule 5: the stem and the first segment (RN_QTUM_SLR -> qtumslr, qtum)."""
    n = re.sub(r"^RN_", "", resource_or_node.upper())
    first = re.sub(r"[^a-z]", "", n.split("_")[0].lower())
    return {x for x in (first, re.sub(r"[^a-z0-9]", "", stem(n))) if len(x) >= 3 and x[0].isalpha()}


def _common_name(names: list[str]) -> str:
    """Shared leading words of names ('Photon Storage 1', 'Photon Storage 2' -> 'Photon Storage'), else the first name."""
    split = [n.split() for n in names]
    common = []
    for ws in zip(*split):
        if len({w.lower() for w in ws}) != 1:
            break
        common.append(ws[0])
    return " ".join(common) if tokens(" ".join(common)) else names[0]


def link_eia(plants: list[dict], idents: dict[str, dict], units: list[dict], used: set[str]) -> dict[str, dict]:
    """plant node -> EIA unit through the ERCOT identity (rule 6). Units in `used` are taken already."""
    freq = Counter(t for u in units for t in tokens(u["name"], u["owner"]))

    def agree(a: set[str], b: set[str]) -> bool:
        """Two names agree on a word that few EIA units use (a brand like Regis or SMT is in 10 or more), or on two words."""
        shared = a & b
        return len(shared) >= 2 or any(freq[t] <= COMMON_WORD for t in shared)

    cands: dict[str, tuple] = {}
    for p in plants:
        ident = idents.get(p["node"])
        if not ident or not ident.get("county"):
            continue
        name_tk = tokens(ident.get("ercotName"), ident.get("gisName"), *ident.get("siteNames", []))
        ent_tk = tokens(ident.get("entity"))
        scored = []
        for u in units:
            if u["name"] in used or county_key(u["county"]) != ident["county"]:
                continue
            r = _ratio(p["mw"], u["mw"])
            if r < 1 / MW_FACTOR:
                continue
            by_name = agree(name_tk, tokens(u["name"]))
            by_owner = bool(ent_tk) and agree(ent_tk, tokens(u["owner"], u["name"]))
            if by_name or by_owner:
                scored.append((int(by_name), r, u))
        scored.sort(key=lambda x: (x[0], x[1], x[2]["name"]), reverse=True)
        if not scored:
            continue
        top = scored[0]
        rivals = [s for s in scored[1:] if s[0] == top[0] and top[1] - s[1] < 0.2]
        if not rivals:
            cands[p["node"]] = (top[0], top[1], top[2])
    # one unit to one plant: a unit claimed by two plants goes to neither
    claims: dict[str, list[str]] = {}
    for node, (_, _, u) in cands.items():
        claims.setdefault(u["name"], []).append(node)
    return {node: {**u, "_by": "name" if by_name else "owner"} for node, (by_name, _, u) in cands.items() if len(claims[u["name"]]) == 1}


def build(dam: pd.DataFrame, assets: dict, node_index: dict, overrides: dict, sced: dict | None = None, ercot: dict | None = None) -> dict:
    table = resource_table(dam, overrides)
    table = table[~table["resource"].isin(overrides.get("drop", {}))]
    units = [u for u in assets["units"] if u["status"] == "operating"]
    by_name = {u["name"]: u for u in units}
    plants = []
    for node, g in table.groupby("node"):
        ni = node_index.get(node) or {}
        plants.append(
            {"node": node, "mw": float(g["mw"].sum()), "stems": sorted({stem(r) for r in g["resource"]} | {node_stem(node)}),
             "parts": sorted(set().union(*[parts(r) for r in g["resource"]], parts(node))),
             "county": county_key(ni.get("county"))}
        )
    auto = match_plants(plants, units)
    ov_match = overrides.get("match", {})
    ov_nodes = {n for n, g in table.groupby("node") if g["resource"].isin(list(ov_match)).any()}
    used = {u["name"] for n, u in auto.items() if n not in ov_nodes} | {o["unit"] for o in ov_match.values()}
    idents = ercot_identity(plants, ercot or {})
    for node, o in overrides.get("ercot", {}).items():  # hand-entered ERCOT identity, each with a source
        idents[node] = {**idents.get(node, {"inr": None, "gisName": None}), "ercotName": o["name"], "entity": o.get("owner"),
                        "county": county_key(o.get("county")) or (idents.get(node) or {}).get("county"), "confidence": "high",
                        "basis": ["override"]}
    todo = [p for p in plants if p["node"] not in auto and p["node"] not in ov_nodes]
    via = link_eia(todo, idents, units, used)
    rows = []
    for _, r in table.iterrows():
        ni = node_index.get(r["node"]) or {}
        ov = ov_match.get(r["resource"])
        if ov:
            unit, how = by_name.get(ov["unit"]), "override"
        elif r["node"] in auto and r["node"] not in ov_nodes:
            unit, how = auto[r["node"]], "auto"
        else:
            unit, how = via.get(r["node"]), "ercot" if r["node"] in via else None
        if ov and unit is None:
            raise SystemExit(f"Override for {r['resource']} names an unknown EIA unit: {ov['unit']}")
        ident = idents.get(r["node"]) or {}
        basis = list(ident.get("basis", [])) + (["eia-" + how + ("-" + unit["_by"] if how == "ercot" else "")] if unit else [])
        conf = "high" if unit else ident.get("confidence")
        if unit and how == "ercot" and ident.get("confidence") == "medium":
            conf = "medium"
        county = (unit["county"] if unit else None) or ni.get("county") or _title_county(ident.get("county"))
        rows.append(
            {
                "resource": r["resource"],
                "qse": r["qse"],
                "node": r["node"],
                "mw": round(r["mw"], 3),
                "plant": r["node"],
                "unit": unit["name"] if unit else None,
                "name": unit["name"] if unit else ident.get("ercotName"),
                "ercotName": ident.get("ercotName"),
                "inr": ident.get("inr"),
                "owner": (unit["owner"] if unit else None) or ident.get("entity"),
                "confidence": conf,
                "basis": basis,
                "county": county,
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
    named = [x for x in rows if x["name"]]
    return {
        "source": "ERCOT 60-Day DAM Disclosure (NP3-966-ER, ESR data) for node and MW; EIA-860M units from assets/batteries.json; "
                  "ERCOT substation, CDR and GIS records from ercot_units.json",
        "asOf": str(dam["hour_utc"].max().date()),
        "counts": {
            "resources": len(rows),
            "matched": len(matched),
            "override": sum(1 for x in rows if x["matched"] == "override"),
            "mw": round(sum(x["mw"] for x in rows), 1),
            "mwMatched": round(sum(x["mw"] for x in matched), 1),
            "ercot": sum(1 for x in rows if x["matched"] == "ercot"),
            "named": len(named),
            "mwNamed": round(sum(x["mw"] for x in named), 1),
            "withOwner": sum(1 for x in rows if x["owner"]),
            "mwWithOwner": round(sum(x["mw"] for x in rows if x["owner"]), 1),
            "medium": sum(1 for x in rows if x["confidence"] == "medium"),
        },
        "resources": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--assets", default=str(DEFAULT_ASSETS))
    args = parser.parse_args()
    overrides = json.loads(OVERRIDES.read_text()) if OVERRIDES.exists() else {}
    ercot = json.loads(ERCOT_UNITS.read_text()) if ERCOT_UNITS.exists() else None
    out = build(load_dam(), json.loads(Path(args.assets).read_text()), json.loads(NODE_INDEX.read_text()), overrides, sced_stats(), ercot)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1, sort_keys=True) + "\n")
    c = out["counts"]
    print(f"{c['matched']} of {c['resources']} resources matched to EIA ({c['mwMatched']} of {c['mw']} MW), {c['named']} named "
          f"({c['mwNamed']} MW), {c['withOwner']} with an owner ({c['mwWithOwner']} MW); wrote {OUT}")


if __name__ == "__main__":
    main()
