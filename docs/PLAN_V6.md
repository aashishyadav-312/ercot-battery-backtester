# Chargeline v6: from report to workbench

*Plan written Dec 6, 2026. Save as `docs/PLAN_V6.md` on branch `v6`.*

**Goal.** Today most pages show fixed answers for one battery at Houston Hub in 2025. After v6, every chart answers for the visitor's own battery at the visitor's own place, and every number can be changed, replayed and taken away. Four tools, one shared scenario, the same look.

**What a visitor can do after v6 that they cannot do today**

1. Run a battery at any of the ~642 resource nodes (today: 10 locations).
2. Drag a slider and see results re-solve in a second or two (today: one worker, a custom year takes much longer).
3. Replay any single day: prices, charge, discharge, state of charge.
4. Explore the prices themselves: by hour and month, duration curve, daily spread, negative hours, node-to-hub basis.
5. Ask what-if: spreads shrink 30%, the 10 best days never happen, my own price curve.
6. Compare up to three scenarios side by side.
7. Find the best battery length for a node, and see project value as a low, mid, high range.
8. Book a call with Aashish.

**What goes away:** the Research tab (its content is re-homed), the Study sites view, the Support button, the static stat sections on Home, the "Compare presets" table, the "10 locations" limit.

**The four product rules (every session follows these)**

1. **Nothing is pinned.** No chart is fixed to Houston, 2025 or 2 hours. Every chart reads the shared scenario.
2. **One screen, one question.** If a section does not help answer the page's question, it moves or goes.
3. **Same look.** Keep the Chargeline theme exactly: tokens, fonts, cards, the Texas hero map.
4. **Honest.** Backtest and what-if, never forecast. Numbers come from data or config, never typed.

---

## How to run this plan

Twelve sessions in five waves. Sessions inside a wave run at the same time. Start a wave only when every step of the wave before it shows `STATUS: done` in its progress note.

| Wave | Step | What | Model, effort | Branch | Rough time |
|---|---|---|---|---|---|
| 0 | 0 | Foundation: `v6` branch, preview deploy at `/v6/`, baseline, Book a call | Sonnet 5.5, high | `v6-0-foundation` | 45 to 60 min |
| 1 | 1 | Price files for every node | Sonnet 5.5, high | `v6-1-node-prices` | 2 to 3 h, mostly downloads |
| 1 | 2 | Fast solver pool, what-if maths, one-day solve | Opus 5.5, high | `v6-2-solve` | 90 min |
| 1 | 3 | Shell: tabs, routes, scenario bar, global search, chart card | Sonnet 5.5, high | `v6-3-shell` | 90 min |
| 2 | 4 | Studio: any node, live sliders, merged results | Sonnet 5.5, high | `v6-4-studio` | 90 min |
| 2 | 5 | Day replay | Sonnet 5.5, high | `v6-5-day` | 60 to 90 min |
| 2 | 6 | Markets: price explorer, trends, today | Sonnet 5.5, high | `v6-6-markets` | 90 min |
| 2 | 7 | Atlas: years, metrics, month play, layers, screener | Sonnet 5.5, high | `v6-7-atlas` | 90 min |
| 3 | 8 | What-if lab, compare, own prices, saved scenarios | Sonnet 5.5, high | `v6-8-whatif` | 90 min |
| 3 | 9 | Best length, value range, Economics upgrade | Opus 5.5, high | `v6-9-economics` | 90 min |
| 3 | 10 | Home, tour, site report, Learn copy | Sonnet 5.5, high | `v6-10-home` | 60 to 90 min |
| 4 | 11 | Review, full tests, cleanup, release PR | Opus 5.5, high | `v6-11-release` | 60 to 90 min |

**Aashish's part (the whole list)**

1. Start Wave 0 with the Step 0 kickoff prompt at the bottom. Attach this file. Put the Google Calendar booking link in the prompt.
2. Start each later wave with the generic kickoff prompt, one session per step.
3. Look at the preview whenever you like: `https://aashishyadav-312.github.io/ercot-battery-backtester/v6/`.
4. At the end, merge one PR: `v6` into `main`. That is the only moment the real site changes.

**Why the live site stays safe**

- All work lands on the branch `v6`. Nothing merges into `main` except one small workflow change in Step 0, which changes nothing a visitor can see.
- The preview is a second copy of the site at `/v6/`. The site at the root keeps building from `main` exactly as today.
- If the `v6` build breaks, the root site still deploys. Only the preview goes missing until the build is fixed.

---

## Global rules (every session reads this section)

**Autonomy**

- Work without asking. Make every decision yourself: naming, layout, copy, test design, small refactors in files you own, choosing between two reasonable approaches. Write each real decision in your progress note in one line, then move on.
- **Stop list.** Stop and ask only for: a paid API or paid service; a missing secret (for example the ERCOT API keys); anything that would push to `main` other than the one PR Step 0 allows; a force-push; deleting or renaming an existing result file or result field; a market rule you cannot source.
- If one part is blocked, finish everything else, write the gap in your progress note, and continue. Never sit waiting.
- **Resume rule.** On start, if `docs/v6-progress-<N>.md` exists for your step with `STATUS: partial`, continue from what it says. Before you run out of budget, commit, push, and write `STATUS: partial` plus the exact next actions.

**Scope**

- Do your step only. Do not start another step. Do not refactor code your step does not need.
- Edit only the files your step owns (see File ownership). If you must touch a file you do not own, make the smallest additive change and say so in your progress note.
- Reuse before you write. Find existing cards, charts and helpers with grep and use them. Do not create a second version of something that exists.
- Do not delete source files. Code that is no longer referenced is removed in Step 11.
- Do not add a dependency unless the step cannot be done without it.

**The v6 line**

- On branch `v6` the new experience is unconditional. There is no V6 flag. Where existing code branches on the V4 or V5 flags, v6 behaves as if both are on.
- Old addresses must keep working. Every route and URL parameter that exists today either still works or redirects to its new home with its query kept.
- Existing result files and their fields are read-only. New data goes in new files.

