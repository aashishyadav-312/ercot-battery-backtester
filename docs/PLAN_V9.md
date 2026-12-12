# Chargeline v9: watchlist and the Monday brief

*Plan written Dec 12, 2026. Step 0 saves it as `docs/PLAN_V9.md` on branch `v9`. Read `docs/PLAN_RULES.md` first.
Starts after v8's final review is live.*

**Goal.** Give people a reason to come back without having to remember the site. A visitor watches nodes and batteries;
every Monday the site (and, for subscribers, an email) says what changed at each one last week.

**Who it is for.** Anyone who opened a node report or an asset page and wants to keep an eye on it: developers with a
shortlist, asset managers with a portfolio. Source: customer discovery, bet 3.

**What a visitor can do after v9**

1. Press "Watch" on a node report or an asset page. A star in the header shows the count and opens the watchlist.
2. Open the watchlist (`#/watch`): for each node, last week's average 2 h daily spread against the 4 weeks before,
   month-to-date revenue against the same days last year, the 30-day rank and its change, and batteries added nearby
   since the last data refresh. For each battery, its latest month and rank change.
3. Share or move the watchlist: its address holds it (`#/watch?n=CODE1,CODE2&a=ID1`).
4. Read "This week in ERCOT storage" on the same page: the biggest movers, new queue entries, fleet leaders.
5. Subscribe to the Monday email (the brief plus a link to their own watchlist), or follow the Atom feed.

**What goes away**

| Removed or merged | Why | Where its value lives now |
|---|---|---|
| Battery "Saved scenarios" menu | Two ways to keep things is one too many | Watchlist > Saved runs (existing saved scenarios move over once, automatically) |
| Home "three headline figures" | Static facts; the weekly brief is fresher | Home shows three lines from this week's brief |
| Battery "Compare" add button on the Run view | Comparing is now done from the watchlist (pick up to three, "Compare in Battery") | Watchlist compare action; `cmp=` still works |

---

## How to run this plan

| Wave | Step | What | Branch | Rough time |
|---|---|---|---|---|
| 0 | 0 | Foundation: `v9` from `v8`, baseline | `v9-0-foundation` | 30 min |
| 1 | 1 | Weekly digest data and feed | `v9-1-digest` | 90 min |
| 1 | 2 | Watch store, watchlist page, header star | `v9-2-watch` | 90 min |
| 1 | 4 | Shell and removals, Home teaser | `v9-4-shell` | 60 min |
| 2 | 3 | Email: subscribe form, brief renderer, Buttondown send (draft until approved) | `v9-3-email` | 90 min |
| 3 | 5 | Final review (Opus) | `v9-5-review` | 60 to 90 min |

---

## Shared contracts

**Watch store** (`web/src/v9/watch/store.ts`): `localStorage` key `chargeline-watch`, `{ nodes: string[], assets:
string[], runs: { name, query, saved }[] }`, try/catch, at most 50 nodes, 50 assets, 20 runs. Address form
`#/watch?n=A,B&a=X` merges into the store on open (asks first when the store is not empty). `useWatch()` hook and a
`WatchButton` (`{ kind: 'node' | 'asset'; id }`). GoatCounter events `watch-add`, `watch-remove`, `brief-subscribe`.

**Digest files on `data-live`** (week = Monday to Sunday, Central time; built Monday morning):

- `digest/latest.json` and `digest/<YYYY-MM-DD>.json` (the Monday it was built):
  `{ week: { from, to }, through, nodes: { CODE: { spread7, spread28, spreadChange, mtd, mtdLastYear, pct30, pct30Prev } },
  assetsAdded: [ { name, mw, status, county, nearNodes: [CODE...] } ], fleetLatest: { month, top: [...], movers: [...] },
  brief: { movers: [ { code, change } ], queue: [...], fleet: [...] }, generated, source, asOf }`.
  `spread7` and `spread28` are mean daily 2 h spreads ($/MWh, the v6 `spread2h` rule) over the last 7 and 28 days;
  `mtd` is perfect-foresight 2 h revenue month to date, $/kW; `mtdLastYear` the same calendar days a year earlier;
  `pct30` the percentile (v7 rule) of the last 30 days' 2 h revenue, `pct30Prev` the 30 days before that.
- `digest/index.json`: list of weeks.
- `digest/feed.xml`: Atom feed, one entry per week, linking to `#/watch`.

**Schedule.** The data refresh becomes weekly: the scheduled task in `docs/data-refresh.md` runs every Monday 05:00
Central: `refresh_live` (prices to yesterday), `build_digest`, and, when a month has just completed, the monthly
rebuilds from v7 and v8. Then the brief (Step 3).

---

## File ownership

