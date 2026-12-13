# Chargeline v11 release notes

v11 turns a node's revenue range into the numbers a deal is argued over: how a toll offer compares with running the battery
on the market, how much debt each case supports at published coverage ratios, how often merchant revenue beat the toll in
resampled past years, and the toll at which tolled and merchant equity are worth the same. For developers negotiating tolls,
offtakers pricing them, and lenders and advisers triaging deals.

See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v11/#/battery/deal?loc=HB_NORTH&rd=2 (the bare link still
opens `/v6/`; `/v7/` to `/v10/` are unchanged). Branch `v11`. `/v11/` shows the Preview pill and `noindex`.

## New

- **Battery > Deal** (`#/battery/deal`), replacing Economics. Node, length (1, 2, 4 h), revenue source ("Range from history"
  or "My numbers"), costs, life; folded: financing terms and wear. Every input is in the address, so a link carries the case.
- **Toll against merchant**: fan chart of yearly merchant revenue (P90 (downside) to P10 (upside), P50 line) after decline and
  fade, the toll as a flat line over its term; the beat share; the break-even toll.
- **Debt**: three bars (tolled, merchant P50 after the lender haircut, merchant P90), coverage by year for any case.
- **Returns to equity**: debt, equity in, IRR and NPV for tolled and merchant P90, P50, P10, before income tax.
- Tornado and Best length moved in from Economics. "Where these numbers come from" lists every convention with its source and
  date, or the word "assumption". Node reports have a "Check a deal" button. Glossary: Toll, DSCR, Lender haircut, Beat share.
- Help > Method has a "Deal: tolls and debt" part.

## Moved or removed

| Removed | Old address | Now |
|---|---|---|
| Economics as its own view | `#/battery/economics`, `#/studio/economics`, `#/economics` | `#/battery/deal`, query kept (`dur` becomes `rd`) |
| What-if "Remove the best days" (`wd`) | any `wd=` | dropped with a one-time note pointing to the node report's P90 |
| Toll equivalent tile | | Deal > Toll against merchant |
| Revenue sources Full stack, Day-ahead plan, Range across years | `rev=stack|range`, `src=da` on Deal | dropped with a one-time note; two sources remain |

## Final review (Step 4) fixes

- **Merchant loan sizing.** The merchant equity cases carried debt sized on P90 alone even when the P50-after-haircut test gave
  less (it does at HB_NORTH and HB_HOUSTON 2 h), while the page called P50 the binding case. Lenders apply both tests, so the
  merchant loan is now the smaller of the two by default (`sz` can pick one test alone; old `sz=p50` and `sz=p90` links keep
  working). The tolled case no longer competes for "binding": it is a separate deal with its own loan, shown beside the merchant one.
- **Lender read of every sentence.** "Is this toll better than..." became "how does this toll compare..."; the break-even line
  now states an NPV equality at the form's discount rate instead of "worth more to the owner"; "how much a lender could advance"
  became "debt capacity at the coverage ratios in the form".
- Large load and its Method text said its capital charge used "Deal defaults". It uses the battery's default life and 8% rate;
  Deal's equity rate (10%) is separate. Copy fixed.
- Removed code nothing used after V11: the toll-equivalent helper, `cumulative`, `bandOption`, the Economics verdict line, and
  their tests (3).

## Checks

- **Debt by hand** (HB_NORTH, 2 h, defaults, merchant P90 case): year-one P90 $28.68/kW-yr, 3% yearly decline, no fade. Year 15
  revenue 28.68 x 0.97^14 = $18.72; less $10 O&M = $8.72; / 1.15 = $7.585 payment. Annuity factor at 8.25% (4.00% + 425 bps)
  over 15 years = 8.4307. Debt $63.95/kW. The page: $63.95, payment $7.59, year 15 binds.
- **Beat share by hand** (same case): starting toll $2.30/kW-month = $27.60/kW-yr; 9,248 of the 10,000 resampled years are
  above it by direct count. The page: 92%.
- Deal and the node report show the same P90, P50, P10 for the same node and length (HB_NORTH 4 h: $43, $71, $138).
- Every convention on the page shows a source link and date, or the word "assumption" (tests enforce both).
- Walked 14 views at 1280 and 360 px, light and dark (dark with reduced motion): no sideways scroll, no console errors. Old
  Economics and `wd` addresses land on the right page with the one-time note.
- Full suites: npm test 1,512 pass (1 skipped), pytest 262 pass, build clean, no fixture data.
- First load: initial JS 1,330 kB (v10 1,329 kB; the extra is the Method text). Deal is its own 47 kB chunk and loads the range
  file only when opened; Home does not load the solver, map, price files or report data.

## Known gaps

- Nearly every finance convention comes from one adviser article (SunRaise Capital, June 2026). Nothing was compared with a
  lender's model. No public ERCOT toll price exists, so the starting toll is the node's P90 year-one revenue / 12, a placeholder.
- Revenue is energy only (day-ahead plan settled in real time), so equity IRRs at default costs are negative for P50 at hubs.
  Ancillary services, capacity-style payments and hedges are not in the range.
- Debt is level payments, no sculpting, no DSRA, no refinancing of a mini-perm; before income tax, no depreciation or tax equity.
- At default terms (7-year toll, 15-year debt) a year after the toll sets tolled debt, so a higher toll does not raise it. The
  page says so.
- "My numbers" is one figure for all three cases, so it has no beat share.
- The "More batteries nearby" cut from the node report does not carry into Deal.
