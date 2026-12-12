STATUS: partial

V9 Step 3 (Dec 12, 2026): the Monday email. Branch `v9-3-email`. Done except what needs the user (below). See `docs/email.md`.

What changed
- `scripts/send_brief.py` + `tests/test_send_brief.py` (16 tests, no network): renders the brief from `digest/latest.json` (movers up to 3 up and 3 down with report
  links and a "spike days can dominate" line, queue, fleet, a watchlist link that uses `{{ subscriber.metadata.watch }}` with a plain fallback, method link,
  "not a forecast"). Default creates or refreshes the week's Buttondown DRAFT (slug `week-of-<Monday>`); `--send` needs `--approved`; a week already
  sent is skipped; no key = renders and exits 3; `--print` needs nothing. Reads `Buttondown_API_Key` first, then `BUTTONDOWN_API_KEY`.
- `web/src/v9/brief/` (`SubscribeBox`, config, css, 5 tests): the sign-up box. On the watchlist page (fills `SubscribeSlot`) and at the end of every node report
  (3-line additive edit in `ReportPage.tsx`, plus one test). Plain form post to Buttondown's embed address in a new tab; the watchlist goes along as `metadata__watch`
  unless unticked; copy says what, how often, how to stop, where the address goes; Atom feed link; hidden in print. GoatCounter `brief-subscribe`.
- `docs/email.md` (setup, costs, unsubscribe, stop), step 9 added to the weekly task in `docs/data-refresh.md`, `numbers.test.ts` covers `v9/brief`.

Decisions
- Send approval is one line in `docs/email.md` (`Send approved: no`); the weekly task reads it, so the stored task never needs editing for it.
- Subject `ERCOT storage, week of Nov 30` (no year). Links point at `/v9/` (`--site` to change).
- Mover lines use the digest's numbers (spread7, change); wording is not copied from `text`.

Checked
- Real draft created in Buttondown from the live digest (em_1kvc1fcwf2989t84kafc0fsaj9, status draft, nothing sent; 0 subscribers); a re-run updated it, not duplicated.
- The embed form accepts `metadata__watch` (the verification page carries it as a hidden field). Buttondown asks for a Turnstile human check, so no script can finish a sign-up.
- Screenshots of the box at 1280 px dark and 360 px light: fine. Main chunk 1,096.2 kB (no change).

Unverified / needs the user
- A real sign-up and that `watch` is stored on the subscriber; how the `{% if %}` block renders (preview the draft in Buttondown); the `about_to_send` send call (never run).
- The user must read the draft and say yes, then set `Send approved: yes` in `docs/email.md` (or tell the coordinator). The stored scheduled task prompt still needs the weekly text from `docs/data-refresh.md`.

See it: /v9/#/watch (box at the bottom) and the end of any node report.
