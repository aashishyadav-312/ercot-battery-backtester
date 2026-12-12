"""ERCOT 60-day battery (ESR) disclosure data, normalized and cached by month.

Two public reports, both fetched through the ERCOT public API archive (the same path as data/fetch_all_nodes.py):

* NP3-965-ER 60-Day SCED Disclosure: one zip per posting day (~48 MB). The file `60d_ESR_Data_in_SCED` holds one row per
  battery per SCED run (about every 5 minutes): telemetered net output (discharge positive), base point, state of charge
  (from late 2026 only) and ancillary service awards. 35-point curve columns are dropped while reading.
* NP3-966-ER 60-Day DAM Disclosure: one zip per posting day (~10 MB). The file `60d_DAM_ESR_Data` holds one row per
  battery per hour: day-ahead energy award, the settlement point, the day-ahead energy price there, and every ancillary
  service award with its clearing price.

ERCOT posts operating day D on day D + 60. Battery (ESR) rows exist from RTC+B go-live (SCED from Dec 5, 2025; DAM from
Dec 6, 2025). Times in the files are Central time; here everything is UTC.

Cache: data/raw/disclosure_sced_{YYYY-MM}.parquet and data/raw/disclosure_dam_{YYYY-MM}.parquet. A month file is written
only once the month is over and published, so an interrupted run resumes at the first missing month. ERCOT's public archive
skips some posting days (ten SCED days from Dec 2025 to Oct 2026, none in DAM); the month is still written, the gap is
logged, and `gap_days(report, month)` lists the operating days with no rows. A month with more than half its days missing
raises. Normalized columns:

  SCED  resource, qse, t_utc, net_mw, base_point_mw, soc_mwh, hsl_mw, lsl_mw,
        as_regup_mw, as_regdn_mw, as_rrs_mw, as_ecrs_mw, as_nspin_mw
  DAM   resource, qse, hour_utc, settlement_point, energy_award_mw, da_price, hsl_mw, lsl_mw,
        as_<product>_mw and as_<product>_price for regup, regdn, rrs, ecrs, nspin

CLI:
    python -m data.fetch_disclosure                    # every complete month, SCED and DAM
    python -m data.fetch_disclosure --month 2026-03 --report dam
    python -m data.fetch_disclosure --max-minutes 9    # stop between months after 9 minutes (resume by re-running)
"""

from __future__ import annotations

import argparse
import io
import logging
import time
import zipfile
from datetime import timedelta

import numpy as np
import pandas as pd

from data.fetch_all_nodes import download_docs, list_docs, quiet_gridstatus
from data.fetch_prices import RAW_DIR, _api_client

log = logging.getLogger(__name__)

REPORTS = {"sced": "np3-965-er", "dam": "np3-966-er"}
FILE_MARK = {"sced": "60d_ESR_Data_in_SCED", "dam": "60d_DAM_ESR_Data"}
LAG_DAYS = 60
# First operating day with battery rows in each report (RTC+B went live Dec 5, 2025).
FIRST_DAY = {"sced": pd.Timestamp("2025-12-05"), "dam": pd.Timestamp("2025-12-06")}
TZ = "US/Central"
PRODUCTS = ("regup", "regdn", "rrs", "ecrs", "nspin")
# Chunk of daily documents downloaded per request (one SCED document is ~48 MB).
CHUNK = {"sced": 1, "dam": 10}

