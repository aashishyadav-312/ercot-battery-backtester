import io
import zipfile
from unittest.mock import MagicMock

import pandas as pd
import pytest

from data import fetch_constraints as fc


def _zip_csv(df: pd.DataFrame) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("doc.csv", df.to_csv(index=False))
    return buf.getvalue()


def _rt_row(ts, name, shadow, cont="BASE CASE", flag="N", frm="AAA", to="BBB", limit=100.0, value=100.0):
    return {
        "SCEDTimeStamp": ts, "RepeatedHourFlag": flag, "ConstraintID": 1, "ConstraintName": name,
        "ContingencyName": cont, "ShadowPrice": shadow, "MaxShadowPrice": 3500, "Limit": limit, "Value": value,
        "ViolatedMW": 0.0, "FromStation": frm, "ToStation": to, "FromStationkV": 138, "ToStationkV": 138,
        "CCTStatus": "COMP",
    }


def _rt_file(rows):
    return _zip_csv(pd.DataFrame(rows))


def test_parse_rt_keeps_only_binding_rows_and_converts_central_to_utc():
    blob = _rt_file([
        _rt_row("03/10/2025 00:00:11", "WESTEX", 55.5, frm="", to=""),
        _rt_row("03/10/2025 00:00:11", "HARGRO_TWINBU1_1", 0.0, "MTWECE25", frm="TWINBU", to="HARGROVE"),
        _rt_row("03/10/2025 00:05:12", "HARGRO_TWINBU1_1", 12.0, "MTWECE25", frm="TWINBU", to="HARGROVE", limit=150.1, value=150.1),
    ])
    df = fc.parse_rt([(blob, "2025-03-10T00:10:00")], 2025, 3)
    assert list(df.columns) == fc.COLUMNS
    assert df["shadow_price"].gt(0).all() and len(df) == 2  # the 0 row is not binding
    west = df[df["constraint"] == "WESTEX"].iloc[0]
    # DST began Mar 9 2025, so 00:00 CDT on Mar 10 is 05:00 UTC
    assert west["t_utc"] == pd.Timestamp("2025-03-10 05:00:11", tz="UTC")
    assert west["monitored"] == "" and west["from_station"] == ""
    hg = df[df["constraint"] == "HARGRO_TWINBU1_1"].iloc[0]
    assert hg["monitored"] == "TWINBU_HARGROVE" and hg["contingency"] == "MTWECE25"
    assert (hg["limit"], hg["flow"], hg["from_kv"]) == (150.1, 150.1, 138.0)


def test_parse_rt_month_filter_latest_repost_wins_and_before_cutoff():
    ts = "03/10/2025 01:00:00"
    blobs = [
        (_rt_file([_rt_row(ts, "A", 10.0), _rt_row("02/28/2025 23:55:00", "A", 99.0)]), "2025-03-10T01:05:00"),
        (_rt_file([_rt_row(ts, "A", 11.0)]), "2025-03-10T02:05:00"),  # re-post of the same run
        (_rt_file([_rt_row("03/12/2025 00:00:00", "A", 5.0)]), "2025-03-12T00:05:00"),
    ]
    df = fc.parse_rt(blobs, 2025, 3)
    assert df.sort_values("t_utc")["shadow_price"].tolist() == [11.0, 5.0]
    cut = fc.parse_rt(blobs, 2025, 3, before=pd.Timestamp("2025-03-11"))
    assert cut["shadow_price"].tolist() == [11.0]


def test_parse_rt_fall_back_hour_is_not_collapsed():
    # Nov 2 2025: 01:30 happens twice; the second pass is flagged RepeatedHourFlag=Y.
    blob = _rt_file([
        _rt_row("11/02/2025 01:30:00", "A", 1.0, flag="N"),
        _rt_row("11/02/2025 01:30:00", "A", 2.0, flag="Y"),
    ])
    df = fc.parse_rt([(blob, "2025-11-02T02:05:00")], 2025, 11).sort_values("t_utc")
    assert df["t_utc"].tolist() == [pd.Timestamp("2025-11-02 06:30", tz="UTC"), pd.Timestamp("2025-11-02 07:30", tz="UTC")]
    assert df["shadow_price"].tolist() == [1.0, 2.0]


def _da_file(date, hours, name="NELRIO", price=3.0, dst="N"):
    rows = [
        {
            "DeliveryDate": date, "HourEnding": f"{h:02d}:00", "ConstraintID": 1, "ConstraintName": name,
            "ContingencyName": "BASE CASE", "ConstraintLimit": 931, "ConstraintValue": 931, "ViolationAmount": 0,
            "ShadowPrice": price, "FromStation": " ", "ToStation": None, "FromStationkV": 0.0, "ToStationkV": 0.0,
            "DeliveryTime": f" {date} {h:02d}:00:00", "DSTFlag": dst,
        }
        for h in hours
    ]
    return _zip_csv(pd.DataFrame(rows))


