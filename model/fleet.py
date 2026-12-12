"""Estimated revenue of one battery from ERCOT's 60-day disclosure (V8 Step 2). Pure functions, no I/O.

Inputs (all as written by data/fetch_disclosure.py, data/fetch_all_nodes.py and data/fetch_ancillary.py):

* `sced`   one resource's SCED rows: t_utc (about every 5 minutes), net_mw (telemetered, discharge positive), soc_mwh,
           hsl_mw, as_<p>_mw (the interval's total ancillary service obligation in real time).
* `dam`    the same resource's day-ahead rows, one per hour: hour_utc, energy_award_mw, da_price (at its settlement
           point), as_<p>_mw (day-ahead award) and as_<p>_price (day-ahead MCPC, NaN when there is no award).
* `rt`     real-time settlement point price at the resource's node, 15 minutes: Series indexed by interval_start_utc.
* `mcpc`   real-time MCPC by product, 15 minutes: DataFrame indexed by interval_start_utc, columns REGUP, REGDN, RRS,
           ECRS, NSPIN ($/MW-h).

Estimate, per resource and Central-time day ($):

    day-ahead energy  = sum over hours      of DA energy award MW x DA price x 1 h
    real-time energy  = sum over intervals  of (average net MW - that hour's DA award MW) x RT price x 0.25 h
    day-ahead AS      = sum over hours      of DA award MW x DA MCPC, per product
    real-time AS      = sum over intervals  of (RT award MW - that hour's DA award MW) x RT MCPC x 0.25 h, per product

The real-time AS line is the RTC+B imbalance reading: the real-time obligation replaces the day-ahead one and the
difference settles at the real-time price (a shortfall is a charge). The SCED AS columns already contain the day-ahead
part, so multiplying them by the real-time price and also paying the day-ahead award would count it twice. This follows
ERCOT's real-time AS imbalance settlement after RTC+B (Protocols 6.7.5, as ERCOT's 2026 AS settlement training
writes it: sum over resources of RT AS revenue minus 1/4 x DA award x RT MCPC). Checked in the V8 final review (Dec 12,
2026). QSE-level self-arranged AS and AS trades are not in public data, so they are left out (RT_AS_ASSUMPTION), and
every screen says "estimate".

Not included: tolls, hedges and bilateral deals, uplift and fees, AS deployment energy adjustments, and charging-cost
details beyond the formula above.
"""

from __future__ import annotations

import math
import numpy as np
import pandas as pd

from model.dispatch import optimize_day

TZ = "US/Central"
STEP_H = 0.25
PRODUCTS = ("regup", "regdn", "rrs", "ecrs", "nspin")
RT_AS_ASSUMPTION = (
    "Real-time AS = (real-time award minus day-ahead award) x real-time MCPC, per 15 minutes: the resource part of "
    "ERCOT's real-time AS imbalance settlement after RTC+B (Protocols 6.7.5). QSE-level self-arranged AS and AS trades "
    "are not public and are left out."
)
MAX_ROW_GAP_S = 600.0  # a SCED value is held until the next run, but never longer than this
MIN_ROWS_PER_DAY = 250  # of 288 SCED runs; fewer means the day is partly missing from the archive
MIN_DAM_HOURS = 23
MAX_GAP_INTERVALS = 4  # same rule as model.run_year: a day with more missing RT prices is not solved
DURATION_STEP_H = 0.25
DEFAULT_DURATION_H = 2.0
MIN_DURATION_H, MAX_DURATION_H = 0.5, 8.0
EIA_SOC_RATIO_MAX = 1.5  # telemetered peak SOC over EIA MWh above this: the EIA unit is probably not this battery


def local_date(t: pd.Series | pd.DatetimeIndex) -> pd.Series:
    """Central-time operating day of UTC timestamps (a plain date string, YYYY-MM-DD)."""
    idx = pd.DatetimeIndex(t)
    if idx.tz is None:
        idx = idx.tz_localize("UTC")
    return pd.Series(idx.tz_convert(TZ).strftime("%Y-%m-%d"), index=getattr(t, "index", None))