SCED_COLS = {
    "SCED Time Stamp": "stamp",
    "Repeated Hour Flag": "repeat",
    "QSE": "qse",
    "Resource Name": "resource",
    "Resource Type": "rtype",
    "HSL": "hsl_mw",
    "LSL": "lsl_mw",
    "Base Point": "base_point_mw",
    "Telemetered Net Output": "net_mw",
    "State of Charge": "soc_mwh",
    "AS Awards REGUP": "as_regup_mw",
    "AS Awards REGDN": "as_regdn_mw",
    "AS Awards ECRS": "as_ecrs_mw",
    "AS Awards NSPIN": "as_nspin_mw",
    "AS Awards RRSPFR": "rrspfr",
    "AS Awards RRSFFR": "rrsffr",
    "AS Awards RRSUFR": "rrsufr",
}
SCED_OUT = ["resource", "qse", "t_utc", "net_mw", "base_point_mw", "soc_mwh", "hsl_mw", "lsl_mw"] + [
    f"as_{p}_mw" for p in PRODUCTS
]
DAM_COLS = {
    "Delivery Date": "date",
    "Hour Ending": "he",
    "QSE": "qse",
    "Resource Name": "resource",
    "Resource Type": "rtype",
    "HSL": "hsl_mw",
    "LSL": "lsl_mw",
    "Awarded Quantity": "energy_award_mw",
    "Settlement Point Name": "settlement_point",
    "Energy Settlement Point Price": "da_price",
    "RegUp Awarded": "as_regup_mw",
    "RegUp MCPC": "as_regup_price",
    "RegDown Awarded": "as_regdn_mw",
    "RegDown MCPC": "as_regdn_price",
    "RRSPFR Awarded": "rrspfr",
    "RRSFFR Awarded": "rrsffr",
    "RRSUFR Awarded": "rrsufr",
    "RRS MCPC": "as_rrs_price",
    "ECRSSD Awarded": "as_ecrs_mw",
    "ECRS MCPC": "as_ecrs_price",
    "NonSpin Awarded": "as_nspin_mw",
    "NonSpin MCPC": "as_nspin_price",
}
DAM_OUT = (
    ["resource", "qse", "hour_utc", "settlement_point", "energy_award_mw", "da_price", "hsl_mw", "lsl_mw"]
    + [f"as_{p}_mw" for p in PRODUCTS]
    + [f"as_{p}_price" for p in PRODUCTS]
)


def month_path(report: str, month: str):
    return RAW_DIR / f"disclosure_{report}_{month}.parquet"


def month_days(report: str, month: str) -> pd.DatetimeIndex:
    """Operating days that belong to the month and exist in the report (the first month starts at go-live)."""
    first = pd.Timestamp(f"{month}-01")
    days = pd.date_range(first, first + pd.offsets.MonthEnd(0), freq="D")
    return days[days >= FIRST_DAY[report]]


def last_published_day(now: pd.Timestamp | None = None) -> pd.Timestamp:
    """Newest operating day ERCOT has certainly posted: today minus 60 days minus a one-day safety margin (Central)."""
    now = now if now is not None else pd.Timestamp.now(tz=TZ).tz_localize(None)
    return now.normalize() - timedelta(days=LAG_DAYS + 1)


def complete_months(report: str, now: pd.Timestamp | None = None) -> list[str]:
    """Months from go-live whose every operating day is already published."""
    last = last_published_day(now)
    out, m = [], FIRST_DAY[report].to_period("M")
    while m.end_time.normalize() <= last:
        out.append(str(m))
        m += 1
    return out


def gap_days(report: str, month: str) -> list[str]:
    """Operating days of a cached month that the archive never published (read from the cache itself)."""
    df = pd.read_parquet(month_path(report, month), columns=["t_utc" if report == "sced" else "hour_utc"])
    return missing_days(report, month, local_dates(report, df).unique())


def missing_days(report: str, month: str, present: pd.Series | pd.DatetimeIndex) -> list[str]:
    """Operating days of the month with no rows (date strings), for the completeness check."""
    have = set(pd.DatetimeIndex(present).normalize())
    return [str(d.date()) for d in month_days(report, month) if d not in have]


# ---------------------------------------------------------------- normalize


def _csv_from_zip(blob: bytes, mark: str) -> bytes | None:
    """The report file whose name contains `mark`, or None (ERCOT re-posts some days with other files only)."""
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        names = [n for n in z.namelist() if mark in n]
        return z.read(names[0]) if names else None


def _local_to_utc(stamp: pd.Series, repeated: pd.Series) -> pd.Series:
    """Central wall-clock times to UTC. `repeated` is Y for the second pass through the fall-back hour."""
    local = pd.to_datetime(stamp, format="%m/%d/%Y %H:%M:%S")
    is_dst = (repeated.astype(str).str.upper() != "Y").to_numpy()
    return local.dt.tz_localize(TZ, ambiguous=is_dst).dt.tz_convert("UTC")


