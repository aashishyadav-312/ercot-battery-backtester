"""Tests for scripts/send_brief.py: the rendered brief and the Buttondown calls. No network (a fake session stands in)."""

from __future__ import annotations

import json

import pytest

from scripts import send_brief as sb

SITE = "https://example.test/v9/"


def digest(**over):
    d = {
        "week": {"from": "2026-11-30", "to": "2026-12-06"},
        "through": "2026-12-06",
        "brief": {
            "movers": [
                {"code": "AAA_RN", "change": 2.9251, "spread7": 1092.66, "text": "AAA_RN: 2 h spread $1,092.66/MWh, up 293% on the 4 weeks before"},
                {"code": "BBB_RN", "change": 1.0, "spread7": 100.0},
                {"code": "CCC_RN", "change": 0.5, "spread7": 90.0},
                {"code": "DDD_RN", "change": 0.4, "spread7": 80.0},
                {"code": "EEE_RN", "change": -0.8549, "spread7": 35.35},
                {"code": "FFF_RN", "change": -0.5, "spread7": 20.0},
            ],
            "queue": [{"text": "Foo BESS, 100 MW, Hays County"}, "Bar BESS, 50 MW"],
            "fleet": [{"text": "September 2026: #1 Elm, $8.19/kW"}, {"no": "text"}],
        },
    }
    d.update(over)
    return d


def test_subject_slug_and_week():
    subject, body, slug = sb.render_brief(digest(), SITE)
    assert subject == "ERCOT storage, week of Nov 30"
    assert slug == "week-of-2026-11-30"
    first, rest = body.split("\n", 1)
    assert first == "<!-- buttondown-editor-mode: plaintext -->"  # else Buttondown may store it as rich HTML and show the Markdown
    assert rest.startswith("Last week, Nov 30 to Dec 6, 2026. Prices on file through Dec 6.")


def test_movers_numbers_links_and_cap():
    _, body, _ = sb.render_brief(digest(), SITE)
    assert "- [AAA_RN](https://example.test/v9/#/nodes/report?loc=AAA_RN): $1,092.66/MWh, up 293% on the 4 weeks before" in body
    assert "- [EEE_RN](https://example.test/v9/#/nodes/report?loc=EEE_RN): $35.35/MWh, down 85% on the 4 weeks before" in body
    # three risers at most, three fallers at most
    assert "DDD_RN" not in body and "FFF_RN" in body
    assert "spike days" in body  # the mean-based caveat travels with the numbers


def test_queue_fleet_and_empty_sections():
    _, body, _ = sb.render_brief(digest(), SITE)
    assert "- Foo BESS, 100 MW, Hays County" in body and "- Bar BESS, 50 MW" in body
    assert "- #1 Elm, $8.19/kW" in body and "in September 2026, the latest month ERCOT has published" in body
    _, empty, _ = sb.render_brief(digest(brief={"movers": [], "queue": [], "fleet": []}), SITE)
    assert "Nothing moved enough" in empty and "No new batteries or queue entries" in empty
    assert "Fleet scorecard" not in empty


def test_watchlist_uses_subscriber_metadata_with_a_plain_fallback():
    _, body, _ = sb.render_brief(digest(), SITE)
    assert "{% if subscriber.metadata.watch %}" in body
    assert "[Open your watchlist](https://example.test/v9/#/watch?{{ subscriber.metadata.watch }})" in body
    assert "[Open the watchlist](https://example.test/v9/#/watch)" in body and "{% endif %}" in body


def test_twin_movers_with_the_same_week_spread_share_a_line():
    movers = [{"code": "AAA_RN", "change": 2.9251, "spread7": 1092.66}, {"code": "BBB_RN", "change": 2.9242, "spread7": 1092.66},
              {"code": "CCC_RN", "change": 0.5, "spread7": 90.0}]
    _, body, _ = sb.render_brief(digest(brief={"movers": movers}), SITE)
    assert ("- [AAA_RN](https://example.test/v9/#/nodes/report?loc=AAA_RN) and [BBB_RN](https://example.test/v9/#/nodes/report?loc=BBB_RN)"
            " (same prices last week): $1,092.66/MWh, up 293% on the 4 weeks before") in body
    assert body.count("BBB_RN") == 2 and "- [CCC_RN]" in body


def test_site_without_trailing_slash_and_deterministic():
    a = sb.render_brief(digest(), "https://example.test/v9")
    assert a == sb.render_brief(digest(), SITE)


def test_no_forecast_words_and_no_front_matter():
    _, body, _ = sb.render_brief(digest(), SITE)
    assert not body.lstrip().startswith("---")  # Buttondown rejects a body that starts like front matter
    assert "not a forecast" in body
    assert "predict" not in body.lower()


def test_bad_digest_raises():
    with pytest.raises(sb.BriefError):
        sb.render_brief({"brief": {}}, SITE)
    with pytest.raises(sb.BriefError):
        sb.render_brief({"week": {"from": "soon", "to": "later"}}, SITE)


