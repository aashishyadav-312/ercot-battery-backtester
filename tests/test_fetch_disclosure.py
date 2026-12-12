"""60-day battery disclosure fetch and normalize (data/fetch_disclosure.py), on tiny synthetic files. No network."""

import io
import logging
import zipfile

import numpy as np
import pandas as pd
import pytest

import data.fetch_disclosure as fd
from data.fetch_ancillary import parse_rt_mcpc

SCED_HEAD = (
    "SCED Time Stamp,Repeated Hour Flag,QSE,DME,Resource Name,Resource Type,Output Schedule,HSL,HDL,LSL,LDL,"
    "Telemetered Resource Status,Base Point,Telemetered Net Output,AS Awards NSPIN,AS Awards RRSFFR,AS Awards RRSPFR,"
    "AS Awards RRSUFR,AS Awards ECRS,AS Awards REGUP,AS Awards REGDN,SCED1 Curve-MW1,SCED1 Curve-Price1"
)
SCED_SOC_HEAD = SCED_HEAD.replace("Base Point,", "State of Charge,Base Point,")


def zip_of(name: str, csv: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(name, csv)
    return buf.getvalue()


def test_sced_sample_three_rows_keeps_batteries_and_sums_rrs():
    csv = "\n".join(
        [
            SCED_HEAD,
            "12/05/2025 00:00:19,N,QA,D1,BAT_ESR1,ESR,0,100,100,-100,-100,ON,-5.5,-4.9,,2,3,0,,10,,0,-250",
            "12/05/2025 00:05:15,N,QA,D1,BAT_ESR1,ESR,0,100,100,-100,-100,ON,20,19.5,1,,,,4,,,0,-250",
            "12/05/2025 00:00:19,N,QB,D2,WIND_G1,WIND,0,100,100,0,0,ON,50,49,,,,,,,,0,-250",
        ]
    )
    df = fd.normalize_sced(csv.encode())
    assert list(df.columns) == fd.SCED_OUT
    assert df["resource"].tolist() == ["BAT_ESR1", "BAT_ESR1"]  # only ESR rows
    assert df["t_utc"].iloc[0] == pd.Timestamp("2025-12-05 06:00:19", tz="UTC")  # CST is UTC-6
    assert df["net_mw"].tolist() == pytest.approx([-4.9, 19.5])
    assert df["as_rrs_mw"].tolist() == pytest.approx([5.0, 0.0])  # fast plus primary frequency response
    assert df["as_regup_mw"].tolist() == pytest.approx([10.0, 0.0])
    assert df["as_nspin_mw"].tolist() == pytest.approx([0.0, 1.0])
    assert df["soc_mwh"].isna().all()  # the column does not exist in early 2026 files
    assert not any("Curve" in c for c in df.columns)


def test_sced_soc_column_and_fall_back_hour():
    csv = "\n".join(
        [
            SCED_SOC_HEAD,
            "11/01/2026 01:30:00,N,QA,D1,BAT_ESR1,ESR,0,100,100,-100,-100,ON,42.5,1,1,1,,,,,,,0,-250",
            "11/01/2026 01:30:00,Y,QA,D1,BAT_ESR1,ESR,0,100,100,-100,-100,ON,40.0,1,1,1,,,,,,,0,-250",
        ]
    )
    df = fd.normalize_sced(csv.encode())
    assert df["soc_mwh"].tolist() == pytest.approx([42.5, 40.0])
    # first 01:30 is CDT (06:30 UTC), the repeated one is CST (07:30 UTC): neither is dropped as a duplicate
    assert df["t_utc"].tolist() == [pd.Timestamp("2026-11-01 06:30", tz="UTC"), pd.Timestamp("2026-11-01 07:30", tz="UTC")]


DAM_HEAD = (
    "Delivery Date,Hour Ending,QSE,DME,Resource Name,Resource Type,QSE submitted Curve-MW1,HSL,LSL,Resource Status,"
    "Awarded Quantity,Settlement Point Name,Energy Settlement Point Price,RegUp Awarded,RegUp MCPC,RegDown Awarded,"
    "RegDown MCPC,RRSPFR Awarded,RRSFFR Awarded,RRSUFR Awarded,RRS MCPC,ECRSSD Awarded,ECRS MCPC,NonSpin Awarded,NonSpin MCPC"
)


def dam_row(date, he, award="", price=30.5, rrspfr="", rrsffr="", rrs_mcpc=""):
    return f"{date},{he},QA,D1,BAT_ESR1,ESR,0,100,-100,ON,{award},BAT_RN,{price},,,,,{rrspfr},{rrsffr},,{rrs_mcpc},,,,"


def test_dam_sample_three_rows_hours_awards_and_prices():
    csv = "\n".join([DAM_HEAD, dam_row("12/06/2025", 1), dam_row("12/06/2025", 2, award=-10, price=25.25),
                     dam_row("12/06/2025", 24, award=10, rrspfr=30, rrsffr=5, rrs_mcpc=4.5)])
    df = fd.normalize_dam(csv.encode())
    assert list(df.columns) == fd.DAM_OUT and len(df) == 3
    assert df["hour_utc"].iloc[0] == pd.Timestamp("2025-12-06 06:00", tz="UTC")  # HE1 starts at local midnight
    assert df["hour_utc"].iloc[2] == pd.Timestamp("2025-12-07 05:00", tz="UTC")
    assert df["energy_award_mw"].tolist() == [0.0, -10.0, 10.0]
    assert df["da_price"].iloc[1] == 25.25  # float64: cents survive
    assert df["settlement_point"].iloc[0] == "BAT_RN"
    assert df["as_rrs_mw"].iloc[2] == 35.0 and df["as_rrs_price"].iloc[2] == 4.5
    assert np.isnan(df["as_regup_price"].iloc[0])  # no award, no price: never zero-filled


def test_dam_hours_on_dst_days():
    spring = fd.normalize_dam("\n".join([DAM_HEAD] + [dam_row("03/08/2026", h) for h in (1, 2, 4, 24)]).encode())
    # HE3 does not exist; HE4 is the hour from 03:00 CDT (08:00 UTC), HE24 ends at midnight CDT (05:00 UTC next day)
    assert spring["hour_utc"].tolist() == [pd.Timestamp(t, tz="UTC") for t in
                                           ("2026-03-08 06:00", "2026-03-08 07:00", "2026-03-08 08:00", "2026-03-09 04:00")]
    fall = fd.normalize_dam("\n".join([DAM_HEAD] + [dam_row("11/01/2026", h) for h in (1, 2, 3, 25)]).encode())
    # fall-back day: hours are counted from midnight, 25 of them
    assert fall["hour_utc"].tolist() == [pd.Timestamp(t, tz="UTC") for t in
                                         ("2026-11-01 05:00", "2026-11-01 06:00", "2026-11-01 07:00", "2026-11-02 05:00")]


def test_month_days_and_completeness():
    assert fd.month_days("sced", "2025-12")[0] == pd.Timestamp("2025-12-05")
    assert fd.month_days("dam", "2025-12")[0] == pd.Timestamp("2025-12-06")
    assert len(fd.month_days("dam", "2026-02")) == 28
    now = pd.Timestamp("2026-12-12 09:00")
    months = fd.complete_months("sced", now)
    assert months[0] == "2025-12" and months[-1] == "2026-09"  # Oct 2026 is not out until Dec 31 + 60 days
    assert fd.complete_months("sced", pd.Timestamp("2026-12-31 09:00"))[-1] == "2026-10"
    days = pd.DatetimeIndex(["2026-02-01", "2026-02-02", "2026-02-04"])
    assert fd.missing_days("dam", "2026-02", days)[:2] == ["2026-02-03", "2026-02-05"]


class FakeApi:
    """Stands in for the archive: three posting days of February 2026, one of them without the ESR file."""


def sced_csv(day: str, net: float) -> str:
    return "\n".join([SCED_HEAD, f"{day} 12:00:00,N,QA,D1,BAT_ESR1,ESR,0,100,100,-100,-100,ON,0,{net},,,,,,,,0,-250"])


def test_fetch_month_resumes_from_cache_skips_other_files_and_allows_small_gaps(tmp_path, monkeypatch, caplog):
    monkeypatch.setattr(fd, "RAW_DIR", tmp_path)
    monkeypatch.setattr(fd, "FIRST_DAY", {"sced": pd.Timestamp("2026-02-01"), "dam": pd.Timestamp("2026-02-01")})
    days = [d for d in pd.date_range("2026-02-01", "2026-02-28") if d != pd.Timestamp("2026-02-10")]
    docs = [(str(i), (d + pd.Timedelta(days=60)).strftime("%Y-%m-%dT05:00:00.000")) for i, d in enumerate(days)]
    docs.append(("x1", "2026-04-02T16:00:00.000"))  # a re-post that holds other files only
    docs.append(("x2", "2026-04-10T05:30:00.000"))  # a re-post of the 2026-02-03 day with a corrected value
    blobs = {str(i): zip_of(f"60d_ESR_Data_in_SCED-{d:%d}.csv", sced_csv(f"{d:%m/%d/%Y}", 1.0)) for i, d in enumerate(days)}
    blobs["x1"] = zip_of("60d_other.csv", "a\n1")
    blobs["x2"] = zip_of("60d_ESR_Data_in_SCED-x.csv", sced_csv("02/03/2026", 2.0))
    calls = []
    monkeypatch.setattr(fd, "list_docs", lambda api, rep, a, b: docs)
    monkeypatch.setattr(fd, "download_docs", lambda api, rep, ids: calls.append(ids) or {i: blobs[i] for i in ids})
    caplog.set_level(logging.WARNING)
    df = fd.fetch_month("sced", "2026-02", api=object())
    assert len(df) == 27  # one row per present day
    assert "2026-02-10" in caplog.text  # the gap is reported
    assert fd.gap_days("sced", "2026-02") == ["2026-02-10"]
    assert df.loc[df["t_utc"] == pd.Timestamp("2026-02-03 18:00", tz="UTC"), "net_mw"].iloc[0] == 2.0  # latest post wins
    n = len(calls)
    again = fd.fetch_month("sced", "2026-02", api=object())  # cached: no download
    assert len(calls) == n and len(again) == 27


def test_fetch_month_raises_when_most_days_are_missing(tmp_path, monkeypatch):
    monkeypatch.setattr(fd, "RAW_DIR", tmp_path)
    monkeypatch.setattr(fd, "FIRST_DAY", {"sced": pd.Timestamp("2026-02-01"), "dam": pd.Timestamp("2026-02-01")})
    monkeypatch.setattr(fd, "list_docs", lambda *a: [("0", "2026-04-02T05:00:00.000")])
    monkeypatch.setattr(fd, "download_docs", lambda api, rep, ids: {"0": zip_of("60d_ESR_Data_in_SCED-a.csv", sced_csv("02/01/2026", 1))})
    with pytest.raises(RuntimeError, match="no rows for 27 operating days"):
        fd.fetch_month("sced", "2026-02", api=object())
    assert not fd.month_path("sced", "2026-02").exists()


def test_rt_mcpc_month_parse_latest_post_wins_and_drops_incomplete_intervals():
    def blob(rows):
        return zip_of("x.csv", "DeliveryDate,DeliveryHour,DeliveryInterval,RepeatedHourFlag,ASType,MCPC\n" + "\n".join(rows))

    full = [f"05/31/2026,24,4,N,{k},{v}" for k, v in dict(ECRS=0.36, NSPIN=1.45, REGDN=0, REGUP=0.68, RRS=0.18).items()]
    repost = ["05/31/2026,24,4,N,RRS,0.50"]
    partial = [f"05/31/2026,24,3,N,{k},1" for k in ("ECRS", "NSPIN")]
    june = [f"06/01/2026,1,1,N,{k},9" for k in ("ECRS", "NSPIN", "REGDN", "REGUP", "RRS")]
    out = parse_rt_mcpc([(blob(full + partial), "2026-06-01T00:02"), (blob(repost), "2026-06-01T00:30"), (blob(june), "2026-06-01T00:17")], "2026-05")
    assert len(out) == 1  # the partial interval is dropped and June is not part of May
    assert out["interval_start_utc"].iloc[0] == pd.Timestamp("2026-06-01 04:45", tz="UTC")
    assert out["RRS"].iloc[0] == 0.5 and out["REGUP"].iloc[0] == 0.68


def test_rt_mcpc_download_skips_a_refused_document(monkeypatch, caplog):
    import requests

    import data.fetch_all_nodes as fan
    import data.fetch_ancillary as fa

    class Resp:
        status_code = 400

    def fake(api, report, ids):
        if "bad" in ids:
            raise requests.exceptions.HTTPError(response=Resp())
        return {i: i.encode() for i in ids}

    monkeypatch.setattr(fan, "download_docs", fake)
    caplog.set_level(logging.WARNING)
    got = fa._download_tolerant(None, "np6-331-cd", ["a", "b", "bad", "c", "d"])
    assert sorted(got) == ["a", "b", "c", "d"] and "bad" in caplog.text
