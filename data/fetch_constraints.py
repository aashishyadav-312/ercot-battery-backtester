"""Download ERCOT binding transmission constraints and their shadow prices.

Two public products, both through the archive API that data/fetch_all_nodes.py
already uses (same client, rate limit, retries and bulk download):

* RT: NP6-86-CD "SCED Shadow Prices and Binding Transmission Constraints", one
  file per hour posted. Each row is a constraint in one SCED run (about every
  5 minutes, 288 runs a day). ERCOT lists constraints it monitored but did not
  bind with a shadow price of 0; those are dropped here, so every row kept is a
  binding constraint (ShadowPrice > 0).
* DA: NP4-191-CD "DAM Shadow Prices", one file per operating day, one row per
  constraint and hour. Also kept only where ShadowPrice > 0.

Both are normalized to the same columns:

    t_utc         SCED run time (RT) or start of the delivery hour (DA), UTC
    constraint    ERCOT's constraint name, which is its monitored element
                  (for example WESTEX, or HARGRO_TWINBU1_1 = Hargrove to Twin Buttes, circuit 1)
    monitored     "FROM_TO" station names of the monitored element, "" when ERCOT gives none (interfaces)
    contingency   the outage the constraint protects against ("BASE CASE" for none)
    shadow_price  $/MWh
    limit         MW limit
    flow          MW flow (ERCOT's Value / ConstraintValue)
    from_station, to_station, from_kv, to_kv

ConstraintID is not kept: ERCOT numbers constraints 1..N within each run, so it
is not stable across runs.

Each month is cached as data/raw/CONSTRAINTS_<RT|DA>_<year>-<month>.parquet. A
month is written only once complete, so an interrupted run resumes where it
stopped. The current month is cached as a `.partial.parquet` (days up to
yesterday, Central) and rebuilt on every run.

CLI:
    python -m data.fetch_constraints --from 2022-01             # RT and DA, to the latest complete day
    python -m data.fetch_constraints --from 2025-01 --market RT
    python -m data.fetch_constraints --summary                  # rows per month, top constraints, from the caches
"""

from __future__ import annotations

import argparse
import io
import logging
import time

import pandas as pd

from data import fetch_all_nodes as fan
from data.fetch_prices import RAW_DIR, _api_client

log = logging.getLogger(__name__)

REPORTS = {"RT": "np6-86-cd", "DA": "np4-191-cd"}
FIRST_MONTH = (2022, 1)  # the archive lists both products from 2021; V7 prices start in 2022
SCED_RUN_MINUTES = 5  # ERCOT runs SCED about every 5 minutes (288 distinct timestamps a day, checked Jan 2025)
COLUMNS = [
    "t_utc", "constraint", "monitored", "contingency", "shadow_price", "limit", "flow",
    "from_station", "to_station", "from_kv", "to_kv",
]


def cache_path(market: str, year: int, month: int, partial: bool = False):
    return RAW_DIR / f"CONSTRAINTS_{market}_{year}-{month:02d}{'.partial' if partial else ''}.parquet"


def _read(blob: bytes) -> pd.DataFrame:
    return pd.read_csv(io.BytesIO(blob), compression="zip")


def _normalize(
    t_utc: pd.Series, raw: pd.DataFrame, limit: str, flow: str, from_kv: str, to_kv: str
) -> pd.DataFrame:
    """Shared tail of both parsers: pick and rename columns, keep binding rows, sort."""
    from_st = raw["FromStation"].fillna("").astype(str).str.strip()
    to_st = raw["ToStation"].fillna("").astype(str).str.strip()
    out = pd.DataFrame(
        {
            "t_utc": t_utc.to_numpy(),
            "constraint": raw["ConstraintName"].astype(str).str.strip().to_numpy(),
            "monitored": (from_st + "_" + to_st).where((from_st != "") & (to_st != ""), "").to_numpy(),
            "contingency": raw["ContingencyName"].fillna("").astype(str).str.strip().to_numpy(),
            "shadow_price": raw["ShadowPrice"].astype(float).to_numpy(),
            "limit": raw[limit].astype(float).to_numpy(),
            "flow": raw[flow].astype(float).to_numpy(),
            "from_station": from_st.to_numpy(),
            "to_station": to_st.to_numpy(),
            "from_kv": raw[from_kv].astype(float).to_numpy(),
            "to_kv": raw[to_kv].astype(float).to_numpy(),
        }
    )
    out = out[out["shadow_price"] > 0]
    out = out.sort_values(["t_utc", "constraint", "contingency"]).reset_index(drop=True)
    for col in ("constraint", "monitored", "contingency", "from_station", "to_station"):
        out[col] = out[col].astype("category")
    return out[COLUMNS]