def test_api_key_reads_the_mixed_case_name_first():
    assert sb.api_key({"Buttondown_API_Key": " k1 ", "BUTTONDOWN_API_KEY": "k2"}) == "k1"
    assert sb.api_key({"BUTTONDOWN_API_KEY": "k2"}) == "k2"
    assert sb.api_key({}) is None


# ----------------------------------------------------------------------------- Buttondown calls


class Resp:
    def __init__(self, data, status=200):
        self.status_code, self._d, self.text = status, data, json.dumps(data)

    def json(self):
        return self._d


class Fake:
    """Remembers every call; `emails` is the newsletter's current list."""

    def __init__(self, emails=None, fail=None):
        self.emails, self.calls, self.fail = list(emails or []), [], fail

    def request(self, method, url, headers=None, json=None, timeout=None):
        self.calls.append((method, url.replace(sb.API, ""), json))
        assert headers["Authorization"] == "Token KEY"
        if self.fail:
            return Resp({"detail": "nope"}, self.fail)
        if method == "GET":
            return Resp({"results": self.emails, "next": None})
        if method == "POST":
            return Resp({"id": "em_1", "status": "draft", **json})
        return Resp({"id": url.rsplit("/", 1)[1], **json})


def run(argv, fake, env=None, tmp=None, approval="Send approved: yes (Dec 14, 2026, owner)"):
    path = tmp / "d.json"
    path.write_text(json.dumps(digest()))
    ok = tmp / "email.md"
    ok.write_text(f"# Email\n\n`{approval}`\n")
    return sb.main(["--digest", str(path), "--site", SITE, "--approval-file", str(ok), *argv], session=fake,
                   env={"Buttondown_API_Key": "KEY"} if env is None else env)


def test_default_creates_a_draft_and_never_sends(tmp_path, capsys):
    fake = Fake()
    assert run([], fake, tmp=tmp_path) == 0
    posts = [c for c in fake.calls if c[0] == "POST"]
    assert len(posts) == 1 and posts[0][2]["status"] == "draft" and posts[0][2]["slug"] == "week-of-2026-11-30"
    assert not any(c[2] and c[2].get("status") == "about_to_send" for c in fake.calls)
    assert "created" in capsys.readouterr().out


def test_second_run_refreshes_the_draft_instead_of_adding_one(tmp_path):
    fake = Fake([{"id": "em_9", "slug": "week-of-2026-11-30", "status": "draft"}])
    assert run([], fake, tmp=tmp_path) == 0
    assert [c[0] for c in fake.calls] == ["GET", "PATCH"] and fake.calls[1][1] == "/emails/em_9"


def test_send_without_approval_sends_nothing(tmp_path, capsys):
    fake = Fake()
    assert run(["--send"], fake, tmp=tmp_path) == 2
    assert fake.calls == [] and "Nothing was sent" in capsys.readouterr().err


def test_send_needs_the_recorded_yes_in_the_approval_file(tmp_path, capsys):
    fake = Fake()
    assert run(["--send", "--approved"], fake, tmp=tmp_path, approval="Send approved: no") == 2
    assert fake.calls == [] and "Nothing was sent" in capsys.readouterr().err


def test_the_repository_has_not_approved_sending_yet():
    # Flip this test together with the line in docs/email.md, only after the owner's yes.
    assert sb.send_approved() is False
    assert sb.send_approved(sb.APPROVAL_FILE.parent / "missing.md") is False


def test_send_with_approval_queues_the_email(tmp_path):
    fake = Fake()
    assert run(["--send", "--approved"], fake, tmp=tmp_path) == 0
    assert fake.calls[-1] == ("PATCH", "/emails/em_1", {"status": "about_to_send"})


def test_a_week_already_sent_is_not_sent_again(tmp_path, capsys):
    fake = Fake([{"id": "em_9", "slug": "week-of-2026-11-30", "status": "sent"}])
    assert run(["--send", "--approved"], fake, tmp=tmp_path) == 0
    assert [c[0] for c in fake.calls] == ["GET"] and "sent" in capsys.readouterr().out


def test_no_key_renders_and_exits_3(tmp_path, capsys):
    fake = Fake()
    assert run([], fake, env={}, tmp=tmp_path) == 3
    cap = capsys.readouterr()
    assert fake.calls == [] and "Subject: ERCOT storage, week of Nov 30" in cap.out and "STATUS: partial" in cap.err


def test_api_error_is_reported_not_raised(tmp_path, capsys):
    assert run([], Fake(fail=401), tmp=tmp_path) == 1
    assert "STATUS: blocked" in capsys.readouterr().err


def test_print_needs_no_network_or_key(tmp_path, capsys):
    fake = Fake()
    assert run(["--print"], fake, env={}, tmp=tmp_path) == 0
    assert fake.calls == [] and "## Biggest movers" in capsys.readouterr().out
