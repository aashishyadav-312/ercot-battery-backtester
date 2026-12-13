# Chargeline plans from V7 on: index

*Written Dec 12, 2026. Step 0 of V7 saves this as `docs/PLAN_INDEX.md`; each final review updates the Status column.*

Ordered by impact on the people the site is for: developers, asset managers, acquirers, lenders and large-load
developers. Each version is a set of Sonnet 5.5 (high) threads plus one Opus 5.5 (high or extra high) final review, merges
into its own branch without approvals, and goes live at `/vN/`. The root link stays on `/v6/`. Shared rules for all of
them: `PLAN_RULES.md`.

| Version | What it adds | Who it serves | What it removes | Steps | Status |
|---|---|---|---|---|---|
| [V7](PLAN_V7.md) | Node report: verdict, premium over hub since the earliest year, rank by year, batteries and queue within 50 miles, P90 / P50 / P10 range with a live stress slider. Also 2026 YTD default, 2022 and 2023 history, monthly data refresh, shared `/data/`, deploy for every version | Developers, acquirers, lenders | Today page, Findings, 7 Learn views become 3, Home tool cards and hub ranking, top-10-day chart, separate site report; tabs renamed Nodes, Battery, Market | 9 | live at /v7/, Dec 12, 2026 ([release notes](v7-release-notes.md)) |
| [V8](PLAN_V8.md) | Fleet scorecard from ERCOT 60-day disclosure: every battery's estimated revenue, its node's opportunity, capture, rank; month-play bubble chart; asset pages; actual vs optimal day replay | Asset managers, investors | Learn tab (to a Help menu), Trends fleet chart, top-10-day map metric, "Try one" chips | 8 | live at /v8/, Dec 12, 2026 ([release notes](v8-release-notes.md)) |
| [V9](PLAN_V9.md) | Watchlist and Monday brief: watch nodes and batteries, weekly changes, Atom feed, Buttondown email | Anyone who returns weekly | Saved scenarios (merged into the watchlist), Home headline figures, compare add button | 6 | live at /v9/, Dec 12, 2026 ([release notes](v9-release-notes.md)); first email send waits for the owner's yes |
| [V10](PLAN_V10.md) | Large-load battery sizer: curtailed hours, battery size and cost, earnings by reserve floor, 4CP, verdict battery vs generators vs waiting | Data center developers and their battery suppliers | Data Center mode and 12CP | 6 | live at /v10/, Dec 13, 2026 ([release notes](v10-release-notes.md)) |
| [V11](PLAN_V11.md) | Deal check: toll vs merchant range, beat share, debt sizing at coverage ratios, break-even toll | Developers negotiating tolls, offtakers, lenders | Economics view (becomes Deal), "remove best days" what-if, toll tile, extra revenue sources | 5 | live at /v11/, Dec 13, 2026 ([release notes](v11-release-notes.md)) |
| [V12](PLAN_V12.md) | Congestion watch: constraints associated with each node's premium, planned projects that may relieve them, constraint map | Developers judging whether a premium lasts | Basis section on Prices (moved), Trends revenue stack chart | 7 | live at /v12/, Dec 13, 2026 ([release notes](v12-release-notes.md)) |
| [V13](PLAN_V13.md) | Next month's range at each hub, published in advance and scored in public | Everyone (trust), lenders asking about calibration | RTC+B before/after chart, Trends as a view | 5 | live at /v13/, Dec 13, 2026 ([release notes](v13-release-notes.md)) |

**Why this order.** V7 is the product the discovery says people would forward, and every later version links into it.
V8 gives the second-strongest audience (asset managers) a monthly reason to visit. V9 only works once V7 and V8 give it
something to report. V10 serves a new, well-funded audience with a question almost no free tool answers. V11 is cheap
once the V7 range exists and is high-stakes per use. V12 and V13 deepen trust; they come last because they need the most
new data or time.

**Not planned, on purpose.** A standalone 2026 to 2027 price forecast (the discovery's verdict: buyers already pay for
fundamentals-based forecasts; V13 earns trust first). Rule-change calculators (DRRS, RTC+B): only when rules move.

**Navigation through the versions**

| After | Tabs |
|---|---|
| V6 (today) | Home, Atlas, Studio, Markets, Learn (15 views) |
| V7 | Home, Nodes, Battery, Market, Learn (11 views) |
| V8 | Home, Nodes, Fleet, Battery, Market, plus Help menu |
| V9 to V13 | Same tabs; Watch star in the header; Battery gains Large load, Economics becomes Deal; Market ends as Prices, Constraints, Track record |

**Things that need the user (all known in advance)**

1. V9: create a free Buttondown account and add `BUTTONDOWN_API_KEY` as an environment secret; say yes to the first
   real send.
2. ERCOT API secrets must stay in the cloud environment (they are used by V7 Step 1, V8 Step 1, V12 Step 1 and the
   weekly refresh).
3. Nothing else. Every merge into a version branch is pre-approved; the one `main` change (deploy workflow, V7 Step 0) is
   pre-approved.

**How to start a version**

1. Start Step 0 in one thread with the "Step 0" kickoff prompt in `PLAN_RULES.md`, attaching the version plan.
2. When Step 0 is done, start every step of Wave 1 in its own thread with the "Any other step" prompt. Then Wave 2, and
   so on.
3. Start the final review on Opus with the "Final review" prompt. When it reports, the next version can start.