def _sum_rrs(raw: pd.DataFrame) -> pd.Series:
    """Responsive reserve awards: primary, fast and ultra-fast frequency response share one clearing price."""
    cols = [c for c in ("rrspfr", "rrsffr", "rrsufr") if c in raw]
    if not cols:
        return pd.Series(0.0, index=raw.index)
    return raw[cols].apply(pd.to_numeric, errors="coerce").fillna(0).sum(axis=1)


def normalize_sced(csv: bytes) -> pd.DataFrame:
    """One SCED ESR day to the cache schema. Absent columns (state of charge before late 2026) become NaN."""
    raw = pd.read_csv(io.BytesIO(csv), usecols=lambda c: c in SCED_COLS)
    raw = raw.rename(columns=SCED_COLS)
    raw = raw[raw["rtype"].astype(str).str.upper() == "ESR"]
    out = pd.DataFrame(
        {
            "resource": raw["resource"].astype(str),
            "qse": raw["qse"].astype(str),
            "t_utc": _local_to_utc(raw["stamp"], raw["repeat"]),
        }
    )
    for c in ("net_mw", "base_point_mw", "soc_mwh", "hsl_mw", "lsl_mw"):
        out[c] = pd.to_numeric(raw[c], errors="coerce").astype("float32") if c in raw else np.float32("nan")
    for p in ("regup", "regdn", "ecrs", "nspin"):
        col = f"as_{p}_mw"
        out[col] = pd.to_numeric(raw[col], errors="coerce").fillna(0).astype("float32") if col in raw else np.float32(0)
    out["as_rrs_mw"] = _sum_rrs(raw).astype("float32")
    out = out.sort_values(["resource", "t_utc"]).drop_duplicates(["resource", "t_utc"], keep="last")
    return out[SCED_OUT].reset_index(drop=True)


def _dam_hour_utc(date: pd.Series, he: pd.Series) -> pd.Series:
    """UTC start of each DAM hour. ERCOT numbers hours by wall clock (HE3 is skipped on the spring-forward day), except on
    the fall-back day, which has HE 1 to 25 counted from midnight."""
    day = pd.to_datetime(date, format="%m/%d/%Y")
    hours = pd.to_timedelta(he.to_numpy() - 1, unit="h")
    midnight = day.dt.tz_localize(TZ).dt.tz_convert("UTC")
    wall = (day + hours).dt.tz_localize(TZ, ambiguous=True, nonexistent="shift_forward").dt.tz_convert("UTC")
    elapsed = midnight + hours
    long_day = he.groupby(day.to_numpy()).transform("max") > 24
    return wall.where(~long_day, elapsed)


def normalize_dam(csv: bytes) -> pd.DataFrame:
    """One DAM ESR day to the cache schema. Hour ending h of a delivery day starts h-1 hours after local midnight."""
    raw = pd.read_csv(io.BytesIO(csv), usecols=lambda c: c in DAM_COLS).rename(columns=DAM_COLS)
    raw = raw[raw["rtype"].astype(str).str.upper() == "ESR"]
    out_hour = _dam_hour_utc(raw["date"], pd.to_numeric(raw["he"]))
    out = pd.DataFrame(
        {
            "resource": raw["resource"].astype(str),
            "qse": raw["qse"].astype(str),
            "hour_utc": out_hour,
            "settlement_point": raw["settlement_point"].astype(str),
        }
    )
    for c in ("energy_award_mw", "da_price", "hsl_mw", "lsl_mw"):  # float64: prices times MW must keep their cents
        out[c] = pd.to_numeric(raw[c], errors="coerce")
    out["energy_award_mw"] = out["energy_award_mw"].fillna(0)
    raw["as_rrs_mw"] = _sum_rrs(raw)
    for p in PRODUCTS:
        out[f"as_{p}_mw"] = pd.to_numeric(raw[f"as_{p}_mw"], errors="coerce").fillna(0)
        price = f"as_{p}_price"
        out[price] = pd.to_numeric(raw[price], errors="coerce") if price in raw else np.nan
    out = out.sort_values(["resource", "hour_utc"]).drop_duplicates(["resource", "hour_utc"], keep="last")
    return out[DAM_OUT].reset_index(drop=True)


