# Chargeline v8: the fleet scorecard

*Plan written Dec 12, 2026. Step 0 saves it as `docs/PLAN_V8.md` on branch `v8`. Read `docs/PLAN_RULES.md` first.
Starts after v7's final review is live.*

**Goal.** Every operating ERCOT battery, every month: what it earned (estimated from ERCOT's public 60-day disclosure),
what its own node offered, and the share it captured. Asset managers check their own row every month; investors check
operators; optimizers point prospects at it.

**Who it is for.** Asset managers at IPPs and funds (first), acquirers and investors (second). Source: customer
discovery, bet 2.

**What a visitor can do after v8**

1. Open Fleet: a ranked table of every operating battery for the latest published month, with $/kW-month, the node's
   opportunity, capture rate and rank change.
2. Watch the fleet move: a bubble chart of capture against opportunity, one bubble per battery sized by MW, played month
   by month since RTC+B.
3. Open any battery's page (`#/fleet/asset?id=...`): monthly revenue split into energy and ancillary services, against
   its node's opportunity, and its rank over time.
4. Replay a day of a real battery: actual output and state of charge from the disclosure, drawn over the optimal schedule
   for the same day at the same node.
5. From a node report, see how the batteries near that node actually performed.

**What goes away**

| Removed or merged | Why | Where its value lives now |
|---|---|---|
| Learn as a tab | Reference, not a daily tool; makes room for Fleet without a sixth tab | A "Help" menu in the header: Guide, Method, Glossary (same pages, same addresses) |
| Trends: "Revenue and the battery fleet" chart | Fleet does this with real assets | Fleet > Overview |
| Nodes map metric "Top-10-day share" | Niche | Battery > Days |
| Battery "Try one" chips | Entry now comes from reports and Fleet | Report and Fleet buttons that open Battery |

**Navigation after v8:** Home · Nodes · Fleet · Battery · Market, plus Help in the header.

| Tab | Views |
|---|---|
| Fleet | Overview `#/fleet`, Asset `#/fleet/asset?id=...` |

---

## How to run this plan

| Wave | Step | What | Branch | Rough time |
|---|---|---|---|---|
| 0 | 0 | Foundation: `v8` from `v7`, baseline | `v8-0-foundation` | 30 min |
| 1 | 1 | Disclosure data: fetch, normalize, map resources to nodes | `v8-1-disclosure` | 2 to 3 h, mostly downloads |
| 1 | 5 | Shell: Fleet tab, Help menu, removals | `v8-5-shell` | 60 min |
| 2 | 2 | Scorecard build: revenue estimate, opportunity, capture, ranks (needs Step 1) | `v8-2-scorecard` | 2 h |
| 2 | 3 | Fleet overview page | `v8-3-fleet` | 90 min |
| 2 | 4 | Asset page and actual-vs-optimal day replay | `v8-4-asset` | 90 min |
| 2 | 6 | Links: node report, Nodes map layer, monthly refresh | `v8-6-links` | 60 min |
| 3 | 7 | Final review (Opus) | `v8-7-review` | 90 min |

**Stop rule for this version.** If Step 1 cannot get the 60-day ESR data from any public source, it writes
`STATUS: blocked` with what it tried, and the coordinator tells the user before any other step starts. Do not build pages
on data that does not exist.

---

## Shared contracts

**Source data (facts as of Dec 2026; Step 1 confirms each).**

- 60-Day SCED Disclosure Reports, ERCOT product NP3-965-ER. Since RTC+B (Dec 5, 2025) battery rows are in the "SCED ESR"
  file: resource name, QSE, interval time, telemetered net output (discharge positive), base point, ancillary service
  awards, state of charge.
- 60-Day DAM Disclosure Reports, NP3-966-ER: "DAM ESR" day-ahead energy and ancillary service awards by resource and hour.
- Day-ahead and real-time ancillary service clearing prices: reuse `data/fetch_ancillary.py`.
- Resource to settlement point: the DAM disclosure resource data where it carries a settlement point, else ERCOT's
  settlement points and electrical bus mapping (product NP4-160-SG). Manual overrides in `scripts/fleet_overrides.json`.
- Names, owners, MW, MWh, county and location: EIA-860M from `assets/batteries.json` (v7), matched by name and county,
  overrides in the same file. Unmatched resources show the ERCOT resource name and the MW from the disclosure.
- Disclosures publish 60 days after the operating day. A month is published when every day of it is out.

**Revenue estimate (exact; `model/fleet.py`).** For one resource and one month, $:

- Day-ahead energy = sum over hours of DAM energy award MW x DA price at the resource's settlement point.
- Real-time energy = sum over 15-minute intervals of (telemetered net output MW minus that hour's DAM energy award MW)
  x RT price at the settlement point x 0.25.
- Ancillary services = sum over products and hours of DAM AS award MW x DAM clearing price, plus real-time AS awards x
  real-time clearing price where the SCED ESR file carries them.
- Per kW-month = total / (MW x 1,000). MW is the larger of EIA nameplate and the disclosure's maximum discharge.
- Not included, and said on every Fleet screen: tolls, hedges and bilateral deals, uplift and fees, AS deployment energy
  adjustments, and charging-cost settlement details beyond the formula above.

**Opportunity and capture.** Opportunity = perfect-foresight energy revenue at the resource's settlement point for that
month, for a battery of the same duration (MWh / MW rounded to 0.25 h), RTE 0.85, wear $0, solved with the v7 runner on
`prices/nodes/`. Energy capture = (day-ahead energy + real-time energy) / opportunity. AS is shown beside it, never inside
capture.

**Data files on `data-live`:**

- `fleet/index.json`: `{ months: ["2025-12", ...], latest, generated, source, asOf }`.
- `fleet/<YYYY-MM>.json`: `{ month, assets: [ { id, name, owner, county, lat, lon, node, mw, mwh, energy, as, total,
  perKw, opportunity, capture, rank, rankPrev, matched } ] }`. Ranked by `perKw`.
- `fleet/assets/<ID>.json`: every published month for one asset, plus `daily: { "YYYY-MM-DD": { energy, as, mwhOut,
  mwhIn } }`.
- `fleet/output/<YYYY-MM>/<ID>.json`: 15-minute actual net output and state of charge for that month, for the latest 3
  published months only (older months are deleted from the build, never from git history).

**Routes.** Step 5 adds `#/fleet` and `#/fleet/asset` and the placeholders `web/src/v8/fleet/FleetPage.tsx` and
`web/src/v8/fleet/AssetPage.tsx`. Day replay accepts `asset=<ID>`.

---

## File ownership

| Step | Owns |
|---|---|
| 0 | `docs/v8-baseline.md`, `docs/PLAN_V8.md` |
| 1 | `data/fetch_disclosure.py`, `data/fetch_ancillary.py` (additive), their tests, `scripts/fleet_overrides.json`, raw caches |
| 2 | `model/fleet.py`, `scripts/build_fleet.py`, their tests, `fleet/` on `data-live` |
| 3 | `web/src/v8/fleet/FleetPage.tsx` and its parts |
| 4 | `web/src/v8/fleet/AssetPage.tsx` and its parts, `web/src/v6/day/` (additive: the `asset` overlay) |
| 5 | `web/src/shell/route.ts`, `web/src/App.tsx`, `web/src/components/shell/`, removals listed above |
| 6 | `web/src/v7/report/` (batteries section only), `web/src/pages/Atlas.*` (layer link), `scripts/refresh_live.py`, `docs/data-refresh.md` |
| 7 | everything |

---

## Step 0: foundation

1. Create `v8` from `origin/v7`. Save this plan under `docs/`. Add v8 to `docs/PLAN_INDEX.md`.
2. `docs/v8-baseline.md`, 60 lines or fewer: route table, `web/src/v7` file map, data files on `data-live` with sizes,
   test counts, bundle size.
3. Merge into `v8`. Confirm `/v8/` serves it (the v7 deploy builds every `v<N>` branch; nothing on `main` changes).

## Step 1: disclosure data

1. **Probe** (at most 45 minutes): get one day of SCED ESR and DAM ESR data from the ERCOT public API archive for
   NP3-965-ER and NP3-966-ER (`data/fetch_all_nodes.py` shows the archive download pattern). Write the file names, columns
   and sizes in the progress note.
2. `data/fetch_disclosure.py`: download every day from Dec 5, 2025 to the latest published day. Cache each month as
   `data/raw/disclosure_{sced,dam}_{YYYY-MM}.parquet` with normalized columns: `resource`, `qse`, `t_utc`, `net_mw`,
   `base_point_mw`, `soc_mwh`, `as_<product>_mw` (SCED); `resource`, `hour_utc`, `energy_award_mw`, `as_<product>_mw`
   (DAM). Benchmark one month first. Resume like `fetch_all_nodes`.
3. **Map** each resource to a settlement point and to an EIA unit. Write the match rate and the 20 largest unmatched
   resources in the progress note; add overrides for those you can match by hand with a source.
4. Fetch the ancillary clearing prices for the same period.

**Tests:** normalizing a 3-row sample of each file; month completeness; mapping with an override.

## Step 2: scorecard build

1. `model/fleet.py`: the revenue estimate exactly as in Shared contracts, pure, with a hand-checked 2-hour example in the
   test (show the arithmetic in the progress note).
2. Opportunity: one run per asset node and duration and month with the v7 runner on the EBP files (cache by node and
   duration; most assets share a few durations).
3. `scripts/build_fleet.py` writes the `fleet/` files. Deterministic. `--month YYYY-MM` adds one month (for the refresh).
4. **Sanity:** fleet median $/kW-month for each month next to the public Modo or Tyba benchmark for that month where one
   is published (write both in the progress note; do not tune to match). Flag any asset with capture above 110%.
5. Push `data-live`, update `meta.json` (`through.fleet`), run the deploy.

## Step 3: Fleet overview

At `#/fleet`. Data Through shows the latest published month and the 60-day lag in one line.

1. **Month picker** and four tiles: fleet median $/kW-month, median capture, MW reporting, the top quartile threshold.
2. **Bubble chart:** x = opportunity ($/kW-month), y = energy capture (%), bubble size = MW, colour = load zone. A play
   button runs month by month since Dec 2025 (about 1 s per month); bubbles move smoothly between months; hovering one
   shows name, owner, node and numbers; clicking opens its page. Reduced motion: no play, a month slider only.
3. **Ranked table:** rank, change since last month (arrow), name, owner, zone, MW / MWh, $/kW-month (energy, AS, total),
   opportunity, capture. Filters: zone, duration (under 1.5 h, 1.5 to 2.5 h, over 2.5 h), owner, search. CSV download.
4. **Fleet by month:** total fleet MW reporting and median $/kW-month, the chart that replaces the Trends fleet chart.
5. A caveat box with the "Not included" list from Shared contracts and a "Report a wrong match" mailto link.

**Tests:** table from a fixture month; filters; play steps months and stops at the last; CSV columns; reduced motion.

## Step 4: asset page and actual vs optimal

1. `#/fleet/asset?id=...`: header (name, owner, node with a link to its report, MW / MWh, online date), monthly bars
   (energy, AS) with the node's opportunity as a line, capture by month, rank by month, and a calendar of daily revenue
   (reuse the Battery calendar chart).
2. **Actual vs optimal day:** clicking a day opens Day replay with `asset=ID&loc=<node>&date=...&dur=<asset duration>`.
   Day replay draws the actual net output (dashed) over the optimal schedule, and actual state of charge over optimal, and
   adds a third total: "Actual (estimate)". Only for months in `fleet/output/`; older days say so.

**Tests:** asset page from fixtures; Day replay with and without `asset`; days outside the output window.

## Step 5: shell and removals

1. Tabs: Home, Nodes, Fleet, Battery, Market. A "Help" menu in the header holds Guide, Method, Glossary (addresses
   unchanged, so links keep working). Placeholders for Steps 3 and 4.
2. Remove, one commit each: the Trends fleet chart, the Nodes "Top-10-day share" metric, the Battery "Try one" chips.
   Delete their tests and links; update the tour (search, report range, Fleet).

## Step 6: links and refresh

1. Node report, "Batteries within 50 miles": operating batteries that have a Fleet page get their latest capture and a
   link.
2. Nodes map, operating battery layer: tooltip gains $/kW-month and capture; click opens the asset page.
3. `scripts/refresh_live.py` also runs `build_fleet --month` for any newly complete month; update `docs/data-refresh.md`
   and the scheduled task prompt.

## Step 7: final review (Opus 5.5, high or extra high)

Follow "The final review step" in `docs/PLAN_RULES.md`. Also: recompute one asset-month by hand from the raw files and
compare with the page; check that no Fleet screen calls the estimate "revenue" without "estimated"; check the caveat box
is on every Fleet screen; confirm `/v7/` still works unchanged.