def parse_rt(blobs: list[tuple[bytes, str]], year: int, month: int, before: pd.Timestamp | None = None) -> pd.DataFrame:
    """Binding rows for SCED runs whose Central date is in the month (and before `before`, a Central date).

    `blobs` is [(zip bytes, post time)]. If ERCOT re-posted a run's row, the latest post wins.
    """
    frames = []
    for blob, posted in blobs:
        df = _read(blob)
        df["posted"] = posted
        frames.append(df)
    raw = pd.concat(frames, ignore_index=True)
    local = pd.to_datetime(raw["SCEDTimeStamp"], format="%m/%d/%Y %H:%M:%S")
    keep = (local.dt.year == year) & (local.dt.month == month)
    if before is not None:
        keep &= local < before
    raw, local = raw[keep].reset_index(drop=True), local[keep].reset_index(drop=True)
    # In the repeated fall-back hour ERCOT sets RepeatedHourFlag=Y on the second pass (standard time).
    # tz_localize's `ambiguous` is True for daylight time, which is the first pass (flag N).
    first_pass = (raw["RepeatedHourFlag"].astype(str).str.upper() != "Y").to_numpy()
    t_utc = local.dt.tz_localize("US/Central", ambiguous=first_pass).dt.tz_convert("UTC")
    raw = raw.assign(_t=t_utc.to_numpy())
    raw = raw.sort_values("posted").drop_duplicates(["_t", "ConstraintName", "ContingencyName"], keep="last")
    raw = raw.reset_index(drop=True)
    return _normalize(pd.to_datetime(raw["_t"], utc=True), raw, "Limit", "Value", "FromStationkV", "ToStationkV")


def parse_da(blobs: list[tuple[bytes, str]], year: int, month: int, before: pd.Timestamp | None = None) -> pd.DataFrame:
    """Binding constraint-hours for delivery dates in the month; `t_utc` is the start of the delivery hour."""
    frames = []
    for blob, posted in blobs:
        df = _read(blob)
        df["posted"] = posted
        frames.append(df)
    raw = pd.concat(frames, ignore_index=True)
    dates = pd.to_datetime(raw["DeliveryDate"], format="%m/%d/%Y")
    keep = (dates.dt.year == year) & (dates.dt.month == month)
    if before is not None:
        keep &= dates < before
    raw = raw[keep].reset_index(drop=True)
    if raw.empty:
        return pd.DataFrame({c: pd.Series(dtype="object") for c in COLUMNS}).astype({"t_utc": "datetime64[ns, UTC]"})
    key_cols = ["DeliveryDate", "HourEnding", "DSTFlag"]
    keys = raw[key_cols].drop_duplicates().reset_index(drop=True)
    keys["_t"] = fan._interval_starts(keys[key_cols]).to_numpy()
    raw = raw.merge(keys, on=key_cols, how="left")
    raw = raw.sort_values("posted").drop_duplicates(["_t", "ConstraintName", "ContingencyName"], keep="last")
    raw = raw.reset_index(drop=True)
    return _normalize(pd.to_datetime(raw["_t"], utc=True), raw, "ConstraintLimit", "ConstraintValue",
                      "FromStationkV", "ToStationkV")


def _post_window(market: str, year: int, month: int) -> tuple[pd.Timestamp, pd.Timestamp]:
    """Post-time range (ERCOT local time) that holds every file for the month.

    RT files post just after the hour they cover, so the last run of the month posts
    after midnight. DA files post around 12:35 the day before delivery.
    """
    first = pd.Timestamp(year=year, month=month, day=1)
    nxt = first + pd.offsets.MonthBegin(1)
    if market == "RT":
        return first, nxt + pd.Timedelta(hours=2)
    return first - pd.Timedelta(days=2), nxt


def central_today() -> pd.Timestamp:
    return pd.Timestamp.now(tz="US/Central").tz_localize(None).normalize()


def fetch_month(
    year: int, month: int, market: str = "RT", refresh: bool = False, api=None, today: pd.Timestamp | None = None
) -> pd.DataFrame:
    """Binding constraint rows for one month, from cache or the ERCOT archive.

    A month that is not over yet is fetched up to yesterday (Central) and cached as a
    `.partial` file that every later run replaces.
    """
    today = today if today is not None else central_today()
    first = pd.Timestamp(year=year, month=month, day=1)
    nxt = first + pd.offsets.MonthBegin(1)
    if first >= today:
        raise ValueError(f"{year}-{month:02d} has no complete day yet")
    partial = nxt > today
    path = cache_path(market, year, month, partial)
    if path.exists() and not refresh and not partial:
        return pd.read_parquet(path)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    api = api or _api_client()
    report = REPORTS[market]
    t0 = time.monotonic()
    docs = fan.list_docs(api, report, *_post_window(market, year, month))
    if not docs:
        raise RuntimeError(f"No {report} archive files for {year}-{month:02d}")
    files = fan.download_docs(api, report, [d for d, _ in docs])
    parse = parse_rt if market == "RT" else parse_da
    df = parse([(files[d], posted) for d, posted in docs], year, month, today if partial else None)
    df.to_parquet(path, index=False)
    if not partial:
        cache_path(market, year, month, True).unlink(missing_ok=True)
    days = (min(nxt, today) - first).days
    log.info(
        "%s %d-%02d%s: %d files (%d expected for %d days), %d binding rows, %d constraints in %.0fs -> %s (%.2f MB)",
        market, year, month, " (partial)" if partial else "", len(docs),
        days * (24 if market == "RT" else 1), days, len(df), df["constraint"].nunique(),
        time.monotonic() - t0, path.name, path.stat().st_size / 1e6,
    )
    return df