def settlement_intervals(sced: pd.DataFrame) -> pd.DataFrame:
    """SCED runs to 15-minute settlement intervals: time-weighted means of net MW, SOC, HSL and AS MW.

    Each run holds until the next one (at most MAX_ROW_GAP_S). An interval with no run is absent, never zero.
    """
    if sced.empty:
        return pd.DataFrame()
    s = sced.sort_values("t_utc").reset_index(drop=True)
    t = s["t_utc"]
    w = t.shift(-1).sub(t).dt.total_seconds().fillna(300.0).clip(lower=1.0, upper=MAX_ROW_GAP_S)
    cols = ["net_mw", "soc_mwh", "hsl_mw"] + [f"as_{p}_mw" for p in PRODUCTS]
    cols = [c for c in cols if c in s.columns]
    bins = t.dt.floor("15min")
    wx = s[cols].astype(float).mul(w, axis=0)
    wx["_w"] = w
    g = wx.groupby(bins).sum()
    out = g[cols].div(g["_w"], axis=0)
    out.index.name = "interval_start_utc"
    return out


def active_days(sced: pd.DataFrame) -> set[str]:
    """Local days on which the resource could operate (HSL above zero) and SCED is nearly complete."""
    if sced.empty:
        return set()
    d = local_date(sced["t_utc"]).to_numpy()
    f = pd.DataFrame({"d": d, "on": (sced["hsl_mw"].to_numpy() > 0.0) | (np.abs(sced["net_mw"].to_numpy()) > 0.5)})
    g = f.groupby("d")["on"].agg(["size", "any"])
    return set(g.index[(g["size"] >= MIN_ROWS_PER_DAY) & g["any"]])


def dam_days(dam: pd.DataFrame) -> set[str]:
    """Local days with a full set of day-ahead hours (23 to 25)."""
    if dam.empty:
        return set()
    n = local_date(dam["hour_utc"]).value_counts()
    return set(n.index[n >= MIN_DAM_HOURS])


def settle(iv: pd.DataFrame, dam: pd.DataFrame, rt: pd.Series, mcpc: pd.DataFrame, days: set[str]) -> pd.DataFrame:
    """Dollars per local day for the days in `days`: energy_da, energy_rt, as_da, as_rt, mwh_out, mwh_in, rt_missing.

    Intervals with no real-time price are left out of the real-time lines and counted in rt_missing (never zero-filled).
    """
    dam = dam.copy()
    dam["day"] = local_date(dam["hour_utc"]).to_numpy()
    dam = dam[dam["day"].isin(days)]
    as_da = np.zeros(len(dam))
    for p in PRODUCTS:
        price = dam[f"as_{p}_price"].to_numpy(dtype=float)
        as_da += np.where(np.isfinite(price), dam[f"as_{p}_mw"].to_numpy(dtype=float) * price, 0.0)
    da = pd.DataFrame(
        {"day": dam["day"].to_numpy(), "energy_da": dam["energy_award_mw"].to_numpy(dtype=float) * dam["da_price"].to_numpy(dtype=float), "as_da": as_da}
    )
    da = da.groupby("day").sum()

    iv = iv.copy()
    iv["day"] = local_date(iv.index).to_numpy()
    iv = iv[iv["day"].isin(days)]
    hours = iv.index.floor("h")
    dh = dam.set_index("hour_utc")
    award = dh["energy_award_mw"].reindex(hours).to_numpy(dtype=float)
    price = rt.reindex(iv.index).to_numpy(dtype=float)
    net = iv["net_mw"].to_numpy(dtype=float)
    ok = np.isfinite(price) & np.isfinite(award)
    energy_rt = np.where(ok, (net - np.nan_to_num(award)) * STEP_H * np.nan_to_num(price), 0.0)
    as_rt = np.zeros(len(iv))
    for p in PRODUCTS:
        if f"as_{p}_mw" not in iv.columns:
            continue
        mp = mcpc[p.upper()].reindex(iv.index).to_numpy(dtype=float)
        da_mw = dh[f"as_{p}_mw"].reindex(hours).to_numpy(dtype=float)
        good = np.isfinite(mp) & np.isfinite(da_mw)
        as_rt += np.where(good, (iv[f"as_{p}_mw"].to_numpy(dtype=float) - np.nan_to_num(da_mw)) * STEP_H * np.nan_to_num(mp), 0.0)
    rt_df = pd.DataFrame(
        {
            "day": iv["day"].to_numpy(),
            "energy_rt": energy_rt,
            "as_rt": as_rt,
            "mwh_out": np.clip(net, 0, None) * STEP_H,
            "mwh_in": np.clip(-net, 0, None) * STEP_H,
            "rt_missing": (~ok).astype(int),
        }
    ).groupby("day").sum()
    out = da.join(rt_df, how="outer").reindex(sorted(days)).fillna(0.0)
    out.index.name = "date"
    return out


