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


# ---------------------------------------------------------------- ERCOT records (rules 4 to 6)

def ercot(node_subs, units=(), projects=()):
    return {"nodeSubstations": node_subs, "units": list(units), "projects": list(projects)}


def cdr(code, name, county, tech="BA", mw=100.0, inr=None):
    return {"code": code, "name": name, "county": county, "tech": tech, "mw": mw, "inr": inr, "zone": "NORTH", "inService": "2025-06", "from": "cdr"}


def project(inr, name, entity, county, mw, synced="2025-05-01"):
    return {"inr": inr, "name": name, "entity": entity, "county": county, "mw": mw, "poi": None, "energized": synced, "synced": synced, "cod": None}


def test_name_helpers():
    assert brm.tokens("JARVIS BESS U1") == brm.tokens("Jarvis")
    assert brm.tokens("Photon Storage", "Holy ESS") == {"photon", "holy"}
    assert brm.ercot_name("JARVIS BESS U1") == "Jarvis BESS"
    assert brm.ercot_name("ANDROMEDA STORAGE SLF U2") == "Andromeda Storage"
    assert brm.abbreviates("tseca", "Tierra Seca BESS") and brm.abbreviates("tdwlpr", "Tidwell Prairie Storage")
    assert not brm.abbreviates("tseca", "Seca Tierra BESS") and not brm.abbreviates("cast", "Coral Storage")
    subs = {"BRP", "BRP_LOOP", "JAR"}
    assert brm.code_substation("BRP_LOOP_BES1", subs) == "BRP_LOOP" and brm.code_substation("JAR_BES1", subs) == "JAR"
    assert brm.code_substation("XYZ_U1", subs) is None


def test_ercot_substation_names_county_and_links_eia_by_name():
    table = dam([("JRV_ESR1", "JRV_RN", 150), ("JRV_ESR2", "JRV_RN", 150)])  # JRV is too short for the name rule
    rec = ercot({"JRV_RN": ["JRV"]}, [cdr("JRV_BES1", "JARVIS BESS U1", "BRAZORIA", mw=150), cdr("JRV_BES2", "JARVIS BESS U2", "BRAZORIA", mw=150)])
    units = [unit("Jarvis Energy Storage", 300, "Brazoria"), unit("Other Storage", 300, "Harris")]
    out = brm.build(table, {"units": units}, {}, {}, None, rec)
    r = out["resources"][0]
    assert r["unit"] == "Jarvis Energy Storage" and r["matched"] == "ercot" and r["confidence"] == "high"
    assert r["ercotName"] == "Jarvis BESS" and "ercot-cdr" in r["basis"]


def test_ercot_identity_without_eia_unit_takes_queue_owner_and_county():
    table = dam([("HLY_ESR1", "HLY_RN", 200)])
    rec = ercot({"HLY_RN": ["HLY"]}, [cdr("HLY_BES1", "HOLY ESS U1", "HARRIS", mw=200)],
                [project("24INR0001", "Holy ESS", "Holy Storage LLC", "Harris", 205)])
    out = brm.build(table, {"units": [unit("Unrelated BESS", 200, "Harris", owner="Someone Else LLC")]}, {}, {}, None, rec)
    r = out["resources"][0]
    assert r["unit"] is None and r["matched"] is None
    assert (r["name"], r["owner"], r["county"], r["inr"], r["confidence"]) == ("Holy ESS", "Holy Storage LLC", "Harris", "24INR0001", "high")
    assert out["counts"]["named"] == 1 and out["counts"]["matched"] == 0


def test_queue_entity_links_eia_owner_and_ambiguity_is_not_guessed():
    # Jarvis BESS's queue entity is the EIA owner's LLC: linked. Two plants that both fit one EIA unit: neither gets it.
    table = dam([("JAR_ESR1", "JAR_RN", 300), ("AAA_ESR1", "AAA_RN", 10), ("BBB_ESR1", "BBB_RN", 10)])
    rec = ercot({"JAR_RN": ["JAR"], "AAA_RN": ["AAA"], "BBB_RN": ["BBB"]},
                [cdr("JAR_BES1", "JARVIS BESS", "BRAZORIA", mw=300), cdr("AAA_B1", "MAYBERRY BESS", "HIDALGO", mw=10),
                 cdr("BBB_B1", "MAYBERRY II BESS", "HIDALGO", mw=10)],
                [project("1", "Jarvis BESS", "SMT Ironman BESS LLC", "Brazoria", 300), project("2", "Mayberry BESS", "SMT Mission II LLC", "Hidalgo", 10)])
    units = [unit("SMT Ironman Battery Storage Plant", 304, "Brazoria", owner="SMT Ironman BESS LLC"),
             unit("SME Mission II BESS", 10, "Hidalgo", owner="SMT Mission II LLC")]
    by = {r["resource"]: r for r in brm.build(table, {"units": units}, {}, {}, None, rec)["resources"]}
    assert by["JAR_ESR1"]["unit"] == "SMT Ironman Battery Storage Plant" and by["JAR_ESR1"]["basis"][-1] == "eia-ercot-owner"
    assert by["AAA_ESR1"]["unit"] is None and by["BBB_ESR1"]["unit"] is None


def test_brand_word_alone_does_not_link_names():
    # "Regis" is in many EIA names: Regis Moore Field must not take Regis Monte Cristo on that word alone
    table = dam([("MOORE_ESR1", "MOORE_RN", 10)])
    rec = ercot({"MOORE_RN": ["MOORE"]}, [cdr("MOORE_B1", "REGIS MOORE FIELD BESS", "HIDALGO", mw=10)])
    units = [unit(f"Regis Site {c}", 10, "Hidalgo" if c == "A" else "Starr", owner=f"Regis {c} LLC") for c in "ABCDEFG"]
    out = brm.build(table, {"units": units}, {}, {}, None, rec)
    assert out["resources"][0]["unit"] is None and out["resources"][0]["name"] == "Regis Moore Field BESS"


def test_new_plant_without_cdr_row_links_queue_by_abbreviation_with_medium_confidence():
    table = dam([("TSECA_ES_ESR1", "TSECA_ES_RN", 100), ("CAST_ESS_ESR1", "CAST_ESS_RN", 200)])
    rec = ercot({}, [], [project("1", "Tierra Seca BESS", "Tierra Seca BESS LLC", "Val Verde", 101),
                         project("2", "Castle Corral BESS", "Castle Corral LLC", "Mills", 200, synced=None)])
    out = brm.build(table, {"units": [unit("Tierra Seca", 100, "Val Verde", owner="Tierra Seca BESS, LLC")]}, {}, {}, None, rec)
    by = {r["resource"]: r for r in out["resources"]}
    assert by["TSECA_ES_ESR1"]["ercotName"] == "Tierra Seca BESS" and by["TSECA_ES_ESR1"]["confidence"] == "medium"
    assert by["TSECA_ES_ESR1"]["unit"] == "Tierra Seca"
    assert by["CAST_ESS_ESR1"]["name"] is None  # Castle Corral was never commissioned: not this battery


def test_committed_ercot_records_cover_the_map():
    m = json.loads(brm.OUT.read_text())
    c = m["counts"]
    assert c["named"] >= c["matched"] and c["named"] > 0.85 * c["resources"]
    for r in m["resources"]:
        assert (r["name"] is None) == (r["confidence"] is None), r["resource"]
        if r["matched"]:
            assert r["name"] == r["unit"]