def months_range(start: tuple[int, int], today: pd.Timestamp | None = None) -> list[tuple[int, int]]:
    """Every (year, month) from `start` to the month holding yesterday (Central)."""
    today = today if today is not None else central_today()
    last = today - pd.Timedelta(days=1)
    out, (y, m) = [], start
    while (y, m) <= (last.year, last.month):
        out.append((y, m))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def load_range(start: tuple[int, int] = FIRST_MONTH, market: str = "RT", refresh: bool = False) -> pd.DataFrame:
    """Concatenate every month from `start` to yesterday, downloading what is missing."""
    api, parts = None, []
    today = central_today()
    for y, m in months_range(start, today):
        partial = pd.Timestamp(year=y, month=m, day=1) + pd.offsets.MonthBegin(1) > today
        if partial or refresh or not cache_path(market, y, m).exists():
            api = api or _api_client()
        parts.append(fetch_month(y, m, market, refresh, api, today))
    return pd.concat(parts, ignore_index=True)


def read_cached(start: tuple[int, int] = FIRST_MONTH, market: str = "RT") -> pd.DataFrame:
    """Concatenate the cached months (complete or partial) from `start`, without calling the API."""
    parts = []
    for y, m in months_range(start):
        for partial in (False, True):
            path = cache_path(market, y, m, partial)
            if path.exists():
                parts.append(pd.read_parquet(path))
                break
    if not parts:
        raise RuntimeError(f"No cached {market} constraint months from {start[0]}-{start[1]:02d}; run without --summary first")
    return pd.concat(parts, ignore_index=True)


# ---- helpers the next steps use -------------------------------------------------


def binding_hours(rt: pd.DataFrame) -> pd.Series:
    """Hours each constraint was binding: distinct SCED runs with a positive shadow price x 5 minutes.

    A constraint that binds under two contingencies in the same run is counted once.
    """
    runs = rt.groupby("constraint", observed=True)["t_utc"].nunique()
    return (runs * SCED_RUN_MINUTES / 60).rename("binding_hours")


def binding_by_interval(rt: pd.DataFrame, freq: str = "15min") -> pd.DataFrame:
    """Per constraint and settlement interval: `runs` binding (of about 3 SCED runs in 15 minutes) and shadow prices.

    Shadow price is the highest across contingencies in a run, then the mean across the runs in the interval.
    """
    per_run = rt.groupby(["constraint", "t_utc"], observed=True, as_index=False)["shadow_price"].max()
    per_run["interval_start_utc"] = per_run["t_utc"].dt.floor(freq)
    out = per_run.groupby(["constraint", "interval_start_utc"], observed=True, as_index=False).agg(
        runs=("t_utc", "size"), shadow_mean=("shadow_price", "mean"), shadow_max=("shadow_price", "max")
    )
    return out.sort_values(["interval_start_utc", "constraint"]).reset_index(drop=True)


def summarize(rt: pd.DataFrame, top: int = 10, years: tuple[int, ...] = (2025, 2026)) -> str:
    """Plain-text report: rows per month, and the constraints with the most binding hours in each year."""
    local = rt["t_utc"].dt.tz_convert("US/Central")
    lines = ["Binding rows per month (RT, ShadowPrice > 0)", "month    rows  constraints  run-hours"]
    for ym, g in rt.groupby(local.dt.strftime("%Y-%m")):
        lines.append(f"{ym}  {len(g):7d}  {g['constraint'].nunique():5d}  {g['t_utc'].nunique() * SCED_RUN_MINUTES / 60:8.0f}")
    for y in years:
        g = rt[local.dt.year == y]
        if g.empty:
            continue
        hours = binding_hours(g)
        stats = g.groupby("constraint", observed=True)["shadow_price"].agg(["mean", "max"])
        top_names = hours.sort_values(ascending=False).head(top).index
        lines += ["", f"Top {top} constraints by binding hours, {y}", "constraint                      hours  mean $/MWh  max $/MWh"]
        for name in top_names:
            lines.append(f"{name:<30} {hours[name]:7.0f}  {stats.loc[name, 'mean']:10.1f}  {stats.loc[name, 'max']:9.1f}")
    return "\n".join(lines)


def _month(text: str) -> tuple[int, int]:
    y, m = text.split("-")
    return int(y), int(m)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--from", dest="start", type=_month, default=FIRST_MONTH, help="first month, YYYY-MM")
    parser.add_argument("--market", choices=["RT", "DA", "both"], default="both")
    parser.add_argument("--refresh", action="store_true", help="download complete months again")
    parser.add_argument("--summary", action="store_true", help="print the summary from the caches and stop")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    fan.quiet_gridstatus()
    t0 = time.monotonic()
    if not args.summary:
        for market in (["RT", "DA"] if args.market == "both" else [args.market]):
            load_range(args.start, market, args.refresh)
        log.info("Done in %.1f min", (time.monotonic() - t0) / 60)
    print(summarize(read_cached(args.start, "RT")))


if __name__ == "__main__":
    main()