NORMALIZE = {"sced": normalize_sced, "dam": normalize_dam}


def local_dates(report: str, df: pd.DataFrame) -> pd.Series:
    col = "t_utc" if report == "sced" else "hour_utc"
    return df[col].dt.tz_convert(TZ).dt.tz_localize(None).dt.normalize()


# ---------------------------------------------------------------- fetch


def _post_window(report: str, month: str) -> tuple[pd.Timestamp, pd.Timestamp]:
    days = month_days(report, month)
    return days[0] + timedelta(days=LAG_DAYS), days[-1] + timedelta(days=LAG_DAYS + 1)


def fetch_month(report: str, month: str, refresh: bool = False, api=None) -> pd.DataFrame:
    """One month of normalized battery rows, from the cache or the ERCOT archive. Raises if a day is missing."""
    path = month_path(report, month)
    if path.exists() and not refresh:
        return pd.read_parquet(path)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    api = api or _api_client()
    t0 = time.monotonic()
    docs = list_docs(api, REPORTS[report], *_post_window(report, month))
    docs.sort(key=lambda d: d[1])  # oldest post first, so a re-posted day wins below
    frames = []
    for i in range(0, len(docs), CHUNK[report]):
        part = docs[i : i + CHUNK[report]]
        files = download_docs(api, REPORTS[report], [d for d, _ in part])
        for d, posted in part:
            csv = _csv_from_zip(files[d], FILE_MARK[report])
            if csv is None:
                log.warning("%s: document %s (posted %s) has no %s file; skipped", REPORTS[report], d, posted, FILE_MARK[report])
                continue
            df = NORMALIZE[report](csv)
            df["_posted"] = posted
            frames.append(df)
    if not frames:
        raise RuntimeError(f"No {REPORTS[report]} archive files for {month}")
    key = "t_utc" if report == "sced" else "hour_utc"
    out = pd.concat(frames, ignore_index=True).sort_values("_posted")
    out = out.drop_duplicates(["resource", key], keep="last").drop(columns="_posted")
    dates = local_dates(report, out)
    out = out[(dates >= month_days(report, month)[0]) & (dates <= month_days(report, month)[-1])]
    out = out.sort_values(["resource", key]).reset_index(drop=True)
    gaps = missing_days(report, month, local_dates(report, out).unique())
    if len(gaps) > len(month_days(report, month)) / 2:
        raise RuntimeError(f"{REPORTS[report]} {month}: no rows for {len(gaps)} operating days ({gaps[:5]}...)")
    if gaps:  # ERCOT's public archive skips some posting days (10 SCED days Dec 2025 to Oct 2026); the month stays usable
        log.warning("%s %s: no data for %d operating days: %s", REPORTS[report], month, len(gaps), ", ".join(gaps))
    for c in ("resource", "qse") + (("settlement_point",) if report == "dam" else ()):
        out[c] = out[c].astype("category")
    out.to_parquet(path, index=False)
    log.info(
        "%s %s: %d docs, %d resources, %d rows in %.0fs -> %s (%.1f MB)",
        report, month, len(docs), out["resource"].nunique(), len(out), time.monotonic() - t0, path.name,
        path.stat().st_size / 1e6,
    )
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--report", choices=["sced", "dam", "both"], default="both")
    parser.add_argument("--month", help="YYYY-MM; default every complete month")
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--max-minutes", type=float, default=0, help="stop between months after this long (0 = no limit)")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    quiet_gridstatus()
    t0 = time.monotonic()
    api = None
    for report in ["sced", "dam"] if args.report == "both" else [args.report]:
        for month in [args.month] if args.month else complete_months(report):
            if month_path(report, month).exists() and not args.refresh:
                continue
            if args.max_minutes and time.monotonic() - t0 > args.max_minutes * 60:
                log.info("Time limit reached; re-run to resume at %s %s", report, month)
                return
            api = api or _api_client()
            fetch_month(report, month, args.refresh, api)
    log.info("Done in %.1f min", (time.monotonic() - t0) / 60)


if __name__ == "__main__":
    main()
