# Chargeline v10: the large-load battery sizer

*Plan written Dec 12, 2026. Step 0 saves it as `docs/PLAN_V10.md` on branch `v10`. Read `docs/PLAN_RULES.md` first.
Starts after v9's final review is live.*

**Goal.** Answer the question a data center (or any large load) at an ERCOT node is asking: "Should we add a battery,
and how big?" From that node's history: how many hours a year a flexible connection would have been curtailed and the
longest event, the battery that covers them and what it costs, what it earns on top at different reserve floors, and a
plain verdict between battery, waiting for the grid, and on-site generation.

**Who it is for.** Power procurement and site selection leads at data center developers, and battery developers pitching
them. Source: customer discovery, data center section (bet 4).

**The honest frame (show it on the page).** A battery bridges hours, not months. Its main value at a large load is getting
power sooner and riding through curtailment; trading earnings help but do not pay for it (an average ERCOT battery earned
about 2 to 3% of its cost a year in 2026, per the discovery doc's sources). The page says this in one sentence above the
results.

**What a visitor can do after v10**

1. Open Battery > Large load (`#/battery/large-load`) at any node, enter load MW, firm grid MW, backup hours and a
   reserve floor, and see the curtailed hours and events for each year on file.
2. Watch a year of curtailment play out: a strip of the year where each event lights up while a battery gauge drains and
   refills.
3. See the battery size that covers a chosen share of events, its cost range, and its earnings at reserve floors of 0,
   25, 50, 75 and 100%, plus 4CP charges avoided.
4. Read a verdict: cost per MW of firm compute for battery, generators and waiting, with the cheapest named.

**What goes away**

| Removed | Why | Where its value lives now |
|---|---|---|
| Data Center mode (the Battery or Data Center switch, v4 `dc` code, 10 locations only) | Replaced by a sizer that runs at any node and answers the sizing question | Battery > Large load |
| 12CP mode inside Data Center | Niche; 4CP is the charge large loads in ERCOT pay | 4CP stays in Large load |
| The Data Center glossary and Learn copy | Rewritten for the sizer | Help > Guide, Large load section |

`#/studio?mode=dc...` and `#/battery?mode=dc...` redirect to `#/battery/large-load` with the parameters mapped.

---

## How to run this plan

| Wave | Step | What | Branch | Rough time |
|---|---|---|---|---|
| 0 | 0 | Foundation: `v10` from `v9`, baseline, rules config | `v10-0-foundation` | 45 min |
| 1 | 1 | Engine: reserve floor, load, any node | `v10-1-engine` | 90 min |
| 1 | 2 | Curtailment and sizing maths | `v10-2-sizing` | 90 min |
| 2 | 3 | Large load page, animation, verdict | `v10-3-page` | 2 h |
| 2 | 4 | Removals and redirects | `v10-4-remove` | 60 min |
| 3 | 5 | Final review (Opus) | `v10-5-review` | 90 min |

---

## Shared contracts

**Rules config** `web/src/v10/config/largeload.json` (Step 0), every entry with `source`, `asOf`, and `assumption` where
unverified. At least: SB 6 backup disclosure for loads of 75 MW and more (at least 50% of demand); ERCOT authority to
order curtailment or backup deployment; Provisional Controllable Load Resource (part firm, part curtailable, energy
market only); co-located sites barred from paid demand response and ancillary services (one approved case); battery
installed cost range $/kWh; generator capex $/kW, heat rate and O&M; 4CP transmission rate. Sources: the ones listed in the
discovery doc (GridLab, Foley, White & Case, Modo, BNEF, Utility Dive); open each page again and record its date.

**Inputs** (URL parameters, defaults in config): `loc`, `year`, `lmw` (load MW), `fmw` (firm grid MW), `bh` (backup
hours required), `bs` (backup share of load, default 50%), `cov` (share of curtailment events to cover, default 95%),
`trig` (curtailment trigger), `rf` (reserve floor %), `as` (ancillary services allowed, default off, assumption), `vom`
(value of earlier power, $/MW-month), `wait` (months until firm grid).

**Curtailment proxy (exact; `web/src/v10/sizing/curtail.ts`).** Public data does not say when ERCOT would curtail a
flexible load at a node. The proxy, said in one line under the chart: an interval is curtailed when the real-time price
at the node's load zone is at or above the trigger. Trigger modes: a price in $/MWh, or "top N hours of the year"
(default N = 177, the hours of partial cuts in the Duke flexible-load study). An event is a run of curtailed intervals with
gaps of at most one hour merged. Outputs per year: curtailed hours, events, longest event (h), energy short (MWh) =
sum over curtailed intervals of `(lmw - fmw) * 0.25`.

**Sizing (exact).** Battery power `P = max(lmw - fmw, bs * lmw)` when backup is required, else `lmw - fmw`. Energy
`E = max(P * D_cov, bh * bs * lmw)`, where `D_cov` is the event duration (h) that covers `cov` of events over all years on
file. Cost range = `E * cost_kwh_low .. E * cost_kwh_high` (config).

**Earnings.** The v6 pool runs the node with the reserve floor: the solver keeps state of charge at or above
`rf * E` in every interval, except during curtailed intervals, where the battery serves the load first. Energy only by
default; ancillary services from the v4 stack only when `as` is on. 4CP avoided: reuse the v4 data-center 4CP logic
(`web/src/custom/datacenter.ts`) for the cut held at each 4CP interval, at the config rate.

**Verdict (exact; `web/src/v10/sizing/verdict.ts`).** Annual cost per MW of firm compute covered, for each option:
- Battery: `E * cost_kwh_mid * CRF(rate, life) - earnings - 4CP avoided`, divided by `lmw - fmw`.
- Generators: `P * capex_kw * CRF + fuel * curtailed hours + O&M`, divided by `lmw - fmw`.
- Wait: `vom * wait` spread over one year, divided by 1 (already per MW).
`CRF` uses the existing economics module. The verdict names the cheapest, the gap to the next, and the input that would
change the answer most (one-at-a-time swing, like the Economics tornado).

---

## File ownership

| Step | Owns |
|---|---|
| 0 | `docs/v10-baseline.md`, `docs/PLAN_V10.md`, `web/src/v10/config/` |
| 1 | `web/src/custom/dispatch.ts` (additive: reserve floor and a must-serve load), `web/src/v6/solve/` (additive), their tests |
| 2 | `web/src/v10/sizing/` |
| 3 | `web/src/v10/largeload/` |
| 4 | `web/src/shell/route.ts`, `web/src/App.tsx`, `web/src/pages/Studio.*` (switch removal), `web/src/v4/dc/` (delete), `web/src/custom/twelvecp.ts` (delete), copy and glossary |
| 5 | everything |

---

## Step 0: foundation

Create `v10` from `origin/v9`; save this plan; baseline (60 lines or fewer, including where Data Center mode, 4CP, 12CP
and `datacenter.ts` live and which tests cover them); write the rules config with sources; add v10 to
`docs/PLAN_INDEX.md`; confirm `/v10/` serves it.

## Step 1: engine

1. `optimizeDay` gains two optional inputs: `socMinMwh` (per interval or one value) and `mustServeMw` (per interval: load
   the battery must cover from storage, no grid charging in those intervals). Without them, results are byte-identical
   (parity test against today's outputs).
2. The pool and `runYear` pass them through (`runYear(params, { reserve, mustServe })`). Cache keys include them.
3. Tests: floor respected in every interval; must-serve intervals discharge first; floor 0 and no load equal the base run.

## Step 2: curtailment and sizing

Pure functions as in Shared contracts: `curtail.ts`, `size.ts`, `verdict.ts`, with hand-checked tests (a 2-day synthetic
price series with one 3-hour event; a sizing case where backup hours bind and one where curtailment binds; a verdict where
each option wins). Show the arithmetic in the progress note.

## Step 3: the Large load page

At `#/battery/large-load` (Step 4 wires the route; build in `web/src/v10/largeload/LargeLoadPage.tsx`). Top to bottom:

1. The honest frame sentence and the rules box (collapsed; every rule with its source and date).
2. Inputs (node picker, year, the parameters above with sliders and number fields; bounds in config).
3. **A year of curtailment:** a strip of the year (one cell per day, coloured by curtailed hours) and a play button that
   walks through events: the event lights up, a battery gauge drains by the energy served and refills before the next
   event; events the battery cannot cover flash in the down colour. Reduced motion: a slider only.
4. Tiles: curtailed hours a year (range across years), events, longest event, energy short; battery P and E and cost range.
5. **Earnings by reserve floor:** bars at 0, 25, 50, 75, 100% (energy, ancillary when allowed, 4CP avoided), solved through
   the pool with progress.
6. **Verdict:** horizontal bars of annual cost per MW of firm compute for battery, generators, wait; the cheapest named in
   one sentence; the input that would change it most.
7. CSV and Print like the node report; a link to the node report.

**Tests:** page renders from mocked pool results; inputs round-trip in the address; the animation steps events and stops;
reduced motion; verdict text uses data.

## Step 4: removals and redirects

Remove Data Center mode, 12CP and their tests in one commit (list them in the progress note); remove the mode switch from
Battery; redirect old `mode=dc` addresses with parameters mapped (`dcmw` to `lmw` and so on; read the old parser for the
names). Add Large load to Battery's views, search and the tour. The result files under `results/v4/fourcp` stay (4CP is
used); `results/v5/twelvecp` stays on disk (published files are read-only) but nothing loads it.

## Step 5: final review (Opus 5.5, high or extra high)

Follow "The final review step" in `docs/PLAN_RULES.md`. Also: rerun the 9 GW worked example from the discovery doc
through the page and check the orders of magnitude match (cost of 36 GWh at the config range; earnings at an average
node); make sure the page never implies a battery can replace firm power for months; check every rule has a source.