def test_parse_da_hour_start_and_binding_only():
    blobs = [(_da_file("01/10/2025", [1, 2]), "2025-01-09T12:35:00"), (_da_file("01/10/2025", [3], price=0.0), "2025-01-09T12:36:00")]
    df = fc.parse_da(blobs, 2025, 1)
    assert list(df.columns) == fc.COLUMNS and len(df) == 2
    # hour ending 01:00 on Jan 10 (CST) starts at 06:00 UTC
    assert df["t_utc"].iloc[0] == pd.Timestamp("2025-01-10 06:00", tz="UTC")
    assert df["monitored"].iloc[0] == "" and df["from_station"].iloc[0] == ""
    assert fc.parse_da([(_da_file("01/10/2025", [1]), "x")], 2025, 2).empty


def test_binding_hours_counts_distinct_runs_once_across_contingencies():
    t = pd.to_datetime(["2025-01-01 06:00", "2025-01-01 06:00", "2025-01-01 06:05"], utc=True)
    rt = pd.DataFrame({"constraint": pd.Categorical(["A", "A", "A"]), "t_utc": t, "shadow_price": [1.0, 4.0, 2.0]})
    assert fc.binding_hours(rt)["A"] == pytest.approx(2 * 5 / 60)


def test_binding_by_interval_takes_max_across_contingencies_then_mean_over_runs():
    t = pd.to_datetime(["2025-01-01 06:00", "2025-01-01 06:00", "2025-01-01 06:05", "2025-01-01 06:20"], utc=True)
    rt = pd.DataFrame({"constraint": pd.Categorical(["A"] * 4), "t_utc": t, "shadow_price": [1.0, 4.0, 2.0, 7.0]})
    out = fc.binding_by_interval(rt)
    assert out["interval_start_utc"].tolist() == [pd.Timestamp("2025-01-01 06:00", tz="UTC"), pd.Timestamp("2025-01-01 06:15", tz="UTC")]
    assert out["runs"].tolist() == [2, 1]
    assert out["shadow_mean"].tolist() == [3.0, 7.0]  # mean of (max 4.0, 2.0)
    assert out["shadow_max"].tolist() == [4.0, 7.0]


def test_months_range_and_post_windows():
    today = pd.Timestamp("2026-12-13")
    months = fc.months_range((2026, 10), today)
    assert months == [(2026, 10), (2026, 11), (2026, 12)]
    assert fc.months_range((2026, 12), pd.Timestamp("2026-12-01")) == []  # no complete day yet
    first, last = fc._post_window("RT", 2025, 12)
    assert first == pd.Timestamp("2025-12-01") and last == pd.Timestamp("2026-01-01 02:00")
    first, last = fc._post_window("DA", 2025, 12)
    assert first == pd.Timestamp("2025-11-29") and last == pd.Timestamp("2026-01-01")


def test_fetch_month_caches_complete_month_and_rebuilds_partial(tmp_path, monkeypatch):
    monkeypatch.setattr(fc, "RAW_DIR", tmp_path)
    blob = _rt_file([_rt_row("03/10/2025 01:00:00", "A", 10.0), _rt_row("03/20/2025 01:00:00", "A", 5.0)])
    monkeypatch.setattr(fc.fan, "list_docs", lambda api, report, a, b: [("d1", "2025-03-10T01:05:00")])
    calls = []
    monkeypatch.setattr(fc.fan, "download_docs", lambda api, report, ids: calls.append(ids) or {"d1": blob})
    api = MagicMock()

    done = fc.fetch_month(2025, 3, "RT", api=api, today=pd.Timestamp("2025-06-01"))
    assert len(done) == 2 and fc.cache_path("RT", 2025, 3).exists()
    again = fc.fetch_month(2025, 3, "RT", api=api, today=pd.Timestamp("2025-06-01"))
    assert len(calls) == 1 and len(again) == 2  # second call read the cache

    # the month still running: days before today only, kept as .partial, rebuilt every time
    part = fc.fetch_month(2025, 3, "RT", refresh=True, api=api, today=pd.Timestamp("2025-03-15"))
    assert len(part) == 1
    assert fc.cache_path("RT", 2025, 3).exists()
    fc.cache_path("RT", 2025, 3).unlink()
    p = fc.fetch_month(2025, 3, "RT", api=api, today=pd.Timestamp("2025-03-15"))
    assert len(p) == 1 and fc.cache_path("RT", 2025, 3, partial=True).exists()
    assert len(calls) == 3
    with pytest.raises(ValueError):
        fc.fetch_month(2025, 3, "RT", api=api, today=pd.Timestamp("2025-03-01"))


def test_summarize_lists_months_and_top_constraints():
    t = pd.to_datetime(["2025-02-01 12:00", "2025-02-01 12:05", "2025-03-01 12:00"], utc=True)
    rt = pd.DataFrame({
        "constraint": pd.Categorical(["WESTEX", "WESTEX", "NE_LOB"]), "t_utc": t, "shadow_price": [10.0, 30.0, 5.0],
    })
    text = fc.summarize(rt, top=2, years=(2025,))
    assert "2025-02" in text and "2025-03" in text
    lines = text.splitlines()
    assert lines[lines.index("Top 2 constraints by binding hours, 2025") + 2].startswith("WESTEX")
