"""Congestion watch maths (V12 Step 3): which binding constraints go with a node's premium, and which projects may relieve them.

Public data has no shift factors for every node, so the link between a constraint and a node is statistical. Every name
here says "associated", never "caused". Pure functions on arrays and small dicts; reading and writing files is
scripts/build_congestion.py.

Association (docs/PLAN_V12.md, "Shared contracts"). For node n, constraint c and a year, over real-time 15-minute
intervals where both the node and its trading hub have a price:

    basis_t        = price_node_t - price_hub_t
    bind_t         = c had at least one binding SCED run (shadow price > 0) in interval t
    lift           = mean(basis | bind) - mean(basis | not bind)            $/MWh
    share          = intervals with bind / intervals with a basis
    contribution   = lift * share                                           $/MWh of average basis

Constraints with fewer than MIN_BINDING_HOURS binding hours in the year are not candidates. A node needs at least
MIN_BIND_INTERVALS binding intervals and one non-binding interval for a pair to count, and a pair must move the
average basis by at least MIN_ABS_CONTRIBUTION. The top TOP_N by absolute contribution are kept, sign included.

Project match. A project may relieve constraint c when
* ``element``: a station code of the constraint's monitored element (FromStation or ToStation) names one of the
  project's stations (data.fetch_tpit.station_matches), or
* ``county``: otherwise, when the constraint's stations sit in a county the project is in and the project's voltage is at
  least the constraint's (a lower voltage project does not relieve a higher voltage element). The constraint files carry
  no county, so a station's county comes from where public records place that station: single-county TPIT projects at
  that station and ERCOT unit codes with a county.
Interface constraints (WESTEX, NELRIO, ...) have no stations, so no project is matched to them.
"""

from __future__ import annotations

import re
from collections import defaultdict
from typing import Iterable

import numpy as np
import pandas as pd

from data.fetch_constraints import SCED_RUN_MINUTES
from data.fetch_tpit import normalize_station, station_keys, station_matches

MIN_BINDING_HOURS = 20.0
MIN_BIND_INTERVALS = 40  # 10 hours of a node's year; fewer is noise
MIN_ABS_CONTRIBUTION = 0.1  # $/MWh of average basis
TOP_N = 3
INTERVAL = pd.Timedelta("15min")
INTERVAL_HOURS = 0.25
MAX_COUNTIES_PER_STATION = 2  # a station code that matches stations in more places is ambiguous: no county


# ------------------------------------------------------------------ constraints by month

def _central_month(t_utc: pd.Series) -> pd.Series:
    return t_utc.dt.tz_convert("US/Central").dt.month


def _month_array(values: pd.Series, default: float | None, digits: int) -> list[float | None]:
    out: list[float | None] = [default] * 12
    for m, v in values.items():
        out[int(m) - 1] = round(float(v), digits)
    return out


