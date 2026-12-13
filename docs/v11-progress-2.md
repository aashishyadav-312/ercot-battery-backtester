STATUS: done

# V11 Step 2: the Deal view (branch `v11-2-deal`)

`#/battery/deal` now opens `web/src/v11/deal/DealPage.tsx` (lazy in `App.tsx`). The old `pages/Economics.*` and its two test files are deleted.

## What is on the page (top to bottom)
1. Head: who it is for, the finance caveat from `finance.json`, Copy link, Download CSV, Print, Open the node report, Book a call.
2. **Your deal**: node, length (1, 2, 4 h), source (Range from history, My numbers), energy cost, power cost, O&M, life; folded: financing terms (haircut, three coverage ratios, tenor, base rate, two margins, tax credit, discount rate, what sizes merchant debt) and wear (fade, decline, augmentation). Each placeholder or pick wears an "assumption" chip.
3. **Toll against merchant**: toll and term (number box plus slider), a one-sentence reading, beat share (with the "share of resampled years, not a probability" line), break-even toll, and the fan chart (P90 to P10 band, P50 line, flat toll line over its term). Echarts' own left-to-right line animation draws it on first view; `Chart` turns animation off under reduced motion, so the still version is the same chart.
4. **Debt**: three bars (tolled, P50 after haircut, P90, share of cost after the credit in each label, binding case in orange), the `tolledTailBinds` note, and a coverage table for the binding case or one picked (`dk`).
5. **Returns to equity**: debt, equity in, IRR and NPV for tolled and merchant P90, P50, P10.
6. Tornado (moved from Economics, base = merchant P50 with no debt, the "haircut" row dropped), Best length (moved, starts on a click), then **Where these numbers come from** (every `finance.json` entry with its link, date and the word "assumption").

## Address (`address.ts`, round-trip tested)
`loc`, `rd` (always written); `src=my`, `rv`; `tp` toll, `tt` term; `ck pk om life ac ay fd dc`; `hc dt d5 d9 tn br st sm itc dr`; `sz` (p50|p90), `dk` (tolled|p50|p90). Defaults are left out. An old Economics link's `dur` of 1, 2 or 4 becomes `rd`. The node report's button writes `#/battery/deal?loc=CODE&rd=N` (`dealHash`).

## Decisions
- Range = same report file, same `monthBlockRange`, same seed as the node report, plan strategy; the page and the report agree to the cent. The "More batteries nearby" cut (`rs`) is not carried over: it needs a solver rerun, so Deal reads the file's range only.
- Toll starts at `startingToll(P90)` (a placeholder, said so); once typed it is in the address (`tp`).
- "My numbers" is one yearly figure used for P90, P50 and P10; it has no resampled years, so no beat share, and says so. Without a typed value it starts at the node's P50 to the dollar.
- No range for a node or length: a notice plus a "Use my numbers" button, not an empty page.
- Best length stays solver based (seven lengths, perfect foresight, one past year, costed with the Deal form and the lender haircut), loaded only on a click so the page does not start seven runs. "Use this length" is off for lengths Deal has no range for (`canUse`, additive change in `v6/sizing/BestLength.tsx`).
- `v6/sizing/` was not moved: other code still imports it. Only the Economics page and its tornado card moved.
- Glossary: `v11/glossary.ts` (Toll, DSCR, Lender haircut, Beat share), merged into `GLOSSARY` in `data/site.ts`, so they get tooltips and a Glossary row.
- Wording: "Economics default" in the Large load method list and the V4 Method line now says Deal.

## Files touched outside `v11/deal/`
`App.tsx` (import), `data/site.ts` (glossary), `v6/sizing/BestLength.tsx` (`canUse`), `v7/report/ReportPage.tsx` (+ test: "Check a deal"), `shell/numbers.test.ts` (adds the Deal screens), `shell/stickyPanel.test.tsx` (Economics row removed: Deal has no sticky panel), two wording fixes.

## Removed tests and why
`pages/Economics.v6.test.tsx` (Best length, Capacity fade, What-if on the old page) and `pages/Economics.v11.test.tsx` (one source, no toll tile, old params ignored): the page is gone. Covered now by `DealPage.test.tsx` (Best length runs seven lengths on click; no toll tile or old sources exist; the route tests from Step 3 still cover old params being dropped). Capacity fade is an input in the wear fold; its maths is tested in `data/economics.test.ts` and Step 1.

## Tests
`v11/deal/{address,model,csv,DealPage}.test.ts(x)`: address round-trip and bounds; the page equals `evaluateDeal` on the report's range; beat share and break-even; tail note; coverage table; no range and "my numbers"; every source shows a link and the word "assumption" where flagged; no advice or forecast words; the CSV; chart series. Gates from `web/`: `tsc --noEmit`, `vitest run` (full), `npm run build`, `check-no-fixture`.

## Unverified / for Step 4
- Nothing compared with a lender model; every convention is on the page's list.
- The tornado's "Modeled revenue" row label comes from `data/economics.ts` and reads fine for P50 but says "Modeled".
- Screenshots (light 1280, dark 390) looked right; no page errors in the dev build.