**Honesty**

- No result number is typed in the UI. Values come from result files, price files or config. The grep test in `web/src/shell/numbers.test.ts` enforces this. Do not weaken it. Input bounds and defaults go in a config module, as `LIMITS` in `web/src/custom/params.ts` does.
- Every market rule lives in a config file with a source URL and an as-of date. If you cannot verify one, mark it `assumption: true` and say so in the UI text.
- Say "backtest", "screening" and "what-if". Never "forecast" or "prediction". Keep caveats beside the numbers they qualify.
- No FIXTURE data in the build. `web/scripts/check-no-fixture.mjs` must pass.

**Look and feel**

- Use the existing tokens in `web/src/theme` and `web/src/styles`, the existing Mantine setup and existing parts (`components/Card.tsx`, `components/Chart.tsx`, `components/Section.tsx`, `v4/Parts.tsx`). No new colours, fonts, icon sets or UI libraries.
- Dark and light themes must both work.
- Copy: plain words, short sentences, no em dashes, no hype. Tab and view labels are one or two words.
- Every chart has a one-line "what this shows" under its title.
- Accessibility basics: visible focus, 44 px touch targets, 4.5:1 text contrast, reduced motion respected (no autoplay, no animated transitions under `prefers-reduced-motion`), everything reachable by keyboard.
- Works at 360 px wide. Controls stack above charts on narrow screens.

**Spend time and compute carefully**

- Read only: this section, Shared contracts, your step, `docs/v6-baseline.md`. Find code with grep before opening files. Do not read older plans.
- While working, run only the tests for files you touched, for example `npx vitest run src/v6/solve`.
- Screenshots: at most 2 per UI step, taken once at the end. Save them outside the repo. Do not commit images.
- The full test suite runs in CI on every push to `v6`, and once in Step 11.

**Gates before your work goes into `v6`**

Run from `web/`:

```
npx tsc --noEmit
npx vitest run <the test files you added or changed>
npm run build
```

Python steps also run `pytest <your test files>` from the repo root.

**Git (how work reaches the preview)**

Step branches are named `v6-<N>-<slug>`, not `v6/<N>-<slug>`: git cannot hold a branch `v6` and a branch under `v6/` at the same time (changed in Step 0).

```
git fetch origin
git checkout -b v6-<N>-<slug> origin/v6      # start
# ... work, commit, push your branch about every 20 minutes ...
git fetch origin && git merge origin/v6       # bring in other sessions' work
# run the gates again
git push origin HEAD:v6                       # fast-forwards v6 to your branch
```

- If the last push is rejected, another session got there first. Repeat from `git fetch origin && git merge origin/v6`. Try up to 5 times.
- If the merge conflicts, only files you own should conflict. Keep both sides' intent, rerun the gates.
- Never push to `main`. Never force-push. Never print or commit `.env`.
- After your push, check CI and the preview deploy: `gh run list --branch v6 -L 3` and `gh run list --workflow deploy.yml -L 1`. If a run failed because of your change, fix it in the same session.

**Progress note**

- Add `docs/v6-progress-<N>.md`, 30 lines or fewer. First line is `STATUS: done`, `STATUS: partial` or `STATUS: blocked`.
- Then: what changed, decisions made, tests added or changed, what is unverified, how to see it on the preview (the address).

---

## Shared contracts (every session reads this section)

**Addresses**

- Preview: `https://aashishyadav-312.github.io/ercot-battery-backtester/v6/`. Built from branch `v6` with `VITE_BASE=/ercot-battery-backtester/v6/`.
- Use `import.meta.env.BASE_URL` for every asset and data URL. Never hard-code `/ercot-battery-backtester/`.

**Where code goes**

- New code lives under `web/src/v6/<area>/`. Areas: `contact`, `config`, `prices`, `solve`, `scenario`, `search`, `ui`, `studio`, `day`, `markets`, `atlas`, `whatif`, `compare`, `sizing`, `home`.
- Existing pages import v6 parts. Keep edits to existing files small.

**The scenario (one battery, one place, one period)**

- The scenario is the existing `CustomForm` in `web/src/custom/params.ts`. Read it with `parseForm`, write it with `formQuery`. Do not create a second scenario type.
- Existing URL parameters keep their names: `loc`, `year`, `from`, `to`, `mw`, `dur`, `rte`, `deg`, `soc`, `strat`.
- New URL parameters, all optional:
  - `ws`: daily spread scale in percent, 50 to 150. Missing means 100.
  - `wd`: number of best days removed, 0 to 30. Missing means 0.
  - `cmp`: up to three other scenarios to compare, as `LOC:YEAR:DUR` joined by commas, for example `cmp=HB_WEST:2025:2,KEECHI_U1:2025:4`. They share every other input with the main scenario.
  - `date`: the day shown in Day replay, `YYYY-MM-DD`.
  - `b`: the second location in Markets, for basis.
- Tab and view links carry the whole scenario query, so moving between Studio, Day and Markets keeps the battery and the place.

**Routes (Step 3 registers every one; later steps only fill their page)**

| Tab | Views (slug) |
|---|---|
| Home | Overview (`#/home`) |
| Atlas | Map (`#/atlas`) |
| Studio | Battery (`#/studio`), Day (`#/studio/day`), Economics (`#/studio/economics`) |
| Markets | Prices (`#/markets`), Trends (`#/markets/trends`), Today (`#/markets/today`) |
| Learn | Basics (`#/learn`), Site guide, Findings (`#/learn/findings`), Method (`#/learn/method`), Limits, Glossary, About |

Redirects, query kept:

- `#/research` to `#/learn/findings`. `#/research/method` to `#/learn/method`.
- `#/research/revenue`, `#/research/charging`, `#/research/reality` to `#/studio`.
- `#/home/live` and `#/live` to `#/markets/today`.
- `#/atlas/sites` to `#/atlas`.
- `#/site?...` (the site report) keeps working as it does today.
- Data Center mode stays where it is: the Battery | Data Center switch inside Studio.

