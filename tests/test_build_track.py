"""scripts.build_track on tiny synthetic inputs: daily solve, publish once, score, backtest, weekly step."""

import json
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from data import price_files
from model import track as T
from scripts import build_track as bt


def _frame(year, freq, periods, code, seed):
    start = pd.Timestamp(f"{year}-01-01", tz="US/Central").tz_convert("UTC")
    t = pd.date_range(start, periods=periods, freq=freq)
    rng = np.random.default_rng(seed)
    hour = t.tz_convert("US/Central").hour.to_numpy()
    price = 30 + 40 * np.sin((hour - 6) / 24 * 2 * np.pi) + rng.normal(0, 5, len(t))
    return pd.DataFrame({"interval_start_utc": t, "location": code, "location_type": "RN", "price": price.round(2)})


def _prices(tmp_path, days=5, through_day=None):
    out = tmp_path / "live"
    root = out / "prices" / "nodes"
    rt, da = _frame(2025, "15min", 96 * days, "HB_NORTH", 1), _frame(2025, "1h", 24 * days, "HB_NORTH", 2)
    price_files.write(root / "2025" / "HB_NORTH.ebp", "HB_NORTH", 2025, rt, da)
    through = f"2025-01-{through_day or days:02d}"
    (root / "index.json").write_text(json.dumps({"years": {"2025": {"through": through, "count": 1, "locations": [{"code": "HB_NORTH", "kind": "hub"}]}}}))
    return out


def test_daily_hub_revenue_is_written_deterministically_and_only_when_prices_move(tmp_path):
    out = _prices(tmp_path)
    assert bt.build_daily(out, workers=1, generated="2026-12-13") == [2025]
    path = out / "track" / "daily_2025.json"
    first = path.read_text()
    d = json.loads(first)
    assert d["asOf"] == "2025-01-05" and d["days"] == 365 and list(d["hubs"]) == ["HB_NORTH"]
    pf = d["hubs"]["HB_NORTH"]["2"]["pf"]
    assert len(pf) == 365 and all(v is not None for v in pf[:5]) and all(v is None for v in pf[5:])
    assert set(d["hubs"]["HB_NORTH"]) == {"1", "2", "4"}
    # the same inputs, the same bytes; and no work when the price file's through date did not move
    assert bt.build_daily(out, workers=1, generated="2026-12-13") == []
    assert bt.build_daily(out, workers=1, force=True, generated="2026-12-13") == [2025]
    assert path.read_text() == first
    # the daily numbers are the daily LP's, per kW
    from model.run_year import run_year
    from scripts.run_all_nodes import _price_file

    rt, _ = _price_file(str(out / "prices" / "nodes" / "2025" / "HB_NORTH.ebp"))
    day = run_year("HB_NORTH", 2025, 100.0, 2.0, 0.85, 10.0, prices=rt)["daily"]
    assert pf[0] == pytest.approx(day["revenue"].iloc[0] / 1e5, abs=1e-4)
    # prices moved: the year is solved again
    (out / "prices" / "nodes" / "index.json").write_text(json.dumps({"years": {"2025": {"through": "2025-01-04", "count": 1, "locations": [{"code": "HB_NORTH", "kind": "hub"}]}}}))
    assert bt.build_daily(out, workers=1, generated="2026-12-13") == [2025]


def _write_daily(out, year, through, value):
    """A daily file for one hub with `value(date)` on every day through `through` (written by hand: no solving)."""
    days = [(date(year, 1, 1) + timedelta(days=i)).isoformat() for i in range(366 if year % 4 == 0 else 365)]
    vals = [round(float(value(date.fromisoformat(d))), 4) if d <= through else None for d in days]
    doc = {"year": year, "asOf": through, "start": days[0], "days": len(days),
           "hubs": {"HB_NORTH": {str(h): {"pf": vals, "plan": [None if v is None else round(v / 2, 4) for v in vals]} for h in (1, 2, 4)}}}
    p = out / "track" / f"daily_{year}.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(doc))
    return doc


def _live(tmp_path, through="2026-12-10"):
    """Three past years of made-up daily revenue plus 2026 up to `through`, with a matching price index."""
    out = tmp_path / "live"
    years = {}
    for y in (2023, 2024, 2025, 2026):
        t = through if y == 2026 else f"{y}-12-31"
        _write_daily(out, y, t, lambda d: 1.0 + (d.toordinal() % 7) / 10)
        years[str(y)] = {"through": t, "count": 1, "locations": [{"code": "HB_NORTH", "kind": "hub"}]}
    idx = out / "prices" / "nodes"
    idx.mkdir(parents=True)
    (idx / "index.json").write_text(json.dumps({"years": years}))
    (out / "meta.json").write_text(json.dumps({"generated": "2026-12-10", "through": {"prices": through}}))
    return out


def test_publish_refuses_a_month_that_has_begun_and_never_changes_a_published_file(tmp_path):
    out = _live(tmp_path)
    series, through = bt.load_series(out)
    with pytest.raises(SystemExit, match="before the month begins"):
        bt.publish(out, series, "2026-12", "2026-12-13", through)
    assert bt.publish(out, series, "2027-01", "2026-12-13", through) == "published"
    path = out / "track" / "2027-01.json"
    first = path.read_text()
    doc = json.loads(first)
    assert doc["month"] == "2027-01" and doc["published"] == "2026-12-13" and doc["method"]["seed"] == 202701
    assert doc["method"]["years"] == [2023, 2024, 2025, 2026]
    cell = doc["hubs"]["HB_NORTH"]["2"]["pf"]
    assert len(cell) == 3 and cell[0] <= cell[1] <= cell[2]
    assert bt.publish(out, series, "2027-01", "2026-12-13", through) == "kept"  # same bytes: nothing to do
    with pytest.raises(SystemExit, match="never rewritten"):
        bt.publish(out, series, "2027-01", "2026-12-14", through)
    assert path.read_text() == first