def constraint_year(rt: pd.DataFrame, da: pd.DataFrame | None = None, min_hours: float = MIN_BINDING_HOURS) -> list[dict]:
    """One record per constraint with at least `min_hours` binding hours in `rt` (one Central year of binding rows).

    hours: distinct SCED runs with a positive shadow price x 5 minutes, by Central month (a constraint binding under two
    contingencies in one run counts once). meanShadow and maxShadow: the highest shadow price across contingencies in each
    run, then the mean and the maximum over the month's binding runs (null in months with none). daHours: day-ahead
    binding hours by month. Sorted by hoursYear, then name.
    """
    if rt.empty:
        return []
    rt = rt.copy()
    rt["constraint"] = rt["constraint"].astype(str)
    per_run = rt.groupby(["constraint", "t_utc"], as_index=False)["shadow_price"].max()
    per_run["month"] = _central_month(per_run["t_utc"])
    runs = per_run.groupby(["constraint", "month"]).size() * SCED_RUN_MINUTES / 60
    shadow = per_run.groupby(["constraint", "month"])["shadow_price"].agg(["mean", "max"])
    year_hours = per_run.groupby("constraint").size() * SCED_RUN_MINUTES / 60
    da_hours: dict[str, pd.Series] = {}
    if da is not None and len(da):
        d = da.copy()
        d["constraint"] = d["constraint"].astype(str)
        d = d.drop_duplicates(["constraint", "t_utc"])
        d["month"] = _central_month(d["t_utc"])
        counts = d.groupby(["constraint", "month"]).size()
        for name in counts.index.get_level_values(0).unique():
            da_hours[name] = counts.loc[name]
    meta = (
        rt.assign(cont=rt["contingency"].astype(str))
        .groupby("constraint")
        .agg(
            monitored=("monitored", lambda s: str(s.iloc[0])),
            from_station=("from_station", lambda s: str(s.iloc[0])),
            to_station=("to_station", lambda s: str(s.iloc[0])),
            from_kv=("from_kv", "max"),
            to_kv=("to_kv", "max"),
        )
    )
    cont_counts = rt.groupby(["constraint", "contingency"], observed=True)["t_utc"].nunique()
    out = []
    for name in year_hours.index[year_hours >= min_hours]:
        conts = cont_counts.loc[name]
        conts = conts[conts > 0]
        best = sorted(conts.items(), key=lambda kv: (-kv[1], str(kv[0])))[0][0]
        kv = max(float(meta.loc[name, "from_kv"]), float(meta.loc[name, "to_kv"]))
        out.append(
            {
                "id": name,
                "name": name,
                "monitored": meta.loc[name, "monitored"],
                "fromStation": meta.loc[name, "from_station"],
                "toStation": meta.loc[name, "to_station"],
                "contingency": str(best),
                "interface": not (meta.loc[name, "from_station"] or meta.loc[name, "to_station"]),
                "kv": kv if kv > 0 else None,
                "hours": _month_array(runs.loc[name], 0.0, 1),
                "meanShadow": _month_array(shadow.loc[name, "mean"], None, 1),
                "maxShadow": _month_array(shadow.loc[name, "max"], None, 1),
                "daHours": _month_array(da_hours.get(name, pd.Series(dtype=float)), 0.0, 0),
                "hoursYear": round(float(year_hours[name]), 1),
            }
        )
    out.sort(key=lambda c: (-c["hoursYear"], c["id"]))
    return out


# ------------------------------------------------------------------ binding matrix