**Price files**

- Built-in (10 locations): `data/prices/<LOC>_<YEAR>.ebp`, listed in `data/prices/index.json`. Unchanged.
- Every node (Step 1): branch `data-prices`, folder `nodes/`. The deploy copies it to `data/prices/nodes/` on the preview.
  - `nodes/<YEAR>/<LOC>.ebp`, format EBP1 exactly as `data/price_files.py` writes it.
  - `nodes/index.json`: `{ format, generated, years: { "<YEAR>": { through, count, bytes, locations: [ { code, kind: "node"|"zone"|"hub", zone, bytes } ] } } }`.
  - `nodes/stats_<YEAR>.json`: `{ year, locations: { "<LOC>": { mean, std, p5, p95, negShare, spread2h } } }`. `negShare` is the share of 15-minute intervals below $0. `spread2h` is the mean over days of (mean of the 8 highest intervals minus mean of the 8 lowest).
- For local dev: `git worktree add .data-prices data-prices`. `copy-data.mjs` copies `.data-prices/nodes` when it exists and skips it when it does not.
- The site must work when `nodes/index.json` is missing: it then offers only the 10 built-in locations and says nothing about the rest.

**Engine (Step 2 delivers; Steps 4, 5, 6, 8, 9 use it). Module `web/src/v6/solve/index.ts`**

```ts
import type { CustomParams } from '../../custom/runner';

export interface WhatIf { spreadScale: number; dropTopDays: number }   // defaults 1 and 0
export const NO_WHATIF: WhatIf;

export interface RunState {
  status: 'idle' | 'loading' | 'partial' | 'done' | 'error';
  progress: number;            // 0 to 1
  result?: CustomRunResult;    // the same shape Studio renders today; partial while status is 'partial'
  error?: string;
  ms?: number;
}

export function runYear(params: CustomParams, opts?: { whatIf?: WhatIf; onProgress?: (s: RunState) => void; signal?: AbortSignal }): Promise<CustomRunResult>;
export function useRun(params: CustomParams | null, whatIf?: WhatIf): RunState;   // debounced, cancels the previous run, cached

export interface DayDetail {
  date: string;
  intervals: { t: number; rt: number; da: number | null; chargeMw: number; dischargeMw: number; socMwh: number; revenue: number }[];   // perfect foresight
  plan: { chargeMw: number; dischargeMw: number; socMwh: number; revenue: number }[] | null;                                           // day-ahead plan, settled real time
  totals: { pf: number; plan: number | null; cycles: number };
}
export function runDay(params: CustomParams, date: string, whatIf?: WhatIf): Promise<DayDetail>;
```

Module `web/src/v6/prices/index.ts` (Step 2 owns it):

```ts
export function listLocations(): Promise<{ code: string; kind: 'hub' | 'node' | 'zone'; zone?: string; years: number[]; builtIn: boolean }[]>;
export function priceFileUrl(code: string, year: number): Promise<string | null>;   // built-in first, then nodes/<year>/
export function loadPrices(code: string, year: number): Promise<PriceFile>;        // cached per code and year
```

**What-if definitions (exact)**

- `spreadScale = s`: for each local day, each price becomes `m + s * (p - m)`, where `m` is that day's mean. Real-time and day-ahead are scaled separately, each around its own daily mean. `s = 1` must reproduce the base run exactly.
- `dropTopDays = n`: after solving, the `n` days with the highest perfect-foresight revenue earn zero in both strategies. The day count is unchanged.
- A what-if result is always shown beside the base result and labelled "What-if on past prices, not a forecast".

**Shared UI (Step 3 delivers)**

- `web/src/v6/ui/ChartCard.tsx`: `<ChartCard title subtitle note option csv={() => rows} />`. Wraps the existing chart and card parts and adds a small toolbar: Download CSV, Download PNG.
- `web/src/v6/scenario/ScenarioBar.tsx`: one compact row showing the scenario ("HB_WEST · 2025 · 100 MW / 2 h · 85% · $10/MWh") with an Edit popover. Used on Day and Markets.
- `web/src/v6/scenario/LocationPicker.tsx`: searchable list of every location from `listLocations()`, grouped Hubs, Load zones, Nodes, showing load zone and county where known (`data/v4/geo/node_index.json`).
- `web/src/v6/search/`: the global search. Opens with `/` or Ctrl/Cmd+K from any page.
- `web/src/v6/ui/Placeholder.tsx`: the card shown by pages a later step will fill.

**Contact**

- `web/src/v6/config/contact.ts` exports `BOOK_CALL_URL`. If it is an empty string, the Book a call button opens `mailto:aashish.yadav@duke.edu?subject=Chargeline%20call`.

---

## File ownership (prevents merge conflicts)

| Step | Owns |
|---|---|
| 0 | `.github/workflows/*`, `web/vite.config.ts`, `web/index.html`, `web/src/v6/contact/`, `web/src/v6/config/contact.ts`, `docs/v6-baseline.md`, header and footer (only the Support to Book a call swap) |
| 1 | `scripts/export_node_prices.py`, its tests, branch `data-prices`, `web/scripts/copy-data.mjs`, `.gitignore` |
| 2 | `web/src/v6/solve/`, `web/src/v6/prices/`, additive exports in `web/src/custom/` |
| 3 | `web/src/shell/route.ts`, `web/src/App.tsx`, `web/src/state.tsx`, `web/src/components/shell/`, `web/src/pages/Learn.*`, `web/src/pages/Research.*`, `web/src/v6/scenario/`, `web/src/v6/search/`, `web/src/v6/ui/`, placeholder pages in `web/src/v6/day/` and `web/src/v6/markets/` |
| 4 | `web/src/pages/Studio.*`, `web/src/v6/studio/` |
| 5 | `web/src/v6/day/` |
| 6 | `web/src/v6/markets/`, `web/src/pages/Live.tsx` (re-home only) |
| 7 | `web/src/pages/Atlas.*`, `web/src/components/atlas/`, `web/src/components/map/`, `web/src/v6/atlas/` |
| 8 | `web/src/v6/whatif/`, `web/src/v6/compare/`, small hooks into `web/src/v6/studio/` |
| 9 | `web/src/pages/Economics.*`, `web/src/data/economics.ts` (additive), `web/src/v6/sizing/` |
| 10 | `web/src/pages/Home.*`, `web/src/components/home/`, `web/src/components/tour/`, the site report files, `web/src/v6/home/`, Learn copy, glossary |
| 11 | everything |