| Step | Owns |
|---|---|
| 0 | `docs/v9-baseline.md`, `docs/PLAN_V9.md` |
| 1 | `scripts/build_digest.py`, its tests, `scripts/run_all_nodes.py` (additive: `--from` / `--to`), `digest/` on `data-live`, `docs/data-refresh.md` |
| 2 | `web/src/v9/watch/`, the watchlist page and header star |
| 3 | `scripts/send_brief.py`, its tests, `web/src/v9/brief/`, `docs/email.md` |
| 4 | `web/src/shell/route.ts`, `web/src/App.tsx`, `web/src/components/shell/`, `web/src/pages/Home.*`, `web/src/v6/home/`, `web/src/v6/whatif/` (saved menu removal), `web/src/v6/compare/` (button removal) |
| 5 | everything |

---

## Step 0: foundation

Create `v9` from `origin/v8`; save this plan; `docs/v9-baseline.md` (60 lines or fewer); add v9 to
`docs/PLAN_INDEX.md`; confirm `/v9/` serves it.

## Step 1: weekly digest

1. `--from` / `--to` on `scripts/run_all_nodes.py` so the month to date and the same days last year can be solved for every
   node at 2 h (benchmark: expect a few minutes for a month).
2. `scripts/build_digest.py` writes the digest files exactly as in Shared contracts, from `prices/nodes/`, `runs/`,
   `assets/batteries.json` (compared with the copy used by the previous digest) and `fleet/`. Deterministic. Atom feed
   valid (test with a parser).
3. Build the first digest for the latest complete week, push `data-live`, run the deploy.
4. Update `docs/data-refresh.md` and the scheduled task prompt to weekly (Monday 05:00 Central). Tell the coordinator the
   new prompt in your final message so it can update the task.

**Tests:** spreads, month to date against last year, percentile change, assets-added diff, feed entries, on synthetic data.

## Step 2: watchlist

1. Store, hook and `WatchButton` as in Shared contracts. Put the button on the report header and the asset page header.
2. Header: a star with the count, linking to `#/watch`. Route `#/watch` (Step 4 adds it; build the page in
   `web/src/v9/watch/WatchPage.tsx`).
3. **Watch page**, top to bottom: "Your nodes" (one row each: code, spread7 with a 5-week sparkline, change arrow,
   month to date against last year, rank change, batteries added nearby; click opens the report), "Your batteries"
   (latest month, rank change), "Saved runs" (from the old saved scenarios; reopen, rename, delete), "This week in ERCOT
   storage" (the brief, three short lists), and the subscribe box (Step 3 fills it).
4. Select up to three nodes: "Compare in Battery" opens `#/battery?cmp=...`.
5. Empty state: three example nodes from `reports/top.json` with Watch buttons.
6. One-time migration of the v6 saved scenarios key into `runs`.

**Tests:** store caps and storage errors; address merge; rows from a fixture digest; migration; compare action.

## Step 3: the Monday email

**Service:** Buttondown (free up to 100 subscribers; sends from its own domain, so no domain is needed). Facts as of
Dec 2026; check the current terms and write them in `docs/email.md`. Other services need a verified sending domain the
site does not have.

1. **Subscribe box** on the watch page and at the end of every report: email field and a Buttondown embed form post (no
   secret needed). Include the visitor's watchlist as subscriber metadata (`watch` = the `#/watch?...` query) if
   Buttondown accepts metadata from an embed form; check it with a test subscription to a throwaway address the plan
   names in the progress note, never a real person. Copy: what they get, how often, how to stop, and that the address
   goes to Buttondown.
2. `scripts/send_brief.py`: renders the brief from `digest/latest.json` as Markdown (subject "ERCOT storage, week of
   <date>"; sections: movers, queue, fleet; a "Your watchlist" link that uses `{{ subscriber.metadata.watch }}` when
   available, else `#/watch`). Default `--draft`: creates a Buttondown draft through the API (`BUTTONDOWN_API_KEY`).
   `--send` sends it. Tests render a fixture digest; no network in tests.
3. **Stop list applies.** Without `BUTTONDOWN_API_KEY`, finish everything, write `STATUS: partial`, and the exact steps
   for the user (create the account, add the key as an environment secret, approve the first send). The first real
   send needs the user's yes, which the coordinator asks for with the draft link. After that, the weekly task sends
   without asking.
4. `docs/email.md`: setup, costs, how to unsubscribe someone, how to stop the weekly send.

## Step 4: shell and removals

1. Route `#/watch` and the placeholder for Step 2. Header star slot.
2. Remove, one commit each: the Battery saved scenarios menu (after Step 2's migration lands; until then leave it), the
   Battery compare add button (keep `cmp=` and the Compare section), the Home headline figures. Home gains three lines
   from `digest/latest.json` ("This week: ...") linking to `#/watch`.
3. Tour: search, report range, Watch.

## Step 5: final review (Opus 5.5, high or extra high)

Follow "The final review step" in `docs/PLAN_RULES.md`. Also: check one node's weekly numbers by hand from the price
file; read the rendered email draft as a skeptical asset manager would; confirm no email is sent without the user's
recorded yes; confirm the unsubscribe link works.
