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


# ------------------------------------------------------------------ V8 Step 6: the Fleet step

NOW = pd.Timestamp("2026-04-20")  # last published day = 2026-02-18, so complete months are 2025-12 and 2026-01


def _index(tmp_path, months):
    (tmp_path / "fleet").mkdir(exist_ok=True)
    (tmp_path / "fleet" / "index.json").write_text(json.dumps({"months": months, "latest": months[-1] if months else None}))


def test_pending_months_are_the_complete_ones_the_scorecard_lacks(tmp_path):
    assert rl.pending_fleet_months(tmp_path, NOW) == ["2025-12", "2026-01"]
    _index(tmp_path, ["2025-12"])
    assert rl.pending_fleet_months(tmp_path, NOW) == ["2026-01"]
    _index(tmp_path, ["2025-12", "2026-01"])
    assert rl.pending_fleet_months(tmp_path, NOW) == []
    # a month whose last operating day is not yet 60 days old is not complete
    assert rl.pending_fleet_months(tmp_path, pd.Timestamp("2026-04-19")) == []


def _fakes(tmp_path, have=()):
    calls, have = [], set(have)

    def fetch(kind, month):
        calls.append(("fetch", kind, month))
        have.add((kind, month))

    def build(month, out):
        calls.append(("build", month))
        done = rl.fleet_months_done(out)
        _index(out, sorted({*done, month}))

    return calls, dict(fetch=fetch, cached=lambda k, m: (k, m) in have, build=build)


def test_fleet_step_fetches_missing_caches_builds_each_month_and_moves_meta(tmp_path):
    (tmp_path / "meta.json").write_text(json.dumps({"generated": "2026-11-01", "through": {"prices": "2026-04-19", "nodeRuns": "2026-04-01"}}))
    calls, fakes = _fakes(tmp_path, have={("sced", "2025-12"), ("dam", "2025-12"), ("rt", "2025-12")})
    r = rl.refresh_fleet(tmp_path, now=NOW, generated="2026-04-20", **fakes)
    assert calls == [("build", "2025-12"), ("fetch", "sced", "2026-01"), ("fetch", "dam", "2026-01"), ("fetch", "rt", "2026-01"), ("build", "2026-01")]
    assert r["built"] == ["2025-12", "2026-01"] and r["stopped"] is None and r["through"] == "2026-01-31"
    meta = json.loads((tmp_path / "meta.json").read_text())
    assert meta == {"generated": "2026-04-20", "through": {"prices": "2026-04-19", "nodeRuns": "2026-04-01", "fleet": "2026-01-31"}}
    assert "built 2025-12, 2026-01" in rl.fleet_report(r)
    # run again: nothing to do, and nothing is touched
    calls.clear()
    again = rl.refresh_fleet(tmp_path, now=NOW, **fakes)
    assert calls == [] and again["built"] == [] and "up to date" in rl.fleet_report(again)


def test_fleet_step_stops_between_stages_when_time_is_up_and_resumes(tmp_path, monkeypatch):
    calls, fakes = _fakes(tmp_path)
    clock = iter([0.0, 0.0, 0.0, 700.0] + [700.0] * 20)  # t0, then three stages inside 9 minutes, then over
    monkeypatch.setattr(rl.time, "monotonic", lambda: next(clock))
    r = rl.refresh_fleet(tmp_path, max_minutes=9, now=NOW, **fakes)
    assert [c[:2] for c in calls] == [("fetch", "sced"), ("fetch", "dam")] and r["built"] == [] and r["through"] is None
    assert r["stopped"] == "2025-12 rt" and "run the same command again" in rl.fleet_report(r)
    assert not (tmp_path / "meta.json").exists()
    # the next run has the first two caches and carries on
    monkeypatch.undo()
    calls.clear()
    r2 = rl.refresh_fleet(tmp_path, now=NOW, generated="2026-04-20", **{**fakes, "cached": lambda k, m: m == "2025-12" and k != "rt"})
    assert calls[0] == ("fetch", "rt", "2025-12") and r2["built"] == ["2025-12", "2026-01"]


def test_fleet_step_fails_loudly_when_the_build_does_not_list_the_month(tmp_path):
    r = None
    try:
        r = rl.refresh_fleet(tmp_path, now=NOW, fetch=lambda k, m: None, cached=lambda k, m: True, build=lambda m, o: None)
    except RuntimeError as e:
        assert "2025-12" in str(e)
    assert r is None


def test_fleet_step_dry_run_only_lists(tmp_path):
    calls, fakes = _fakes(tmp_path)
    r = rl.refresh_fleet(tmp_path, dry_run=True, now=NOW, **fakes)
    assert calls == [] and r["pending"] == ["2025-12", "2026-01"] and r["dry_run"]
    assert rl.fleet_report(r).startswith("DRY RUN") and not (tmp_path / "meta.json").exists()


def test_fleet_meta_never_moves_back_and_needs_a_listed_month(tmp_path):
    assert rl._write_fleet_meta(tmp_path, "2026-04-20") is None
    (tmp_path / "meta.json").write_text(json.dumps({"generated": "x", "through": {"fleet": "2026-05-31"}}))
    _index(tmp_path, ["2026-02"])
    assert rl._write_fleet_meta(tmp_path, "2026-06-03") == "2026-05-31"


