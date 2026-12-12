"""The Monday email (V9 Step 3): render the weekly brief from `digest/latest.json` and hand it to Buttondown.

    python -m scripts.send_brief --print                    # render only, no network, no key needed
    python -m scripts.send_brief                            # create (or refresh) the week's DRAFT in Buttondown. Default.
    python -m scripts.send_brief --send --approved          # send it to subscribers

A draft reaches nobody. `--send` also needs `--approved`, and docs/email.md must say `Send approved: yes` (the owner's
recorded yes; the script reads it). Without all three nothing is ever sent. A week is sent once: the email's slug is `week-of-<Monday>`, so a re-run
refreshes the draft, and skips a week that is already sent or queued.

The key is read from `Buttondown_API_Key` (the name the environment uses), then `BUTTONDOWN_API_KEY`. Without a key the script
renders the brief, says so, and exits 3 (the weekly task then reports `STATUS: partial`).

The digest is `.data-live/digest/latest.json` when that exists, else the published file; `--digest PATH|URL` overrides.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import date
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlencode

SITE = "https://aashishyadav-312.github.io/ercot-battery-backtester/v9/"
DIGEST_URL = "https://aashishyadav-312.github.io/ercot-battery-backtester/data/digest/latest.json"
API = "https://api.buttondown.com/v1"
KEY_NAMES = ("Buttondown_API_Key", "BUTTONDOWN_API_KEY")
LIST_MAX = 3  # movers shown per direction
#: Buttondown guesses a body's format and stored the first draft as "fancy" (rich HTML), which shows Markdown as typed. This
#: first line tells it the body is Markdown (docs.buttondown.com/api-emails-create, "Body format detection").
MARKDOWN_MODE = "<!-- buttondown-editor-mode: plaintext -->"
#: The owner's recorded yes. `--send` reads it here too, so a run that skips reading the file still cannot send.
APPROVAL_FILE = Path(__file__).resolve().parent.parent / "docs" / "email.md"
APPROVAL_RE = re.compile(r"^`?Send approved:\s*yes\b", re.I | re.M)

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


class BriefError(Exception):
    """Something the owner can act on (bad digest, API refused)."""


# --------------------------------------------------------------------------- rendering


def _day(iso: str, year: bool = False) -> str:
    d = date.fromisoformat(iso)
    return f"{MONTHS[d.month - 1]} {d.day}" + (f", {d.year}" if year else "")


def _money(v: float) -> str:
    return f"${v:,.2f}"


def _line(item: Any) -> str | None:
    """A digest list item is `{text, ...}` or a plain string; anything else is skipped."""
    if isinstance(item, str):
        return item.strip() or None
    if isinstance(item, dict):
        text = item.get("text")
        return text.strip() if isinstance(text, str) and text.strip() else None
    return None


def report_url(site: str, code: str) -> str:
    return f"{site}#/nodes/report?loc={quote(code, safe='')}"


def _mover(item: Any, site: str) -> str | None:
    """`- [CODE](report): $1,092.66/MWh, up 293% on the 4 weeks before` (numbers come from the digest, none typed here)."""
    if isinstance(item, dict) and isinstance(item.get("code"), str):
        code = item["code"]
        s7, change = item.get("spread7"), item.get("change")
        if isinstance(s7, (int, float)) and isinstance(change, (int, float)):
            word = "up" if change >= 0 else "down"
            return f"- [{code}]({report_url(site, code)}): {_money(s7)}/MWh, {word} {abs(change) * 100:.0f}% on the 4 weeks before"
        text = _line(item)
        if text:
            return f"- [{code}]({report_url(site, code)}): {text.split(': ', 1)[-1]}"
    text = _line(item)
    return f"- {text}" if text else None


def _twins(group: list) -> list[list]:
    """Neighbouring movers with the same week spread to the cent are one price (nodes on the same bus): list them once."""
    out: list[list] = []
    for item in group:
        s7 = item.get("spread7") if isinstance(item, dict) else None
        prev = out[-1][0] if out else None
        if isinstance(s7, (int, float)) and isinstance(prev, dict) and prev.get("spread7") == s7:
            out[-1].append(item)
        else:
            out.append([item])
    return out


def _movers(items: list, site: str) -> list[str]:
    """Up to LIST_MAX risers and LIST_MAX fallers, in the digest's order; twins share a line."""
    up, down = [], []
    for item in items:
        change = item.get("change") if isinstance(item, dict) else None
        (down if isinstance(change, (int, float)) and change < 0 else up).append(item)
    out = []
    for group in (up[:LIST_MAX], down[:LIST_MAX]):
        for twins in _twins(group):
            line = _mover(twins[0], site)
            if line and len(twins) > 1:
                more = ", ".join(f"[{t['code']}]({report_url(site, t['code'])})" for t in twins[1:])
                line = line.replace("): ", f") and {more} (same prices last week): ", 1)
            if line:
                out.append(line)
    return out


