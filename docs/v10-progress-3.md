# V10 Step 3 progress: the Large load page

STATUS: done (Dec 12, 2026). Branch `v10-3-page`, PR into `v10`.

Code: `web/src/v10/largeload/`. Default export `LargeLoadPage` (no props), built to be loaded with `lazy(() => import('./v10/largeload/LargeLoadPage'))`.
**Step 4 wires the route** (`#/battery/large-load`, page id `largeLoad`); this PR does not touch `shell/route.ts` or `App.tsx`. Until Step 4 merges, the page is not reachable.
Step 4 must also add `largeLoad` to `SHOWS_DATA` in `App.tsx` (Rule 5: "Data through" in the view bar), and keep `numbers.test.ts` file list (this step added `V10_LARGELOAD`).

## Files

| File | What |
|---|---|
| `address.ts` | Address read and write (`loc year lmw fmw bh bs cov trig rf as vom wait`), bounds from config, defaults left out of the link |
| `config.ts` | Page constants: default node (`HB_NORTH`), animation speeds, words beside numbers, `SWING_PCT` |
| `model.ts` | Pure: year views, event windows, day strip, sizing, floor results, verdict inputs, frame sentence, rule rows |
| `hooks.ts` | `useLargeLoadParams`, `usePlace`, `useCurtailment` (price files per year), `useEarnings` (pool runs) |
| `YearStrip.tsx` | Year strip, gauge, `useEventPlayer`, slider |
| `Inputs.tsx`, `RulesBox.tsx`, `Tiles.tsx`, `Earnings.tsx`, `Verdict.tsx`, `charts.ts`, `csv.ts`, `LargeLoad.module.css` | The rest of the page |
| `*.test.ts(x)` | 27 tests: address, model, page from mocked pool results, strip, player |

## Decisions (one line each)

- **Opens on `HB_NORTH`** when the address names no node, so the first answer needs no search.
- **Curtailment price series is the node's load zone** (`LZ_*` from the catalog); a hub, a zone, or a node with no zone uses its own series. The page says which.
- **Years on file** = the zone's years that the node also has; the strip, animation and earnings use `year` (default: latest the node has).
- **Event windows for the solver are runs of curtailed intervals** (not the 1 h gap-merged spans); the animation's `coverage()` uses the same flags.
- **Earnings = the solver's perfect-foresight year revenue** (`revenue_per_kw_year` x battery kW, annualised for a year to date). The page calls it a ceiling. Five floors are solved in parallel through the pool (one lane each), with a progress bar.
- **4CP avoided** comes from `runDay` on each 4CP date with the same support, net discharge = discharge minus charge, through Step 2's `fourCpAvoided`. It is what the energy schedule happens to hold, not a peak-hunting plan; the page says so. Years with no 4CP file (2022) show a note.
- **Ancillary (`as`)** adds the node's stack (`total - energy`, realistic mode, nearest of 1, 2, 4 h) x kW x (1 - floor). Only the 10 built-in nodes have stacks; elsewhere a note says energy only. Assumption, default off.
- **Verdict uses the floor picked with the `rf` pills** (default 25%), earnings = energy + ancillary, 4CP separate; generator energy = mean energy short over the years; swing step 20% (`SWING_PCT`).
- **Verdict bars:** battery and generators share one scale; "wait" is drawn apart, hatched, labelled one-off total on its own scale (Step 2's note).
- **Frame sentence:** `earnShare` = fleet revenue ($/kW-month x 12) over installed $/kW at the sized battery's length, low to high cost. Computed, never typed.
- **Print:** own `@media print` block keyed on `html[data-largeload-print]` (set while the page is open); hides the shell and controls, light colours.
- **Address writes use `replaceState`** (no history entry per slider move), like the Fleet month picker.

## Checked

- Real data (data-live, HB_NORTH and HB_HOUSTON): desktop light and dark, 390 px dark; no console errors; build and all gates below.
- HB_NORTH 100 MW load, 25 MW firm, top 177 h, 2026: 64 to 145 events across years, longest 24.8 h, battery 75 MW / 431 MWh ($86M to $162M); earnings $3.3M at floor 0 down to about 0 at floor 100, against a $13M a year capital charge (about 24% at the 25% floor); battery cheapest vs generators by about $25k per MW-yr; wait is $2.4M one-off.

## Gates run

`npx tsc --noEmit`; `npx vitest run src/v10 src/shell/numbers.test.ts`; `npm run build` (with the route wired locally, not committed; main chunk 1,097.96 kB, no increase; LargeLoadPage chunk 58 kB); `node scripts/check-no-fixture.mjs`.

## Not done / for Steps 4 and 5

- Route, tab view, search entry and tour (Step 4). Redirect of old `mode=dc` addresses maps to this page's parameters (`lmw fmw bh bs cov trig rf as vom wait loc year`).
- The 9 GW worked example check (Step 5): set `lmw=9000` (the input max is 10,000 MW; the Load slider stops at 1,000 but the box accepts more).
- Rule box `pclr` and `colocation` entries show their config text as written (no `citation` field).
