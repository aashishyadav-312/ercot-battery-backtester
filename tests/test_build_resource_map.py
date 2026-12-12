"""Resource to settlement point and EIA unit mapping (scripts/build_resource_map.py). Synthetic inputs, no network."""

import json

import pandas as pd
import pytest

from scripts import build_resource_map as brm


def unit(name, mw, county="Harris", owner="Owner LLC", status="operating"):
    return {"name": name, "owner": owner, "county": county, "lat": 30.0, "lon": -95.0, "mw": mw, "mwh": mw * 2,
            "status": status, "online": "2025-01", "source": "eia860m"}


def dam(rows):
    t = pd.Timestamp("2026-01-01 06:00", tz="UTC")
    return pd.DataFrame([{"resource": r, "qse": "QA", "hour_utc": t, "settlement_point": n, "hsl_mw": mw} for r, n, mw in rows])


def test_stems_and_name_score():
    assert brm.stem("ANOL_ESS_ESR1") == "anol"
    assert brm.stem("BAY_CITY_ESR1") == "baycity"
    assert brm.stem("SGAL_BES_ESR2") == "sgal"
    assert brm.node_stem("RN_QTUM_SLR") == "qtum_slr".replace("_", "")
    assert brm.node_stem("ANOL_ESS_RN") == "anol"
    assert brm.name_score("anol", "Anole Energy Storage") == 2  # the start of a word
    assert brm.name_score("ebny", "Ebony Energy Storage") == 1  # the word with its vowels dropped
    assert brm.name_score("cast", "Callisto I Energy Center") == 0  # consonants skipped: not a match
    assert brm.name_score("ab", "Abel Storage") == 0  # too short


def test_match_is_one_to_one_and_ties_stay_unmatched():
    units = [unit("Anole Energy Storage", 240), unit("Bocanova Energy Storage", 150), unit("Bocanova Energy Storage II", 150)]
    table = dam([("ANOL_ESS_ESR1", "ANOL_ESS_RN", 240), ("BCNV_ESS_ESR1", "BCNV_RN", 150)])
    out = brm.build(table, {"units": units}, {}, {})
    by = {r["resource"]: r for r in out["resources"]}
    assert by["ANOL_ESS_ESR1"]["unit"] == "Anole Energy Storage" and by["ANOL_ESS_ESR1"]["matched"] == "auto"
    assert by["ANOL_ESS_ESR1"]["mwh"] == 480
    assert by["BCNV_ESS_ESR1"]["unit"] is None  # two equally good candidates: not guessed
    assert out["counts"]["matched"] == 1 and out["counts"]["resources"] == 2


def test_capacity_must_agree_within_a_factor_of_two():
    table = dam([("ANOL_ESS_ESR1", "ANOL_ESS_RN", 50)])
    out = brm.build(table, {"units": [unit("Anole Energy Storage", 240)]}, {}, {})
    assert out["resources"][0]["unit"] is None


def test_plant_capacity_is_the_sum_of_its_resources():
    table = dam([("DAN_ESR1", "DAN_ALL", 75), ("DAN_ESR2", "DAN_ALL", 75)])
    out = brm.build(table, {"units": [unit("Danish Fields Storage", 150)]}, {}, {})
    assert {r["unit"] for r in out["resources"]} == {"Danish Fields Storage"}


def test_override_node_and_drop():
    table = dam([("JAG_SLR_ESR1", "JAG_SLR_RN", 150), ("JAG_SLR_ESR2", "JAG_SLR_RN", 150), ("TEST_ESR1", "TEST_RN", 10)])
    assets = {"units": [unit("PP Jaguar BESS LLC", 300, "McLennan")]}
    ov = {"match": {r: {"unit": "PP Jaguar BESS LLC", "source": "x"} for r in ("JAG_SLR_ESR1", "JAG_SLR_ESR2")},
          "node": {"TEST_ESR1": {"node": "TEST_ALL", "source": "x"}}, "drop": {"GONE_ESR1": "not a grid battery"}}
    out = brm.build(pd.concat([table, dam([("GONE_ESR1", "GONE_RN", 5)])]), assets, {}, ov)
    by = {r["resource"]: r for r in out["resources"]}
    assert by["JAG_SLR_ESR1"]["matched"] == "override" and by["JAG_SLR_ESR1"]["unit"] == "PP Jaguar BESS LLC"
    assert by["TEST_ESR1"]["node"] == "TEST_ALL" and by["TEST_ESR1"]["matched"] is None
    assert "GONE_ESR1" not in by
    assert out["counts"]["override"] == 2


def test_override_naming_an_unknown_unit_fails_loudly():
    table = dam([("X_ESR1", "X_RN", 10)])
    with pytest.raises(SystemExit, match="unknown EIA unit"):
        brm.build(table, {"units": []}, {}, {"match": {"X_ESR1": {"unit": "Nope", "source": "x"}}})


def test_most_common_node_wins_and_output_is_deterministic():
    t = pd.Timestamp("2026-01-01 06:00", tz="UTC")
    rows = [{"resource": "APPLE_ESR1", "qse": "QA", "hour_utc": t + pd.Timedelta(hours=h), "settlement_point": n, "hsl_mw": 10}
            for h, n in [(0, "APPLE_ESR_RN"), (1, "APPLE_ESR_RN"), (2, "APPLE_RN")]]
    a = brm.build(pd.DataFrame(rows), {"units": []}, {}, {})
    b = brm.build(pd.DataFrame(rows[::-1]), {"units": []}, {}, {})
    assert a["resources"][0]["node"] == "APPLE_ESR_RN"
    assert json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def test_committed_overrides_are_sourced():
    ov = json.loads(brm.OVERRIDES.read_text())
    assert ov["match"], "expected hand overrides"
    for res, o in ov["match"].items():
        assert o["unit"] and len(o["source"]) > 20, res


def test_sced_stats_feed_unmatched_resources(tmp_path):
    f = tmp_path / "disclosure_sced_2026-01.parquet"
    pd.DataFrame({"resource": ["A_ESR1", "A_ESR1", "B_ESR1"], "net_mw": [5.0, 48.5, 9.0], "soc_mwh": [float("nan"), 90.0, float("nan")]}).to_parquet(f)
    st = brm.sced_stats(str(tmp_path / "disclosure_sced_*.parquet"))
    assert st == {"A_ESR1": {"maxDischargeMw": 48.5, "socMaxMwh": 90.0}, "B_ESR1": {"maxDischargeMw": 9.0, "socMaxMwh": None}}
    out = brm.build(dam([("A_ESR1", "A_RN", 50)]), {"units": []}, {}, {}, st)
    assert out["resources"][0]["socMaxMwh"] == 90.0 and out["resources"][0]["maxDischargeMw"] == 48.5