After Step 3, nobody edits `route.ts` or `App.tsx`. If your page needs wiring, it is already wired to a placeholder file in your folder: replace that file's content.

---

## Step 0: foundation (Sonnet 5.5, high)

**Why.** Everything else needs a safe place to land and a live preview.

**Do, in this order**

1. Create branch `v6` from current `main` and push it. Save the attached plan as `docs/PLAN_V6.md` on `v6`.
2. **Baseline.** Write `docs/v6-baseline.md`, 120 lines or fewer, from what the code says now (do not trust older notes):
   - `main` commit hash and date. State of `V4_DEFAULT_ON` and `V5_DEFAULT_ON`.
   - The route table as it is (tabs, views, redirects) from `web/src/shell/route.ts`.
   - A file map: every file in `web/src/pages`, `web/src/components` (one level), `web/src/v4`, `web/src/v5`, `web/src/custom`, `web/src/data`, with one line each for the big ones.
   - Where these live: the Atlas place search, the Site Value card, the site report page, the 12CP switch, nearby batteries, the Support button, the tour steps.
   - Data files under `results/` by group with sizes. Which all-node files exist (years, durations).
   - Result of `npm test` and `pytest` run once: counts, and any test that already fails on `main`.
3. If `V5_DEFAULT_ON` is false, set it to true on `v6`, so v6 builds on the v5 features. Fix or update tests that assumed it off.
4. **Configurable base.** In `web/vite.config.ts`: `base: process.env.VITE_BASE ?? '/ercot-battery-backtester/'`. Grep `web/src`, `web/index.html` and `web/scripts` for the hard-coded string `/ercot-battery-backtester/` and replace each use with the base (`import.meta.env.BASE_URL`, or `%BASE_URL%` in `index.html`). Absolute social-image URLs may stay.
5. **Preview marker.** When `import.meta.env.BASE_URL` ends with `/v6/`: add `<meta name="robots" content="noindex">` and show a small "Preview" pill beside the logo. Neither appears on a root build.
6. **CI on `v6`.** In `.github/workflows/ci.yml` on `v6`, add `push: branches: [v6]` beside `pull_request`.
7. **Preview deploy.** Two parts.
   - On `v6`, add `.github/workflows/preview.yml`: on push to `v6`, run `gh workflow run deploy.yml --ref main` (job permissions `actions: write`, env `GH_TOKEN: ${{ github.token }}`).
   - On a branch `v6-0-deploy` cut from `main`, change only `.github/workflows/deploy.yml`. After the existing "Install and build" step and before `configure-pages`, add steps that:
     - check whether branch `v6` exists (`git ls-remote --exit-code --heads origin v6`);
     - if it does, check it out into `_v6` (`actions/checkout@v4` with `ref: v6`, `path: _v6`);
     - check whether branch `data-prices` exists; if it does, check it out into `_v6/.data-prices`;
     - build it with `continue-on-error: true`: in `_v6/web`, copy `../results/*.json` into `public/data/` as the main build does, `npm ci`, `VITE_BASE=/ercot-battery-backtester/v6/ npm run build`, then copy `_v6/web/dist/.` into `web/dist/v6/`.
     - The existing steps for the root build stay byte for byte the same.
   - Open a PR from `v6-0-deploy` into `main` titled "Deploy: also build the v6 preview at /v6/". When its checks are green, merge it with a merge commit. **This is the only change to `main` in the whole plan, and the kickoff prompt authorises it.** If you are not permitted to merge, write `STATUS: blocked` with the PR link and finish the rest.
   - Then `git merge origin/main` into `v6` so `v6` has the same `deploy.yml`.
8. **Book a call.**
   - `web/src/v6/config/contact.ts` with `BOOK_CALL_URL` from the kickoff prompt (empty string if none was given).
   - `web/src/v6/contact/BookCall.tsx`: a link styled like the current header Support button, label "Book a call", a small calendar icon drawn inline in the style of `components/Icons.tsx`, `target="_blank" rel="noopener"`, `aria-label="Book a call with Aashish"`. On click, count it: `window.goatcounter?.count({ path: 'book-call', title: 'Book a call', event: true })` inside try/catch.
   - Header: replace `<SupportButton />` with it. Footer: replace the Support link with "Book a call".
   - About page: replace the support paragraph and button with "Working on a site in ERCOT, or have a question about a result? Book a call." and the button. Under it keep one small text link, "Support the project", that opens the existing Support dialog. The Support code and its tests stay.
   - Fix any tour step or test that pointed at the header Support button.
9. Gates, push to `v6`, confirm the preview address loads and shows the Preview pill and the Book a call button.

**Done when:** the preview address serves the `v6` build; the root site is unchanged; `docs/v6-baseline.md` exists; the header shows Book a call.

---

## Step 1: price files for every node (Sonnet 5.5, high)

**Why.** Studio can only run 10 locations because only 10 have price files. This step gives every node one. It is the base of the whole release.

**Needs** the ERCOT API secrets in the environment: `ERCOT_API_USERNAME`, `ERCOT_API_PASSWORD`, `ERCOT_API_SUBSCRIPTION_KEY`. If they are missing, do parts 2, 4 and 5, write `STATUS: blocked` naming the missing secrets and the exact commands to run later, and finish.

**Do**