def test_a_plain_run_stays_prices_only(monkeypatch, tmp_path):
    seen = []
    monkeypatch.setattr(rl, "refresh", lambda *a, **k: seen.append("prices") or {"before": None, "after": {"count": 1, "bytes": 1, "through": "x"}, "files_changed": 0, "left_out": {}, "dry_run": False})
    monkeypatch.setattr(rl, "refresh_fleet", lambda *a, **k: seen.append("fleet") or {"pending": [], "built": [], "stopped": None, "through": None, "dry_run": False})
    for argv, want in ((["x"], ["prices"]), (["x", "--fleet"], ["prices", "fleet"]), (["x", "--fleet-only"], ["fleet"])):
        seen.clear()
        monkeypatch.setattr(rl.sys, "argv", argv)
        rl.main()
        assert seen == want


def test_congestion_step_fetches_refreshes_tpit_builds_and_stamps_meta(tmp_path):
    (tmp_path / "meta.json").write_text(json.dumps({"generated": "2026-12-01", "through": {"prices": "2026-12-10"}}))
    seen = []
    built = {"through": "2026-12-12", "built": {2026: {"nodes": 5, "nodesTotal": 6, "through": "2026-12-12"}},
             "projects": {"projects": 3, "element": 1, "constraintsMatched": 2, "constraints": 9}}
    r = rl.refresh_congestion(
        tmp_path, year=2026, generated="2026-12-13",
        fetch=lambda y: seen.append(("fetch", y)), tpit=lambda: seen.append("tpit") or True,
        build=lambda out: seen.append(("build", out)) or built,
    )
    assert seen == [("fetch", 2026), "tpit", ("build", tmp_path)]
    assert r["built"] is built and r["tpit_ok"] is True
    assert json.loads((tmp_path / "meta.json").read_text())["generated"] == "2026-12-13"
    assert "5 of 6 nodes" in rl.congestion_report(r) and "NOT refreshed" not in rl.congestion_report(r)


def test_congestion_step_keeps_going_when_tpit_fails_and_says_so(tmp_path):
    r = rl.refresh_congestion(tmp_path, year=2026, fetch=lambda y: None, tpit=lambda: False,
                              build=lambda out: {"through": "x", "built": {}, "projects": {}})
    assert r["tpit_ok"] is False and "NOT refreshed" in rl.congestion_report(r)


def test_congestion_dry_run_writes_and_fetches_nothing(tmp_path):
    def boom(*a):
        raise AssertionError("must not run")

    r = rl.refresh_congestion(tmp_path, dry_run=True, year=2026, fetch=boom, tpit=boom, build=boom)
    assert r["built"] is None and not list(tmp_path.iterdir()) and "DRY RUN" in rl.congestion_report(r)


def test_congestion_flags_select_the_steps(monkeypatch, tmp_path):
    seen = []
    monkeypatch.setattr(rl, "refresh", lambda *a, **k: seen.append("prices") or {"before": None, "after": {"count": 1, "bytes": 1, "through": "x"}, "files_changed": 0, "left_out": {}, "dry_run": False})
    monkeypatch.setattr(rl, "refresh_congestion", lambda *a, **k: seen.append("congestion") or {"year": 2026, "dry_run": True, "tpit_ok": None, "built": None})
    for argv, want in ((["x", "--congestion"], ["prices", "congestion"]), (["x", "--congestion-only"], ["congestion"])):
        seen.clear()
        monkeypatch.setattr(rl.sys, "argv", argv)
        rl.main()
        assert seen == want


def test_track_step_hands_the_work_to_build_track_and_dry_run_writes_nothing(tmp_path):
    seen = []
    fake = {"today": "2026-12-22", "daily": [2026], "published": {"month": "2027-01", "status": "published"}, "scored": 0,
            "backtest": None, "dry_run": False, "through": "2026-12-21"}
    r = rl.refresh_track(tmp_path, today_="2026-12-22", workers=2, run=lambda out, today, w, dry: seen.append((out, today, w, dry)) or fake)
    assert seen == [(tmp_path, "2026-12-22", 2, False)] and r is fake
    assert "published: 2027-01 (published)" in rl.track_report(r)
    dry = rl.refresh_track(tmp_path, dry_run=True, today_="2026-12-22")
    assert dry["dry_run"] and dry["due"] == "2027-01" and not list(tmp_path.iterdir()) and "DRY RUN" in rl.track_report(dry)


def test_track_flags_select_the_steps(monkeypatch, tmp_path):
    seen = []
    monkeypatch.setattr(rl, "refresh", lambda *a, **k: seen.append("prices") or {"before": None, "after": {"count": 1, "bytes": 1, "through": "x"}, "files_changed": 0, "left_out": {}, "dry_run": False})
    monkeypatch.setattr(rl, "refresh_track", lambda *a, **k: seen.append("track") or {"today": "x", "dry_run": True, "due": None})
    for argv, want in ((["x", "--track"], ["prices", "track"]), (["x", "--track-only"], ["track"])):
        seen.clear()
        monkeypatch.setattr(rl.sys, "argv", argv)
        rl.main()
        assert seen == want
