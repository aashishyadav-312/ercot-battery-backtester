# The Monday email (V9)

Who it is for: someone who watches a few nodes or batteries and wants to hear what changed without remembering to look.
What it is: one short email each Monday built from `digest/latest.json` (biggest movers, new queue entries, fleet leaders, a
link to the reader's own watchlist). It is a backtest summary from past prices, never a forecast.

## Send approval

`Send approved: no`

Until this line says `yes` (with the date and who said it), the weekly task only creates the **draft** in Buttondown and
sends nothing. `scripts/send_brief.py --send` reads this line itself and refuses unless it says yes, so a run that skips
reading this file still cannot send. When the line changes to yes, flip `test_the_repository_has_not_approved_sending_yet` in
`tests/test_send_brief.py` in the same commit. The user's yes comes after reading a draft. To approve: change the line to `Send approved: yes (<date>, <who>)`,
commit it to the newest `vN` branch. Do not edit the stored scheduled task for this; it reads this file. To pause sending
at any time, set it back to `no`.

## How it works

| Piece | Where |
|---|---|
| Subscribe box (watchlist page and end of every node report) | `web/src/v9/brief/SubscribeBox.tsx`, address and user in `config.ts` |
| Brief renderer and Buttondown calls | `scripts/send_brief.py` (tests: `tests/test_send_brief.py`, no network) |
| Weekly run | step 9 of the weekly task in `docs/data-refresh.md` |

- **Service.** Buttondown, newsletter user `x0aashish`. It keeps the list, sends from its own domain, adds the unsubscribe link
  and handles the confirmation email. The site has no server and no secret.
- **Sign-up.** The box posts a plain form to `https://buttondown.com/api/emails/embed-subscribe/x0aashish` in a new tab.
  Buttondown shows a human check, then emails the reader once to confirm. The visitor's watchlist (`n=A,B&a=X`) goes along as
  the subscriber metadata field `watch` (form field `metadata__watch`) unless they untick the box.
- **The email.** Subject `ERCOT storage, week of <Monday>`; slug `week-of-YYYY-MM-DD`. The "Your watchlist" link uses
  `{{ subscriber.metadata.watch }}` when the reader has one and the plain `#/watch` page when not. Movers come from the mean daily
  2 h spread, so one or two spike days can dominate; the email says so next to the list.
- **Idempotent.** A re-run refreshes the week's draft; a week already queued or sent is skipped, so the task can be re-run safely.

## Commands

```bash
python -m scripts.send_brief --print                  # render only: no network, no key
python -m scripts.send_brief                          # draft in Buttondown (default)
python -m scripts.send_brief --send --approved        # send to subscribers; only after "Send approved: yes"
```

`--send` without `--approved` stops with exit 2 and sends nothing. No key: it prints the brief and exits 3.
The key is read from `Buttondown_API_Key` (the environment's name), then `BUTTONDOWN_API_KEY`. Options: `--digest PATH|URL`
(default `.data-live/digest/latest.json`, else the published file), `--site URL` (links; default the `/v9/` site).

## Setup (done once)

1. Create the Buttondown account (done: user `x0aashish`).
2. API key (Buttondown > Settings > API) in the environment as `Buttondown_API_Key` (done; also `Buttondown_API_Username`, `Buttondown_API_Email`).
3. Read a draft in Buttondown (Emails > Drafts), then record the yes above.

## Costs and terms (checked Dec 12, 2026 on buttondown.com/pricing)

Free for the first 100 subscribers, including a custom sending domain and hosted archives; add-ons (tagging, analytics,
automations) cost extra and are not used. Check the pricing page again before relying on this: terms change.
Subscriber metadata is documented under "Basic plan"; the 0-subscriber free account accepted the `metadata__watch` field
on the sign-up form (it is carried through the verification step), but whether it is stored on the subscriber could not be tested without
a human completing the check. After the first real sign-up, open the subscriber's Notes page and look for `watch`.

## Everyday jobs

- **Unsubscribe someone:** Buttondown > Subscribers > find them > menu > Unsubscribe (or delete). By API:
  `PATCH /v1/subscribers/<email>` with `{"type": "unsubscribed"}`. Every email also carries a one-click link.
- **Stop the weekly send:** set `Send approved: no` above (drafts keep being made), or remove step 9 from the scheduled task.
  To stop the sign-up box too, delete `SubscribeSlot` and the `SubscribeBox` in `ReportPage.tsx`.
- **Change the look or wording:** `render_brief` in `scripts/send_brief.py`; the tests pin the sections.
- **Atom feed:** `/data/digest/feed.xml` (written by `scripts/build_digest.py`), linked from the sign-up box.

## Body format

The body starts with `<!-- buttondown-editor-mode: plaintext -->` so Buttondown reads it as Markdown. Without that line it
stored the first draft as "fancy" (rich HTML), which would have shown `##` and `[link](url)` as typed (found in the V9 final
review; the draft was refreshed with the line on Dec 12, still a draft).

## Not verified yet

- A complete real sign-up (needs a person to pass the human check) and that `watch` lands in the subscriber's metadata.
- How Buttondown renders the `{% if subscriber.metadata.watch %}` block (the draft body keeps it as written). Preview the draft
  in Buttondown before the first send.
- The unsubscribe link: the newsletter uses Buttondown's default "modern" template with no custom footer, which adds it to every
  email, but no email has been sent to see it. Check it in the first email you receive.
- The newsletter's name and sender are "Aashish Yadav" (Buttondown > Settings). Readers see that name on the confirmation page and
  in their inbox; rename it to "Chargeline" there if you want the brand.
- Sending with `status: about_to_send` (the documented way to queue a draft; never run, by design).
