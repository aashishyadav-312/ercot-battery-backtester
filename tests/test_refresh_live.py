"""scripts/refresh_live.py on a tiny synthetic cache (V7 Step 1): dry run, real run, merge, meta, v6 copy."""

import json

import numpy as np
import pandas as pd

from scripts import refresh_live as rl

START = {y: pd.Timestamp(f"{y}-01-01", tz="US/Central").tz_convert("UTC") for y in (2023, 2025)}


def _frames(year: int, days: int, bump: float = 0.0):
    """Four locations, `days` days. bump moves the node's high prices so a re-run changes its bytes."""
    day = np.full(96, 50.0)
    day[:8], day[40:48] = -10.0, 110.0 + bump
    rt, da = [], []
    for code, typ in [("NODE_A", "RN"), ("HB_WEST", "HU"), ("LZ_NORTH", "LZ"), ("GEN_PCCRN", "PCCRN")]:
        p = np.tile(day if code == "NODE_A" else np.full(96, 40.0), days)
        t = pd.date_range(START[year], periods=len(p), freq="15min")
        rt.append(pd.DataFrame({"interval_start_utc": t, "location": code, "location_type": typ, "price": p}))
        q = p[::4]
        th = pd.date_range(START[year], periods=len(q), freq="1h")
        da.append(pd.DataFrame({"interval_start_utc": th, "location": code, "location_type": None, "price": q}))
    return pd.concat(rt, ignore_index=True), pd.concat(da, ignore_index=True)


def _run(tmp_path, year=2025, days=3, bump=0.0, **kw):
    kw.setdefault("v6_out", None)
    kw.setdefault("current_year", 2026)
    kw.setdefault("generated", "2026-12-12")
    kw.setdefault("zones", {"NODE_A": "LZ_NORTH"})
    return rl.refresh(year, tmp_path, load=lambda y, partial: _frames(y, days, bump), **kw)


def test_real_run_writes_files_index_and_meta_and_keeps_other_meta_keys(tmp_path):
    (tmp_path / "meta.json").write_text(json.dumps({"generated": "2026-11-01", "through": {"prices": "2025-01-01", "nodeRuns": "2026-10-31"}}))
    r = _run(tmp_path)
    assert r["before"] is None and r["after"]["count"] == 3 and r["after"]["through"] == "2025-01-03"
    assert sorted(p.name for p in (tmp_path / "prices/nodes/2025").glob("*.ebp")) == ["HB_WEST.ebp", "LZ_NORTH.ebp", "NODE_A.ebp"]
    meta = json.loads((tmp_path / "meta.json").read_text())
    assert meta["generated"] == "2026-12-12"
    assert meta["through"] == {"prices": "2025-01-03", "nodeRuns": "2026-10-31"}
    assert "new year" in rl.report(2025, r)


def test_second_run_with_same_data_reports_no_change_and_same_bytes(tmp_path):
    _run(tmp_path)
    first = (tmp_path / "prices/nodes/2025/NODE_A.ebp").read_bytes(), (tmp_path / "prices/nodes/index.json").read_bytes()
    r = _run(tmp_path)
    assert r["files_changed"] == 0 and "no change" in rl.report(2025, r)
    assert first == ((tmp_path / "prices/nodes/2025/NODE_A.ebp").read_bytes(), (tmp_path / "prices/nodes/index.json").read_bytes())


def test_new_days_extend_the_year_and_change_files(tmp_path):
    _run(tmp_path, days=3)
    r = _run(tmp_path, days=5, bump=5.0, generated="2026-12-13")
    assert r["before"]["through"] == "2025-01-03" and r["after"]["through"] == "2025-01-05"
    assert r["files_changed"] == 3
    assert json.loads((tmp_path / "meta.json").read_text())["generated"] == "2026-12-13"


def test_dry_run_computes_the_change_and_writes_nothing(tmp_path):
    _run(tmp_path, days=3)
    snapshot = {p: p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()}
    r = _run(tmp_path, days=5, dry_run=True)
    assert r["dry_run"] and r["after"]["through"] == "2025-01-05" and r["files_changed"] == 3
    assert "DRY RUN" in rl.report(2025, r)
    assert {p: p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()} == snapshot


def test_dry_run_on_an_empty_folder_creates_nothing(tmp_path):
    out = tmp_path / "live"
    r = _run(out, dry_run=True)
    assert r["before"] is None and r["after"]["count"] == 3
    assert not out.exists() or not any(out.rglob("*"))


def test_index_keeps_other_years_and_meta_through_never_moves_back(tmp_path):
    _run(tmp_path, year=2025, days=3)
    _run(tmp_path, year=2023, days=2)
    years = json.loads((tmp_path / "prices/nodes/index.json").read_text())["years"]
    assert list(years) == ["2023", "2025"] and years["2025"]["through"] == "2025-01-03" and years["2023"]["through"] == "2023-01-02"
    assert json.loads((tmp_path / "meta.json").read_text())["through"]["prices"] == "2025-01-03"
    assert (tmp_path / "prices/nodes/2023/HB_WEST.ebp").exists()  # 2022-23 hubs export like any other year


def test_v6_worktree_is_refreshed_too_but_only_for_the_current_year(tmp_path):
    v6 = tmp_path / "v6"
    (v6 / "nodes").mkdir(parents=True)
    _run(tmp_path / "live", year=2025, v6_out=v6, current_year=2026)
    assert not (v6 / "nodes" / "2025").exists()
    _run(tmp_path / "live", year=2025, v6_out=v6, current_year=2025)
    assert (v6 / "nodes" / "2025" / "NODE_A.ebp").exists()
    assert json.loads((v6 / "nodes" / "index.json").read_text())["years"]["2025"]["count"] == 3