def watch_block(site: str) -> str:
    """The watchlist link. Buttondown fills `subscriber.metadata.watch` (the query of the visitor's watchlist) when the
    sign-up form carried it; everyone else gets the empty page."""
    return (
        "{% if subscriber.metadata.watch %}\n"
        f"[Open your watchlist]({site}#/watch?{{{{ subscriber.metadata.watch }}}})\n"
        "{% else %}\n"
        f"[Open the watchlist]({site}#/watch)\n"
        "{% endif %}"
    )


def render_brief(digest: dict, site: str = SITE) -> tuple[str, str, str]:
    """(subject, markdown body, slug) for the digest's week. Deterministic; raises BriefError for a digest it cannot read."""
    try:
        week = digest["week"]
        start, end = week["from"], week["to"]
        through = digest.get("through") or end
        brief = digest.get("brief") or {}
        date.fromisoformat(start), date.fromisoformat(end), date.fromisoformat(through)
    except (KeyError, TypeError, ValueError) as e:
        raise BriefError(f"digest has no readable week ({e!r})") from e
    site = site if site.endswith("/") else site + "/"

    subject = f"ERCOT storage, week of {_day(start)}"
    slug = f"week-of-{start}"
    parts: list[str] = [f"Last week, {_day(start)} to {_day(end, True)}. Prices on file through {_day(through)}."]

    movers = _movers(list(brief.get("movers") or []), site)
    parts.append("## Biggest movers")
    if movers:
        parts.append(
            "Mean daily 2 hour price spread last week, against the 4 weeks before. Movers rank by the mean, so one or two spike "
            "days can drive a big move. Open the report to see the whole range."
        )
        parts.append("\n".join(movers))
    else:
        parts.append("Nothing moved enough to list this week.")

    queue = [t for t in (_line(i) for i in (brief.get("queue") or [])) if t]
    parts.append("## Batteries in the queue")
    parts.append("\n".join(f"- {t}" for t in queue) if queue else "No new batteries or queue entries this week.")

    fleet = [t for t in (_line(i) for i in (brief.get("fleet") or [])) if t]
    if fleet:
        # Items read "September 2026: #1 ...". Say the month once, as the latest one ERCOT has published, not on every line.
        months = {m.group(1) for m in (re.match(r"([A-Z][a-z]+ \d{4}): ", t) for t in fleet) if m}
        parts.append("## Fleet scorecard")
        if len(months) == 1:
            month = months.pop()
            parts.append(f"Estimated revenue per kW of operating batteries in {month}, the latest month ERCOT has published (it releases bids and "
                         "dispatch 60 days late).")
            fleet = [t.split(": ", 1)[1] if t.startswith(month + ": ") else t for t in fleet]
        parts.append("\n".join(f"- {t}" for t in fleet))

    parts.append("## Your watchlist")
    parts.append("What changed at the nodes and batteries you watch, with last week's spread, month to date and rank.")
    parts.append(watch_block(site))

    parts.append(
        "---\n"
        "Chargeline is a backtest on past ERCOT prices and public data, not a forecast. "
        f"[Method and sources]({site}#/learn/method). "
        "You are getting this because you signed up on the Chargeline site. The unsubscribe link is at the bottom of every email."
    )
    return subject, MARKDOWN_MODE + "\n" + "\n\n".join(parts) + "\n", slug


# --------------------------------------------------------------------------- Buttondown


def send_approved(path: Path = APPROVAL_FILE) -> bool:
    """True only when the approval file has the line `Send approved: yes ...` (docs/email.md, "Send approval")."""
    try:
        return bool(APPROVAL_RE.search(path.read_text()))
    except OSError:
        return False


def api_key(env: dict | None = None) -> str | None:
    env = os.environ if env is None else env
    for name in KEY_NAMES:
        if env.get(name):
            return env[name].strip()
    return None