def test_rebuild_from_the_same_history_is_byte_identical_even_after_newer_data_arrives(tmp_path):
    out = _live(tmp_path)
    series, through = bt.load_series(out)
    bt.publish(out, series, "2027-01", "2026-12-13", through)
    published = (out / "track" / "2027-01.json").read_text()
    # three weeks later, newer days are on file; the published range only used days before the month it covers
    _write_daily(out, 2026, "2026-12-31", lambda d: 99.0 if d >= date(2026, 12, 11) else 1.0 + (d.toordinal() % 7) / 10)
    series2, _ = bt.load_series(out)
    again = json.dumps(bt.published_doc(series2, "2027-01", "2026-12-13", through), separators=(",", ":"))
    assert again == published


def test_score_pending_scores_a_finished_month_once_and_marks_late_ones(tmp_path):
    out = _live(tmp_path)
    series, through = bt.load_series(out)
    bt.publish(out, series, "2027-01", "2026-12-13", through)
    # 2027 January arrives later: three days short of complete first
    _write_daily(out, 2027, "2027-01-31", lambda d: 1.5)
    series, through = bt.load_series(out)
    assert through == "2027-01-31"
    assert bt.score_pending(out, series, through, "2027-02-02", "2027-02-02") == 6  # 1 hub x 3 durations x 2 strategies
    scores = json.loads((out / "track" / "scores.json").read_text())
    row = [r for r in scores["scores"] if r["dur"] == 2 and r["strategy"] == "pf"][0]
    assert row["month"] == "2027-01" and row["actual"] == 46.5 and row["late"] is False and row["daysSolved"] == 31
    assert row["inside"] == (row["range"][0] <= 46.5 <= row["range"][2])
    assert scores["summary"]["overall"]["n"] == 6
    before = (out / "track" / "scores.json").read_text()
    assert bt.score_pending(out, series, through, "2027-02-09", "2027-02-09") == 0  # a score is never redone
    assert (out / "track" / "scores.json").read_text() == before
    # scored a month later than it ended: marked late
    out2 = _live(tmp_path / "b")
    s2, t2 = bt.load_series(out2)
    bt.publish(out2, s2, "2027-01", "2026-12-13", t2)
    _write_daily(out2, 2027, "2027-01-31", lambda d: 1.5)
    s2, t2 = bt.load_series(out2)
    bt.score_pending(out2, s2, t2, "2027-03-01", "2027-03-01")
    assert all(r["late"] for r in json.loads((out2 / "track" / "scores.json").read_text())["scores"])


def test_a_month_that_is_not_over_or_not_complete_is_not_scored(tmp_path):
    out = _live(tmp_path)
    series, through = bt.load_series(out)
    bt.publish(out, series, "2027-01", "2026-12-13", through)
    _write_daily(out, 2027, "2027-01-20", lambda d: 1.5)  # only 20 of 31 days
    series, through = bt.load_series(out)
    assert bt.score_pending(out, series, through, "2027-01-21", "2027-01-21") == 0
    assert json.loads((out / "track" / "scores.json").read_text())["scores"] == []


def test_backtest_uses_only_days_before_each_month(tmp_path):
    out = _live(tmp_path)
    series, through = bt.load_series(out)
    summary = bt.build_backtest(out, series, through, "2026-12-13")
    doc = json.loads((out / "track" / "backtest.json").read_text())
    assert doc["label"].startswith("Backtest") and doc["months"][0] == "2025-01" and doc["months"][-1] == "2026-11"
    assert summary["overall"]["n"] == len(doc["cells"]) == 23 * 6
    # change every day of 2026 to a wild value: ranges of 2026 months must not move, only the actuals do
    wild = {k: {d: (777.0 if d >= "2026-01-01" else x) for d, x in v.items()} for k, v in series.items()}
    bt.build_backtest(out, wild, through, "2026-12-13")
    doc2 = json.loads((out / "track" / "backtest.json").read_text())
    r1 = {(c["month"], c["dur"], c["strategy"]): c["range"] for c in doc["cells"] if c["month"] >= "2026-01"}
    r2 = {(c["month"], c["dur"], c["strategy"]): c["range"] for c in doc2["cells"] if c["month"] >= "2026-01"}
    assert r1 == r2 and len(r1) == 11 * 6  # every 2026 month: only days before it were used, so the wild 2026 days changed nothing
    assert all(c["actual"] != 777 for c in doc["cells"])


def test_weekly_step_publishes_only_from_the_22nd_and_is_idempotent(tmp_path):
    out = _live(tmp_path)
    r = bt.run_auto(out, "2026-12-07", workers=1)
    assert r["published"] is None and r["due"] is None
    assert not (out / "track" / "2027-01.json").exists()
    assert json.loads((out / "track" / "index.json").read_text())["published"] == []
    r = bt.run_auto(out, "2026-12-22", workers=1)
    assert r["published"] == {"month": "2027-01", "status": "published"}
    index = json.loads((out / "track" / "index.json").read_text())
    assert index["published"][0]["url"].endswith("/commits/data-live/track/2027-01.json")
    assert index["backtest"]["months"][-1] == "2026-11"
    assert json.loads((out / "meta.json").read_text())["through"]["track"] == "2026-12-10"
    again = bt.run_auto(out, "2026-12-29", workers=1)
    assert again["published"] is None  # the file exists: not published again
    assert json.loads((out / "track" / "2027-01.json").read_text())["published"] == "2026-12-22"
    assert "published: nothing due" in bt.report(again)
    assert "DRY RUN" in bt.report(bt.run_auto(out, "2026-12-29", dry_run=True))
