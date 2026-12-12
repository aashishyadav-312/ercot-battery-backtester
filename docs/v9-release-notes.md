# Chargeline v9 release notes

v9 gives people a reason to come back without remembering the site. Watch nodes and batteries; every Monday the site
(and, for subscribers, an email) says what changed at each one last week. Every figure is a backtest on past prices or an
estimate from ERCOT's public disclosure, never a forecast.

See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v9/#/watch (the bare link still opens `/v6/`; `/v7/` and
`/v8/` are unchanged). Branch `v9`; weekly data on `data-live` at `digest/`, served at `/data/digest/`.

## New

- **Watchlist** (`#/watch`, header star with a count): a Watch button on every node report and battery page. Per node: last
  week's mean daily 2 h spread against the 4 weeks before with a 5-week sparkline, month to date against the same days last
  year, the 30-day rank and its change, and batteries added within 50 miles. Per battery: the latest Fleet month, $/kW and rank
  change. Tick two or three nodes to "Compare in Battery". The address holds the list (`#/watch?n=A,B&a=X`), so it can be
  shared or moved; an incoming list asks before merging into a non-empty one. Empty state offers three top nodes.
- **Saved runs** on the watchlist: Battery's "Save run" button stores the current run there (reopen, rename, delete). Old
  saved scenarios move over automatically the first time the page opens.
- **This week in ERCOT storage**: biggest movers, new queue entries and fleet leaders, on the watchlist and as a "This week"
  card on Home. Atom feed at `/data/digest/feed.xml`.
- **The Monday email** (Buttondown): sign-up box on the watchlist and at the end of every node report. The visitor's watchlist
  can ride along so the email links to it. `scripts/send_brief.py` makes the week's draft; it sends only after the owner's yes
  (see below).
- **Weekly refresh**: the data task becomes weekly (Monday 05:00 Central): prices to yesterday, the digest, the monthly
  rebuilds when a month has just completed, then the email draft. Prompt in `docs/data-refresh.md`.
- **Method** has a "Weekly numbers" part (spread, month to date, rank, batteries added, email).

## Moved or removed

- Battery's Saved scenarios menu: replaced by one "Save run" button that writes to the watchlist.
- Battery's "Add to compare" button: compare from the watchlist; `cmp=` addresses and the Compare section still work.
- Home's three headline figures: replaced by the "This week" card.
- Tour step 3 is now Watch.

## Checks

- OLMITO_RN and HB_HOUSTON weekly spreads recomputed by hand from the price files with separate code: 1,092.66 / 278.38 and
  37.51 / 42.97 $/MWh, the digest's numbers exactly (Step 1 did the same for HB_NORTH, and month to date).
- No email can be sent without the recorded yes: `--send` needs `--approved` and `Send approved: yes` in `docs/email.md`, which
  the script now reads itself. A test pins that the repository has not approved yet. Nothing has been sent; Buttondown has
  0 subscribers.
- Full suites: npm test 1,447 pass (1 skipped), pytest 270 pass, build clean. Main chunk 1,098.4 kB (v9 baseline 1,091.6 kB; +1.9 kB from the Method text in this review).

## Final review (Step 5) fixes

- Email body is now explicitly Markdown. Buttondown had stored the draft as rich HTML, which would have shown `##` and
  `[link](url)` literally. Draft `em_1kvc1fcwf2989t84kafc0fsaj9` refreshed (still a draft).
- Email: two nodes with the same prices (OLMITO_RN and SIL_SILAS_10 this week) share one line; the fleet month is said once,
  as the latest month ERCOT has published, instead of on every line.
- Watchlist on phones: the node and battery tables showed only their first column and hid the rest off to the side; each row
  is now a small card with one labelled line per figure.
- "Batteries added nearby" said "None" on the first digest, which had no earlier list to compare with; it now says "Not tracked
  yet" until the next monthly battery list update.
- The watchlist's Biggest movers now carries the same spike-day note as the email.

## Known gaps

- The first real sign-up has not happened: whether `watch` is stored on the subscriber, how Buttondown renders the
  `{% if subscriber.metadata.watch %}` block, and the unsubscribe link are checked on the first real subscriber and email.
- Batteries added nearby and the "New in the queue" list fill from the next monthly battery list refresh (the first digest had
  nothing to compare with).
- Movers rank by the mean daily spread, so spike days dominate (OLMITO_RN: three days above $1,000 this week). A median-based
  list is a possible later change.
- Home loads `digest/latest.json` (149 kB, about 25 kB compressed) for three lines; a small brief-only file would be lighter.
- The stored scheduled task is still the monthly one; it needs the weekly prompt from `docs/data-refresh.md`.
- The Buttondown newsletter is named "Aashish Yadav"; rename it to "Chargeline" in Buttondown if readers should see the brand.
- `/v9/` shows the Preview pill and `noindex`, like `/v7/` and `/v8/`.
