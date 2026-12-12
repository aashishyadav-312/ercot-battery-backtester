# Chargeline v12: congestion watch

*Plan written Dec 12, 2026. Step 0 saves it as `docs/PLAN_V12.md` on branch `v12`. Read `docs/PLAN_RULES.md` first.
Starts after v11's final review is live.*

**Goal.** Explain a node's premium: which transmission constraints were binding when it earned more than its hub, how
often they bind month by month, and which planned transmission projects could remove them.

**Who it is for.** Developers deciding whether a premium will last (first), traders and analysts as a reference
(second). Source: customer discovery, ranked idea 5 ("Congestion watch"): "Top-earning locations change from year to
year, except behind lasting constraints like West Texas Export."

**What a visitor can do after v12**

1. On a node report, read "What drives this premium": the three constraints most associated with the node's premium,
   with binding hours by month and the planned projects that may relieve them, with in-service dates.
2. Open Market > Constraints (`#/market/constraints`): the constraints that bound most each month, their shadow prices,
   and a map where the nodes tied to each constraint light up as the months play.
3. See node-to-hub basis next to the constraint that explains it, in one place.

**What goes away**

| Removed or merged | Why | Where its value lives now |
|---|---|---|
| Market > Prices "Basis" section | Basis without its cause is half an answer | Market > Constraints, beside the constraints; the report keeps the premium chart |
| Market > Trends "Revenue stack by year" | Ancillary services were about 16% of battery revenue in 2026 and every report already splits it; one fewer chart | Fleet asset pages (energy and AS split) |

---

## How to run this plan

| Wave | Step | What | Branch | Rough time |
|---|---|---|---|---|
| 0 | 0 | Foundation: `v12` from `v11`, baseline | `v12-0-foundation` | 30 min |
| 1 | 1 | Constraint data: shadow prices and binding constraints | `v12-1-constraints` | 2 to 3 h, mostly downloads |
| 1 | 2 | Planned transmission projects | `v12-2-projects` | 90 min |
| 1 | 5 | Removals | `v12-5-remove` | 45 min |
| 2 | 3 | Node association and publish (needs Steps 1 and 2) | `v12-3-associate` | 90 min |
| 2 | 4 | Constraints view and report section | `v12-4-ui` | 2 h |
| 3 | 6 | Final review (Opus) | `v12-6-review` | 90 min |

---

## Shared contracts

**Sources (facts as of Dec 2026; Step 1 and 2 confirm ids, columns and history).** ERCOT SCED shadow prices and binding
transmission constraints (product NP6-86-CD) and DAM shadow prices (NP4-191-CD), through the public API archive, from
mid-December 2023 on. ERCOT Transmission Project and Information Tracking (TPIT) report, monthly, public, for planned
projects with in-service dates; Regional Planning Group project list where TPIT lacks detail.

**Association (exact; `model/congestion.py`).** Public data has no shift factors for every node, so the link between a
constraint and a node is statistical and the UI says "associated with", never "caused by". For node n, constraint c and
year y, over real-time intervals: `basis = price_n - price_hub(n)`; `bind_c` = c binding in that interval;
`lift = mean(basis | bind_c) - mean(basis | not bind_c)`; `share = fraction of intervals with bind_c`;
`contribution = lift * share` ($/MWh of average basis). Keep constraints with at least 20 binding hours in the year.
Top 3 by absolute contribution per node and year, with sign.

**Project match.** A project relieves constraint c when the constraint's monitored element or contingency names a
substation or line in the project, or, failing that, when both sit in the same county. Store the match kind
(`element`, `county`) and show it.

**Files on `data-live`:** `congestion/index.json`; `congestion/constraints_<YEAR>.json` (per constraint: name,
monitored element, contingency, binding hours by month, mean and max shadow price by month); `congestion/nodes_<YEAR>.json`
(per node: top 3 associations); `congestion/projects.json` (project, counties, substations, in-service date, status,
source, matched constraints).

---

## File ownership

| Step | Owns |
|---|---|
| 0 | `docs/v12-baseline.md`, `docs/PLAN_V12.md` |
| 1 | `data/fetch_constraints.py`, its tests, raw caches |
| 2 | `data/fetch_tpit.py`, its tests |
| 3 | `model/congestion.py`, `scripts/build_congestion.py`, their tests, `congestion/` on `data-live`, refresh script hook |
| 4 | `web/src/v12/`, `web/src/v7/report/` (new section only) |
| 5 | `web/src/v6/markets/` (removals), `web/src/shell/route.ts`, `web/src/App.tsx` |
| 6 | everything |

---

## Step 0: foundation

Create `v12` from `origin/v11`; save this plan; baseline; add v12 to `docs/PLAN_INDEX.md`; confirm `/v12/` serves it.

## Step 1: constraint data

Probe one day of each product (at most 30 minutes), then download from Dec 2023 to the latest day, monthly caches like
`fetch_all_nodes`. Benchmark one month first. Normalize: `t_utc`, `constraint`, `monitored`, `contingency`,
`shadow_price`, `limit`, `flow`. Report rows per month and the ten constraints with the most binding hours in 2025 and
2026 (WESTEX-type names should appear; if not, check the parse).

## Step 2: planned projects

`data/fetch_tpit.py`: the latest TPIT report; keep projects with an in-service date from this month on, plus the last 12
months' completions. Normalize names of substations and counties. Tests on a tiny sheet fixture.

## Step 3: association and publish

`model/congestion.py` exactly as in Shared contracts, with a synthetic test where one constraint drives a node's basis and
another does not. `scripts/build_congestion.py` writes the files; `--current-year` for the refresh. Sanity in the progress
note: for the top five premium nodes from v7, their top constraint and whether it is plausible (same region).

## Step 4: views

1. **Report section** "What drives this premium": up to three rows (constraint, associated $/MWh of basis, binding hours by
   month as a sparkline, projects that may relieve it with in-service dates and match kind). Hubs and nodes without
   associations say why.
2. **Market > Constraints:** month picker and play; a table of constraints by binding hours and mean shadow price; the
   Texas map where nodes associated with the selected constraint glow in proportion to their contribution as the months
   play (reduced motion: slider only); the basis heatmap and monthly basis bars moved here from Prices with the second
   location picker.

## Step 5: removals

Move Basis out of Prices (the `b` parameter now opens Constraints with the pair; redirect keeps the query). Remove the
Trends revenue stack chart. Tests and links updated.

## Step 6: final review (Opus 5.5, high or extra high)

Follow "The final review step" in `docs/PLAN_RULES.md`. Also: read every congestion sentence for causal words; check one
association by hand; check project dates against the TPIT file.
