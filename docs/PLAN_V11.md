# Chargeline v11: the deal check (toll and debt)

*Plan written Dec 12, 2026. Step 0 saves it as `docs/PLAN_V11.md` on branch `v11`. Read `docs/PLAN_RULES.md` first.
Starts after v10's final review is live.*

**Goal.** Turn a node's revenue range into the numbers a deal is decided on: is this toll offer better than merchant, how
much debt does each case carry, and how often would merchant have beaten the toll in resampled history.

**Who it is for.** Developers negotiating tolls, offtakers pricing them, lenders and technical advisors triaging deals.
Source: customer discovery, ranked idea 4 ("Toll and debt check").

**What a visitor can do after v11**

1. Open Battery > Deal (`#/battery/deal`, which replaces Economics) for a node, duration and capex.
2. Enter a toll offer ($/kW-month, term) and see it against merchant P90 / P50 / P10 over the project life, with
   capacity fade and revenue decline applied.
3. See the share of resampled years in which merchant revenue beat the toll.
4. See debt capacity under three cases: tolled, merchant P50 with a lender haircut, merchant P90, at chosen coverage
   ratios, with the binding case named.
5. See equity IRR and NPV for tolled and merchant, and the toll price at which they break even.
6. From a node report, press "Check a deal" with the node and duration filled in.

**What goes away**

| Removed or merged | Why | Where its value lives now |
|---|---|---|
| Economics as its own view | The deal check answers the same questions with the range and the toll | Battery > Deal (`#/battery/economics` redirects) |
| What-if "Remove the best days" (`wd`) | P90 from resampling is the better stress test | The range and the "more batteries nearby" cut; old `wd` links open without it and say so once |
| Toll equivalent tile | Replaced by a real toll comparison | Deal > Toll vs merchant |
| Economics revenue source menu (5 sources) | Too many choices | Two: "Range from history" (default) and "My numbers" |

The tornado chart, best length and capacity fade stay; they move into Deal.

---

## How to run this plan

| Wave | Step | What | Branch | Rough time |
|---|---|---|---|---|
| 0 | 0 | Foundation: `v11` from `v10`, baseline, finance conventions config | `v11-0-foundation` | 45 min |
| 1 | 1 | Deal maths (pure) | `v11-1-maths` | 2 h |
| 1 | 3 | Removals and redirects | `v11-3-remove` | 60 min |
| 2 | 2 | Deal view and charts | `v11-2-deal` | 2 h |
| 3 | 4 | Final review (Opus) | `v11-4-review` | 90 min |

---

## Shared contracts

**Conventions config** `web/src/v11/config/finance.json` (Step 0). Each entry has `value`, `source`, `asOf` and
`assumption: true` unless a public source states it. At least: merchant haircut range (Sunraise Capital: 30 to 50%),
lenders sizing on P90, typical coverage ratios for contracted and merchant cash flows, debt tenor, interest rate, tax
simplification, toll terms common in ERCOT (Modo toll research). Defaults are placeholders the user can change, labelled so.

**Merchant cases.** From the v7 range for the node and duration (plan strategy): P90, P50, P10 in year 1, then each year
reduced by the existing revenue decline and capacity fade (v6 Step 9 rules). "My numbers" replaces the three with one
user series.

**Beat share (exact).** Using the same 10,000 resampled years as the v7 range (same PRNG and seed), the share whose
total is greater than `toll * 12`. Said as "In <x>% of resampled years, merchant revenue beat this toll." It is a share of
resampled past years, not a probability; the copy says so.

**Debt sizing (exact; `web/src/v11/deal/debt.ts`).** For each case, the largest level-payment debt over the tenor whose
yearly payment is at most `CFADS_y / DSCR_case` in every year y, where CFADS = revenue minus opex. Cases: tolled (toll
revenue, DSCR contracted), merchant P50 after haircut (DSCR merchant), merchant P90 (DSCR merchant). The sized debt is the
minimum the user selects (default: P90). Show the binding year.

**Break-even toll.** The toll ($/kW-month) at which tolled equity NPV equals merchant P50 equity NPV, by bisection to
$0.01.

---

## File ownership

| Step | Owns |
|---|---|
| 0 | `docs/v11-baseline.md`, `docs/PLAN_V11.md`, `web/src/v11/config/` |
| 1 | `web/src/v11/deal/` (maths), `web/src/data/economics.ts` (additive) |
| 2 | `web/src/v11/deal/` (views), `web/src/pages/Economics.*` (move into Deal), `web/src/v6/sizing/` (move) |
| 3 | `web/src/shell/route.ts`, `web/src/App.tsx`, `web/src/v6/whatif/` (`wd` removal), `web/src/v6/solve/whatif.ts` (`dropTopDays` stays in code only if Day replay or tests still need it; else remove) |
| 4 | everything |

---

## Step 0: foundation

Create `v11` from `origin/v10`; save this plan; baseline (where Economics, best length, range across years, fade, toll
tile, `wd` and the revenue sources live, and their tests); write the conventions config, opening each source; add v11 to
`docs/PLAN_INDEX.md`; confirm `/v11/` serves it.

## Step 1: deal maths

Pure functions: merchant cases with fade, beat share, debt sizing, equity cash flows, IRR and NPV (reuse
`economics.ts`), break-even toll. Tests: a hand-checked 3-year debt sizing (arithmetic in the progress note); beat share
on the v7 test vector (values in $/kW-yr; toll chosen so the answer is checkable); break-even within $0.01; existing
economics tests pass unchanged.

## Step 2: the Deal view

At `#/battery/deal`. Top to bottom:

1. Inputs: node (from the scenario), duration, capex ($/kWh and $/kW), opex, life, toll offer and term, DSCRs, haircut,
   rate, tenor. "Assumption" chips on defaults that are placeholders.
2. **Toll vs merchant:** a fan chart of yearly merchant revenue (P90 to P10 band, P50 line) drawn left to right on first
   view (still under reduced motion), with the toll as a flat line over its term; the beat share sentence; break-even toll.
3. **Debt:** three bars (tolled, P50 after haircut, P90) of debt capacity in $/kW, the binding case marked; a small table
   of DSCR by year for the selected case.
4. **Returns:** equity IRR and NPV for tolled and merchant cases.
5. The tornado (moved), best length (moved).
6. CSV and Print. "Check a deal" button on the node report opens this view with the node and duration.

**Tests:** renders from fixtures; inputs round-trip in the address; report button builds the address; numbers test covers
the new files.

## Step 3: removals and redirects

`#/battery/economics` to `#/battery/deal` with the query kept. Remove `wd` from the what-if card and the URL builder
(parser ignores it and shows a one-time note). Remove the toll-equivalent tile and the extra revenue sources. One commit
each; list removed tests.

## Step 4: final review (Opus 5.5, high or extra high)

Follow "The final review step" in `docs/PLAN_RULES.md`. Also: check one debt sizing and one beat share by hand; read every
sentence on Deal as a lender would and remove anything that sounds like advice; make sure every convention shows its
source or the word "assumption".