def duration_hours(mw: float, eia_mwh: float | None, soc_max_mwh: float | None) -> tuple[float, str]:
    """(duration in hours rounded to 0.25, source). EIA MWh when it fits the telemetry, else telemetered peak SOC, else 2 h."""
    if not mw or mw <= 0:
        return DEFAULT_DURATION_H, "assumed"
    soc = soc_max_mwh if soc_max_mwh and soc_max_mwh > 0 else None
    if eia_mwh and eia_mwh > 0 and not (soc and soc / eia_mwh > EIA_SOC_RATIO_MAX):
        mwh, src = eia_mwh, "eia"
    elif soc:
        mwh, src = soc, "telemetry"
    else:
        return DEFAULT_DURATION_H, "assumed"
    h = round(mwh / mw / DURATION_STEP_H) * DURATION_STEP_H
    return float(min(max(h, MIN_DURATION_H), MAX_DURATION_H)), src


def opportunity_by_day(prices: pd.Series, hours: float, rte: float = 0.85, power_mw: float = 100.0) -> dict[str, float]:
    """Perfect-foresight energy revenue per kW for each solvable local day, $ per kW.

    `prices` is one node's real-time 15-minute series indexed by interval_start_utc (gaps as NaN). One day at a time, the
    battery starts and ends empty, wear is $0, round-trip efficiency `rte` (the same rules as model.run_year).
    A day with more than MAX_GAP_INTERVALS missing intervals is left out; shorter gaps are filled forward then back.
    """
    out: dict[str, float] = {}
    local = prices.index.tz_convert(TZ)
    days = pd.Series(local.strftime("%Y-%m-%d"), index=prices.index)
    for day, p in prices.groupby(days):
        start = pd.Timestamp(day).tz_localize(TZ)
        end = (pd.Timestamp(day) + pd.Timedelta(days=1)).tz_localize(TZ)
        expected = round((end - start) / pd.Timedelta(hours=STEP_H))
        if expected - int(p.notna().sum()) > MAX_GAP_INTERVALS:
            continue
        x = p.ffill().bfill().to_numpy()
        r = optimize_day(x, STEP_H, power_mw, power_mw * hours, rte, 0.0, 0.0)
        out[day] = float(r["revenue"]) / (power_mw * 1000.0)
    return out


def capture(energy: float, opportunity_usd: float) -> float | None:
    """Energy capture: (day-ahead + real-time energy) over perfect-foresight energy revenue. None when there is no opportunity to measure."""
    if not opportunity_usd or opportunity_usd <= 0 or not math.isfinite(opportunity_usd):
        return None
    return energy / opportunity_usd


def rank(per_kw: dict[str, float]) -> dict[str, int]:
    """1 = highest $/kW-month; ties by id so the same input always gives the same ranks."""
    order = sorted(per_kw, key=lambda k: (-per_kw[k], k))
    return {k: i + 1 for i, k in enumerate(order)}