1. **Benchmark first.** Run `python -m data.fetch_all_nodes --year 2025 --market DA`, then one month of RT. Write minutes per month in the progress note. `data/fetch_all_nodes.py` caches each finished month in `data/raw/` and resumes. If ERCOT refuses (HTTP 403) twice in a row with a 10 minute wait between, stop the downloads, finish the rest, and mark the step partial.
2. **Exporter.** New `scripts/export_node_prices.py`:
   - Reads the monthly caches for a year. Keeps every resource node that passes the same completeness rule as the all-node run (grep `rt_coverage` in `scripts/run_all_nodes.py` and reuse that function), plus every load zone (`LZ_*`) and hub (`HB_*`).
   - Shapes each location's RT and DA series exactly as `data.fetch_prices.fetch` returns them (complete UTC grid, single missing intervals forward-filled, longer gaps left missing). Reuse its helper. Encodes with `data.price_files.encode`.
   - Writes `<out>/nodes/<YEAR>/<LOC>.ebp`, `<out>/nodes/index.json` (merging with other years already there) and `<out>/nodes/stats_<YEAR>.json`, as in Shared contracts. Output is deterministic.
   - CLI: `python -m scripts.export_node_prices --year 2025 --out .data-prices`.
3. **Check.** For the five built-in nodes, compare the new file with `results/prices/<LOC>_<YEAR>.ebp`. Write the result in the progress note: identical, or how many intervals differ and by how much.
4. **Tests.** `tests/test_export_node_prices.py` on a tiny synthetic cache: file layout, index content, stats values on a hand-checked series, a node below the completeness rule is left out.
5. **Wire the copy.** `web/scripts/copy-data.mjs`: when `../.data-prices/nodes` exists, copy it to `public/data/prices/nodes`. Add only `nodes/index.json` and the stats files to the data-version hash. When the folder is missing, do nothing. Add `.data-prices/` to `.gitignore`.
6. **Publish in tiers.** Create the orphan branch once: `git worktree add --orphan -b data-prices .data-prices` (or the equivalent). After each tier, commit in the worktree and `git push origin data-prices`.
   - Tier 1: 2025. Tier 2: 2024. Tier 3: 2026 to the latest complete day.
   - After each push, start the preview deploy: `gh workflow run deploy.yml --ref main`.
7. Report in the progress note: locations per year, total megabytes per year, dates covered.

**Done when:** `https://.../v6/data/prices/nodes/index.json` loads on the preview and lists 2025.

---

## Step 2: fast solver pool, what-if maths, one-day solve (Opus 5.5, high)

**Why.** A tool feels like a tool when a slider answers in a second or two. Today one worker solves a year one day at a time.

**Do**