class Buttondown:
    """The three calls the brief needs. `session` is anything with requests' `.request(method, url, headers=, json=, timeout=)`."""

    def __init__(self, key: str, session: Any = None) -> None:
        if session is None:
            import requests

            session = requests.Session()
        self.session = session
        self.headers = {"Authorization": f"Token {key}"}

    def _call(self, method: str, path: str, **kw: Any) -> dict:
        r = self.session.request(method, path if path.startswith("http") else API + path, headers=self.headers, timeout=30, **kw)
        if r.status_code >= 300:
            raise BriefError(f"Buttondown {method} {path}: {r.status_code} {r.text[:300]}")
        return r.json() if r.text else {}

    def find(self, slug: str) -> dict | None:
        """The email with this slug, or None. Walks the list (a newsletter sends one a week), at most 20 pages."""
        url: str | None = "/emails?" + urlencode({"ordering": "-creation_date"})
        for _ in range(20):
            if not url:
                return None
            page = self._call("GET", url)
            for email in page.get("results", []):
                if email.get("slug") == slug:
                    return email
            url = page.get("next")
        return None

    def save_draft(self, subject: str, body: str, slug: str) -> tuple[dict, str]:
        """Create the draft, or refresh it. Returns (email, what happened): created, updated, or `<status>` when it is past draft."""
        found = self.find(slug)
        if found is None:
            return self._call("POST", "/emails", json={"subject": subject, "body": body, "slug": slug, "status": "draft"}), "created"
        if found.get("status") != "draft":
            return found, found.get("status", "sent")
        return self._call("PATCH", f"/emails/{found['id']}", json={"subject": subject, "body": body}), "updated"

    def send(self, subject: str, body: str, slug: str) -> tuple[dict, str]:
        """Queue the week's email to every subscriber (Buttondown sends within minutes). A week already sent is not sent again."""
        email, state = self.save_draft(subject, body, slug)
        if state not in ("created", "updated"):
            return email, state
        return self._call("PATCH", f"/emails/{email['id']}", json={"status": "about_to_send"}), "queued"


# --------------------------------------------------------------------------- command line


def load_digest(source: str | None) -> dict:
    if source is None:
        local = Path(".data-live/digest/latest.json")
        source = str(local) if local.exists() else DIGEST_URL
    try:
        if source.startswith("http"):
            import requests

            r = requests.get(source, timeout=30)
            r.raise_for_status()
            return r.json()
        return json.loads(Path(source).read_text())
    except (OSError, ValueError) as e:
        raise BriefError(f"cannot read the digest at {source}: {e}") from e
    except Exception as e:  # requests errors
        raise BriefError(f"cannot read the digest at {source}: {e}") from e


def main(argv: list[str] | None = None, session: Any = None, env: dict | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--digest", help="digest file or URL (default: .data-live/digest/latest.json, else the published one)")
    ap.add_argument("--site", default=SITE, help="site address the links point to (default: the /v9/ site)")
    ap.add_argument("--print", dest="show", action="store_true", help="render to the terminal only; no network, no key")
    ap.add_argument("--send", action="store_true", help="send to subscribers (needs --approved); default is a draft")
    ap.add_argument("--approved", action="store_true", help="the owner's recorded yes for sending to real subscribers")
    ap.add_argument("--approval-file", type=Path, default=APPROVAL_FILE, help=argparse.SUPPRESS)
    args = ap.parse_args(argv)

    try:
        subject, body, slug = render_brief(load_digest(args.digest), args.site)
    except BriefError as e:
        print(f"STATUS: blocked: {e}", file=sys.stderr)
        return 1

    if args.show:
        print(f"Subject: {subject}\nSlug: {slug}\n\n{body}")
        return 0
    if args.send and not args.approved:
        print("STATUS: blocked: --send needs --approved (the owner's recorded yes). Nothing was sent.", file=sys.stderr)
        return 2
    if args.send and not send_approved(args.approval_file):
        print(f"STATUS: blocked: {args.approval_file} does not say `Send approved: yes`. Nothing was sent.", file=sys.stderr)
        return 2
    key = api_key(env)
    if not key:
        print(f"Subject: {subject}\n\n{body}")
        print(f"STATUS: partial: no Buttondown key ({' or '.join(KEY_NAMES)}); rendered only. See docs/email.md.", file=sys.stderr)
        return 3

    client = Buttondown(key, session)
    try:
        email, state = client.send(subject, body, slug) if args.send else client.save_draft(subject, body, slug)
    except BriefError as e:
        print(f"STATUS: blocked: {e}", file=sys.stderr)
        return 1
    link = email.get("absolute_url") or email.get("id", "")
    print(f"{state}: {subject} ({email.get('id', '?')}) {link}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