def binding_matrix(rt: pd.DataFrame, ids: list[str], start_utc: pd.Timestamp, n: int) -> np.ndarray:
    """(len(ids), n) float32 matrix: 1 where the constraint had a binding SCED run in the 15-minute interval.

    Interval i starts at start_utc + i x 15 minutes. Rows outside the grid are ignored.
    """
    row_of = {c: i for i, c in enumerate(ids)}
    sub = rt[rt["constraint"].astype(str).isin(row_of)]
    t = pd.DatetimeIndex(sub["t_utc"]).floor("15min")
    idx = ((t - start_utc) // INTERVAL).to_numpy().astype(np.int64)
    rows = sub["constraint"].astype(str).map(row_of).to_numpy().astype(np.int64)
    ok = (idx >= 0) & (idx < n)
    mat = np.zeros((len(ids), n), dtype=np.float32)
    mat[rows[ok], idx[ok]] = 1.0
    return mat


# ------------------------------------------------------------------ association

def associate(
    basis: np.ndarray,
    bind: np.ndarray,
    ids: list[str],
    top_n: int = TOP_N,
    min_bind_intervals: int = MIN_BIND_INTERVALS,
    min_abs_contribution: float = MIN_ABS_CONTRIBUTION,
) -> list[list[dict]]:
    """Top associations for each row of `basis` (nodes x intervals, NaN where a price is missing).

    `bind` is constraints x intervals of 0/1 on the same grid. Returns, for each node, up to `top_n` dicts
    {c, contribution, lift, share, hours} sorted by absolute contribution (ties by constraint id). `hours` is the node's
    binding time in hours: 15-minute intervals with a basis in which the constraint had a binding run, x 0.25.
    """
    basis = np.asarray(basis, dtype=np.float64)
    bind = np.asarray(bind, dtype=np.float64)
    valid = np.isfinite(basis)
    x = np.where(valid, basis, 0.0)
    v = valid.astype(np.float64)
    total_sum = x.sum(axis=1)  # (N,)
    total_n = v.sum(axis=1)
    nb = bind @ v.T  # (C, N) binding intervals with a basis
    sb = bind @ x.T  # (C, N) sum of basis in those intervals
    nn = total_n[None, :] - nb
    with np.errstate(divide="ignore", invalid="ignore"):
        lift = sb / nb - (total_sum[None, :] - sb) / nn
        share = nb / total_n[None, :]
    contribution = lift * share
    ok = (nb >= min_bind_intervals) & (nn >= 1) & np.isfinite(contribution) & (np.abs(contribution) >= min_abs_contribution)
    out: list[list[dict]] = []
    for j in range(basis.shape[0]):
        cand = np.flatnonzero(ok[:, j])
        order = sorted(cand, key=lambda i: (-abs(contribution[i, j]), ids[i]))[:top_n]
        out.append(
            [
                {
                    "c": ids[i],
                    "contribution": round(float(contribution[i, j]), 3),
                    "lift": round(float(lift[i, j]), 3),
                    "share": round(float(share[i, j]), 5),
                    "hours": round(float(nb[i, j]) * INTERVAL_HOURS, 1),
                }
                for i in order
            ]
        )
    return out


# ------------------------------------------------------------------ projects

def _title_county(name: str | None) -> str | None:
    if not name:
        return None
    return " ".join(w.capitalize() for w in re.split(r"\s+", str(name).strip()))


def station_counties(projects: Iterable[dict], units: Iterable[dict] | None = None) -> dict[str, set[str]]:
    """{normalised station key: counties} from single-county TPIT projects and ERCOT unit codes that name a county.

    A project in two counties is a line whose ends we cannot place, so it is skipped.
    """
    out: dict[str, set[str]] = defaultdict(set)
    for p in projects:
        counties = p.get("counties") or []
        if len(counties) != 1:
            continue
        for key in station_keys(*(p.get("stations") or []), p.get("from"), p.get("to")):
            out[key].add(counties[0])
    for u in units or []:
        county = _title_county(u.get("county"))
        key = normalize_station(str(u.get("code", "")).split("_")[0])
        if county and len(key) >= 3:
            out[key].add(county)
    return dict(out)


def constraint_counties(constraint: dict, st_counties: dict[str, set[str]]) -> set[str]:
    """Counties of a constraint's stations, from the station -> counties map; empty when unknown or ambiguous."""
    found: set[str] = set()
    for code in (constraint.get("fromStation"), constraint.get("toStation")):
        if not code:
            continue
        here: set[str] = set()
        for key, counties in st_counties.items():
            if station_matches(code, [key]):
                here |= counties
        if 0 < len(here) <= MAX_COUNTIES_PER_STATION:
            found |= here
    return found


def match_projects(constraints: list[dict], projects: list[dict], st_counties: dict[str, set[str]]) -> dict[str, list[dict]]:
    """{project id: [{c, kind}]} for every project with a match. An element match beats a county match for the same pair.

    `constraints` are the records of constraint_year (any years: pass each id once).
    """
    keys = {p["id"]: station_keys(*(p.get("stations") or []), p.get("from"), p.get("to")) for p in projects}
    counties = {c["id"]: constraint_counties(c, st_counties) for c in constraints}
    out: dict[str, list[dict]] = {}
    for p in projects:
        pk, pc = keys[p["id"]], set(p.get("counties") or [])
        hits = []
        for c in constraints:
            if not c.get("fromStation") and not c.get("toStation"):
                continue  # interface constraint: no station to match
            if any(station_matches(code, pk) for code in (c.get("fromStation"), c.get("toStation"))):
                hits.append({"c": c["id"], "kind": "element"})
            elif pc & counties[c["id"]] and (p.get("kv") is None or c.get("kv") is None or p["kv"] >= c["kv"]):
                hits.append({"c": c["id"], "kind": "county"})
        if hits:
            hits.sort(key=lambda h: (h["kind"] != "element", h["c"]))
            out[p["id"]] = hits
    return out


def dedupe_constraints(per_year: Iterable[list[dict]]) -> list[dict]:
    """One record per constraint id across years; the newest year's record wins (its stations and voltage are the latest)."""
    seen: dict[str, dict] = {}
    for records in per_year:
        for c in records:
            seen[c["id"]] = c
    return sorted(seen.values(), key=lambda c: c["id"])


def top_names(records: list[dict], n: int = 5) -> list[tuple[str, float]]:
    return [(c["id"], c["hoursYear"]) for c in records[:n]]


__all__ = [
    "associate", "binding_matrix", "constraint_year", "constraint_counties", "dedupe_constraints",
    "match_projects", "station_counties", "top_names",
]