1. **Price access** in `web/src/v6/prices/index.ts`, as in Shared contracts. Built-in files first (`data/prices/index.json`), then `data/prices/nodes/index.json`. A missing nodes index is normal: return built-ins only. Cache parsed files in memory (keep the last 8).
2. **Pool** in `web/src/v6/solve/pool.ts`:
   - Workers: `max(1, min(6, hardwareConcurrency - 1))`. Each loads the solver once and stays warm.
   - Split the period into chunks of about one month. Each worker solves its chunk with the existing day solver (`optimizeDay`, and the runner's perfect-foresight and day-ahead plan logic in `web/src/custom/runner.ts`) and returns the day rows.
   - The main thread combines the rows with the same summary code the existing runner uses. If that code is not exported, export it additively. Do not copy it.
   - Report progress after each chunk with a partial result, so charts fill in.
   - A new request cancels the one before it. Solves block a worker, so cancelled workers are terminated and replaced.
   - Cache finished results in memory by a key of params, what-if and data version (keep the last 30).
3. **What-if** in `web/src/v6/solve/whatif.ts`: pure functions for `spreadScale` and `dropTopDays`, exactly as defined in Shared contracts.
4. **One day** in `web/src/v6/solve/day.ts`: `runDay` as in Shared contracts. State of charge by interval comes from the schedule and the efficiency split the model uses.
5. **Hook** `useRun`: 300 ms debounce, returns the previous result with `status: 'loading'` while a new one runs, so the page never goes blank.
6. Keep `web/src/custom/client.ts` working as it is. Studio switches to the pool in Step 4.

**Tests**

- Pool with an injected fake worker factory: chunking, progress, cancel, cache hit.
- Parity: for one built-in location and a 60-day range, the pool path equals `runCustom` within 1e-6 relative on revenue, cycles and capture rate.
- What-if: `s = 1` and `n = 0` equal the base run exactly; a hand-checked 3-interval day for `s = 0.5`; `dropTopDays` removes the right days.
- `runDay`: charge never exceeds capacity, starts and ends at the start charge, revenue equals the day row from the year run.

**Measure** a full year, both strategies, at one hub: write seconds for 1 worker and for the pool in the progress note. Target under 3 seconds on 4 cores. It is a target, not a test.

---

## Step 3: shell (Sonnet 5.5, high)

**Why.** Five tabs, fixed pages and a per-page selector become four tools around one scenario.

**Do**

1. **Routes.** Rewrite the tab table in `web/src/shell/route.ts` to the table in Shared contracts. Tabs in order: Home, Atlas, Studio, Markets, Learn. Add every redirect listed there to the existing redirect mechanism. Update `route.test.ts`: one test line per old address proving it lands on its new home with the query kept.
2. **Pages.** In `App.tsx`, wire the new views. Day, Markets Prices and Markets Trends point at placeholder files you create: `web/src/v6/day/DayPage.tsx`, `web/src/v6/markets/PricesPage.tsx`, `web/src/v6/markets/TrendsPage.tsx`, each rendering `Placeholder` with a one-line description. Markets Today renders the existing Live page. Learn Findings renders the existing Research page component. Learn Method renders the existing Method page.
3. **Research pages retire.** `revenue`, `dispatch` and `realism` are no longer views. Their card components stay in the code for Step 4 to reuse. Remove the shared `Selectors` row from the app shell once no view uses it.
4. **Scenario in links.** Header tab links and view-bar links carry the full `CustomForm` query (`formQuery`), not only `loc`, `dur`, `year`, `deg`. Old links with only those four still parse.
5. **Shared parts**, as in Shared contracts: `ChartCard`, `ScenarioBar`, `LocationPicker`, `Placeholder`. `LocationPicker` uses `listLocations()` from Step 2 if it has landed; until then, read `data/prices/index.json` directly behind the same function signature in a local helper, and switch when you merge `origin/v6`.
6. **Global search** in `web/src/v6/search/`:
   - Opens with `/` or Ctrl/Cmd+K, and from a search button in the header. Esc closes. Arrow keys and Enter pick.
   - Finds: nodes, hubs and load zones by code; counties and cities (reuse the Atlas place search data and matching, see the baseline for where it lives); "lat, lon"; pages by name.
   - Actions. A location: "Run in Studio" (default), "Show on Atlas", "Prices". A county, city or coordinate: "Open site report", "Show on Atlas". A page: go there.
7. **Header.** Tabs, search button, Book a call, theme toggle. Check it at 360 px.
8. **Home and tour.** Only repair links and tour targets that now point at removed tabs. Step 10 redesigns them.

**Tests:** route table and redirects; header shows the five tabs and no Research; search finds a node, a county and a coordinate and builds the right address; `ChartCard` CSV output.

---

## Step 4: Studio, any node, live (Sonnet 5.5, high)

**Why.** This is the main tool. It must run anywhere and answer quickly.

**Do**

1. **Location.** Replace the 10-item list with `LocationPicker`. A link beside it, "Pick on the map", opens Atlas.
2. **Run path.** The 10 built-in locations keep loading their precomputed result at once when the inputs match a preset (existing behaviour). Everything else runs through `useRun`. While a run is in progress show a thin progress line and keep the last result visible, dimmed. Charts fill in as months finish.
3. **Inputs.** Each of duration, round-trip efficiency, degradation cost and start charge gets a slider with a number field. Bounds come from `LIMITS`. Year pills come from the years the chosen location has. Power stays a number field. Remove the copy about 10 locations.
4. **Try one.** A row of three example chips above the inputs. Labels are built from data: the best hub of the latest full year at 4 hours; the top node of the latest all-node file; the current location at 1 hour with no degradation cost. A chip sets the scenario.
5. **Results as sections** with a sticky row of anchors: Summary, Months, Days, Operation, Plan vs perfect, Stack.
   - Summary: the KPI tiles Studio has now, plus the one-sentence headline the Research Revenue page builds from data.
   - Months: monthly bars, perfect foresight and day-ahead plan.
   - Days: cumulative revenue; the ten best days table, each row linking to `#/studio/day?date=...`; a new calendar chart of daily revenue (weeks across, weekdays down, colour by revenue, click opens Day).
   - Operation: the charging heatmap, the typical day and the prices paid and received. Reuse the cards from the retired Charging pattern page.
   - Plan vs perfect: month by month comparison, losing days. Reuse the cards from the retired Reality check page that depend only on the current run.
   - Stack: the precomputed revenue stack when a stack file covers this location and year. Otherwise one line saying the stack is precomputed for hubs and for all nodes in the years on file.
6. Every chart sits in a `ChartCard`.
7. The address bar always holds the full scenario. Reloading reproduces the page.
8. Leave the "Compare presets" and "Hub vs the nodes near it" cards in place. Step 8 replaces them.

**Tests:** choosing a node without a preset calls the pool (mock it) and renders partial then final results; a preset loads without the pool; the anchors exist; the address round-trips.

---

## Step 5: Day replay (Sonnet 5.5, high)

**Why.** One day is where people understand what a battery does. It is also the most visual thing on the site.

**Build** `web/src/v6/day/DayPage.tsx` at `#/studio/day`:

1. `ScenarioBar` on top. A date control: previous day, next day, a date field, limited to days with prices.
2. **Year strip.** One thin cell per day of the scenario's year, coloured by that day's revenue (from the year run via `useRun`; show the strip as soon as the run is partial). Click a cell to open that day. Ten small chips, "Best days", jump to the ten best.
3. **Main chart** for the day, from `runDay`, three stacked panels on one time axis (Central time):
   - Prices: real-time 15-minute line and day-ahead hourly step line.
   - Battery: charge bars below zero, discharge bars above, in the site's charge and discharge colours.
   - State of charge: filled line, 0 to energy capacity.
4. **Play.** A play button moves a cursor across the day in about 10 seconds; a scrubber does the same by hand. Beside the chart, three numbers follow the cursor: revenue so far, state of charge, price now. With reduced motion, no play button: only the scrubber.
5. **Perfect vs plan.** A switch shows the day-ahead plan's schedule instead, and a small table gives both totals for the day and the difference.
6. A one-line summary built from data, for example the charge window, the discharge window and the day's revenue per kW.
7. Links: "Open the year in Studio", "Prices for this location".
8. If `date` is missing, open the best day of the year.

**Tests:** the page asks `runDay` for the address date; previous and next change the address; the year strip marks the open day; the summary uses values from the result.

---

## Step 6: Markets (Sonnet 5.5, high)

**Why.** Replaces fixed research charts with explorers anyone can point at their own location.

**Prices** (`web/src/v6/markets/PricesPage.tsx`, `#/markets`). `ScenarioBar` on top, plus an optional second location `b` (default: the hub of the location's load zone when the location is a node).

Pure functions in `web/src/v6/markets/stats.ts`, computed from `loadPrices`, tested on a small synthetic series:

1. KPI row: mean, median, 5th and 95th percentile, share of intervals below $0, mean daily spread for the scenario's duration.
2. **Hour by month heatmap** of the average price. Switch: Real-time, Day-ahead, Real-time minus day-ahead.
3. **Duration curve.** Every 15-minute price sorted high to low. Switch between full range and a view clipped at the 99th percentile. Call out the share of intervals above $100 and above $1,000.
4. **Daily spread.** For each day, the mean of the highest N hours minus the mean of the lowest N hours, where N is the scenario's duration. A line over the year and a histogram. One line explains that this is the most an N-hour battery could capture that day before losses.
5. **Negative prices.** Hours below $0 by month.
6. **Basis** (when `b` is set). Location minus `b`: hour by month heatmap, monthly mean bars, and the correlation of the two series.

**Trends** (`TrendsPage.tsx`, `#/markets/trends`). Each chart gets its own small controls and a one-line caveat. Reuse the data helpers behind the Research page's three charts (`web/src/data/research.ts`) and the existing stack-by-year component:

1. Revenue by year at the five hubs. Controls: duration, degradation cost, perfect foresight or day-ahead plan.
2. Battery fleet and revenue: fleet MW by month from `context.json` with hub revenue by year.
3. Before and after RTC+B, on matched days, with a hub picker (`rtcb.json`).
4. Revenue stack by year, with a hub picker.
5. Top-10-day share by year and hub.

**Today** stays the existing Live page. Only make sure its title, view bar and links match the Markets tab.

**Tests:** each stats function on a hand-checked series; the pages render with mocked data; the basis section appears only when `b` is set.

---

## Step 7: Atlas (Sonnet 5.5, high)

**Why.** The map is the best-looking part of the site. It should also be the best way to find a place.

**Do**

1. **Year pills** from `data/v4/nodes_index.json`. Any year added to that file later shows up without a code change.
2. **One metric menu** replaces the metric pills and the Advanced switch: Revenue, Day-ahead plan, Capture rate, Versus hub, Top-10-day share, Mean price. Add Volatility and Negative-price share when `data/prices/nodes/stats_<YEAR>.json` exists.
3. **Month play.** A slider, Full year then January to December, with a play button. Dots take size and colour from that month's revenue (`monthly` in the nodes file). With reduced motion, slider only.
4. **Layers.** Two switches: Operating batteries, Planned batteries (`data/v5/batteries/tx_batteries.json`). Draw them as small hollow squares sized by MW, behind the node dots. Tooltip: name, MW, MWh, online month. Add them to the legend with the source and as-of date from the file.
5. **Filters.** Keep the load zone filter. Add a minimum revenue slider.
6. **Node card.** Buttons: "Run in Studio" (opens Studio at this node when it has a price file), "Replay its best day", "Prices", "Add to compare". Remove the text that says Studio opens the nearest of 10 locations when the node itself has a price file. Do the same on the Site Value card.
7. **Compare pins.** "Add to compare" keeps up to three nodes in a small tray at the bottom of the map. The tray's button opens Studio with `cmp=` filled in.
8. **Screener table.** Add columns County, Nearest city, Storage within 25 km (operating MW and planned MW, using the existing `nearbyBatteries`). Add a filter box. The CSV includes the new columns.
9. The Study sites view is gone (Step 3 redirects it). Remove links to it.

**Tests:** year switch loads the other file; metric menu changes the scale; month slider reads `monthly`; layers toggle; the node card builds the right Studio, Day and Markets addresses; compare tray caps at three.

---

## Step 8: what-if lab, compare, own prices, saved scenarios (Sonnet 5.5, high)

**Why.** Past prices will not repeat. A visitor should be able to stress them in ways they can explain.

**Do, all inside Studio Battery**

1. **What if** card under the inputs:
   - "Daily price spreads", 50% to 150%, default 100% (`ws`).
   - "Remove the best days", 0 to 30 (`wd`).
   - When either is off its default, run base and what-if (both through `useRun`). Each KPI tile shows the what-if value with a small chip, for example "-31% vs base". Monthly and cumulative charts draw both series.
   - A banner: "What-if on past prices, not a forecast." A Reset link.
2. **Compare.**
   - "Add to compare" stores the current place, year and duration in `cmp` (up to three).
   - A Compare section appears when `cmp` is set: a table (rows: perfect foresight, day-ahead plan, capture rate, cycles, top-10-day share, spread captured; one column per scenario) and overlaid monthly and cumulative lines. Each column has Remove and Make main.
   - Remove the old "Compare presets" and "Hub vs the nodes near it" cards.
3. **Use my prices.**
   - Upload one CSV: one price per row in $/MWh, with or without a header, 8,760 or 8,784 hourly rows or 35,040 or 35,136 quarter-hour rows, first row January 1, 00:00 Central.
   - Build an in-memory price file and run it as the location "My prices". Hourly input is held flat across each hour. The day-ahead series is the hourly mean of the upload, and the page says so.
   - Clear errors for wrong row counts or non-numbers. A "Download a template" link. The file never leaves the browser and is not in the address; say both.
4. **Saved scenarios.** "Save" stores the current address query under an automatic name in `localStorage` (try/catch, cap 20). A "Saved" menu reloads or deletes them.

**Tests:** what-if parameters round-trip in the address and reach `useRun`; the compare table has one column per scenario; CSV parsing for each accepted length and each error; saved list caps at 20.

---

## Step 9: best length, value range, Economics upgrade (Opus 5.5, high)

**Why.** The questions developers ask are "how long should the battery be" and "what is it worth, and how sure is that".

**Do**

1. **Best length** card at the top of Economics (`web/src/v6/sizing/`):
   - Run the scenario at 0.5, 1, 2, 3, 4, 6 and 8 hours through the pool (cached).
   - Inputs: energy cost in $/kWh (the existing installed cost) and a new power cost in $/kW. The default for the new input sits in the economics config, labelled a placeholder like the others.
   - Chart: revenue per kW-year as bars and NPV per kW as a line, by duration. Mark the duration with the highest NPV. A second small chart: breakeven energy cost by duration.
   - "Use this length" sets `dur`.
2. **Range across years.** Run the scenario for every year the location has prices. Show low, mid and high (lowest, middle, highest year; a partial year is annualized by the site's existing rule and labelled). Economics gets a revenue source "Range across years" that shows NPV, IRR and breakeven for low, mid and high, and a band chart of cumulative cash flow. Call it a range of past years, not a probability.
3. **Revenue path.** Add capacity fade in % a year (revenue falls in proportion, stated as a simplification) beside the existing annual revenue decline and augmentation.
4. **Toll equivalent.** One more tile: year-one revenue divided by 12, in $/kW-month, with a one-line note on what it is and is not.
5. **What-if aware.** When `ws` or `wd` is set, Economics uses the what-if revenue and says so beside the revenue source.
6. All maths in pure functions (`web/src/data/economics.ts`, additive, and `web/src/v6/sizing/`). Existing outputs for existing inputs must not change.

**Tests:** existing economics tests pass unchanged; a hand-checked NPV for the new power-cost input (show the arithmetic in the progress note); low, mid, high ordering; best-length picks the maximum; fade of 0 reproduces today's numbers.

---

## Step 10: Home, tour, site report, Learn copy (Sonnet 5.5, high)

**Why.** The front door should hand people a tool in one click, and still look the way it does.

**Home, top to bottom**

1. **Hero.** Keep the headline, the Texas map and the two buttons. Make the search box the main action: it opens the global search, placeholder "Search a county, city, node or lat, lon".
2. **Three figures.** Keep the three headline figures, computed as today. Each becomes a link to the tool that reproduces it: West vs Houston opens Studio with both in compare; the capture figure opens Studio at Plan vs perfect; the best-node figure opens that node on the Atlas.
3. **Pick a tool.** Four cards, each with one line and a small live chart drawn from data: Atlas (top five nodes of the latest year), Studio (monthly bars for the default scenario), Day replay (price and dispatch for that scenario's best day), Markets (the hour by month heatmap). This replaces "Four ways in".
4. **Hub ranking.** The existing table, with year and duration pills and a perfect foresight or day-ahead plan switch. A row click opens Studio at that hub.
5. **Live strip.** As it is, linking to Markets Today.
6. **Book a call band.** "Working on a site in ERCOT? Talk it through." and the button.

Remove from Home: "What a schedule keeps", "The gap that matters", "Longer earns more per kW". Their content is one click away in Studio.

**Also**

- **Tour.** Five steps: search, Atlas, Studio sliders, Day replay, Markets.
- **Site report.** Add "Run a battery here" (Studio at the nearest node with a price file), "Prices here" (Markets at that node) and a Book a call link at the end.
- **Learn.** Update the Site guide for the new flows. Add glossary entries: basis, duration curve, daily spread, what-if, toll equivalent. Limits gets one paragraph on what a what-if is and is not.
- **Footer.** Check every link.

**Tests:** Home renders each section from data; the three figure links build the right addresses; the tour targets exist.

---

## Step 11: review and release PR (Opus 5.5, high)

**Do**

1. Read the whole `v6` diff against `main`. Fix what is wrong. Look hardest at: numbers that could disagree between pages for the same scenario; what-if labels; partial-year labels; anything that says or implies forecast.
2. Walk the preview once per tool at desktop and at 360 px, in dark and light. Fix layout breaks, missing focus states and contrast.
3. Confirm no page still shows a `Placeholder`. Confirm every old address in the redirect table works.
4. Run the full suites once: `npm test`, `npm run build`, `pytest`. Fix failures. Tests that asserted removed behaviour are updated, not deleted, unless the behaviour is gone on purpose; list those.
5. Remove code that nothing references any more (retired pages and cards). One commit, easy to revert.
6. Performance: the first load must not pull the solver, the map or the price files before they are needed. Note the main bundle size before and after.
7. Docs: `docs/v6-release-notes.md` (what is new, what moved, what was removed, known gaps), and update the Method page for the pool, what-ifs, own prices and the range.
8. Open one PR from `v6` into `main`, ready for review, with the release notes as its description. **Do not merge it.**

---

## Optional data jobs (any time after Step 1; Sonnet 5.5, medium)

- **D1.** All-node results for more years and lengths, so the Atlas can switch duration and show 2026: `scripts/run_all_nodes.py` for 2026 year to date, then 1 hour and 4 hours for each year, using the cached downloads from Step 1. Benchmark one run first. Write new files beside the existing ones and add them to `results/v4/nodes_index.json`. The Atlas picks them up; add a duration pill only when files for more than one duration exist.
- **D2.** A quarterly GitHub Action that refreshes the current year on `data-prices`, if ERCOT accepts requests from the runner. If it refuses, document the one local command instead.

---

## Kickoff prompts

**Step 0** (attach this file)

```
Repo: aashishyadav-312/ercot-battery-backtester.
The attached file is the plan. Create branch v6 from main and save it there as docs/PLAN_V6.md.
Then read "Global rules", "Shared contracts" and "Step 0" in it, and do Step 0 only.
BOOK_CALL_URL = <paste the Google Calendar booking link here>
You are authorised to merge exactly one pull request into main: the deploy workflow change described in Step 0, once its checks are green. Nothing else goes to main.
Work without asking me anything. Decide for yourself and write decisions in docs/v6-progress-0.md. Stop only for the items in the Stop list.
```

**Every other step** (replace N)

```
Repo: aashishyadav-312/ercot-battery-backtester. Work on the v6 line only. Never push to main.
On branch v6, read docs/PLAN_V6.md: "Global rules", "Shared contracts", "File ownership" and "Step N". Also read docs/v6-baseline.md.
Do Step N only. Work without asking me anything. Decide for yourself and write decisions in docs/v6-progress-N.md.
When the gates pass, put your work on v6 yourself as the plan's Git section says, check CI and the preview deploy, and finish.
Stop only for the items in the Stop list.
```

**Several steps in one session, one after another** (if you prefer fewer sessions)

```
Same as above, for Steps A, B and C in that order. After each step: gates, push to v6, progress note, then start the next without asking.
```
