# Chargeline v10 release notes

v10 answers the question a data center (or any large load) at an ERCOT node asks: should we add a battery, and how big? From
the node's past prices it shows how often a flexible connection would have been curtailed, the battery that covers those
events and what it costs, what it earns on the side at each reserve floor, and a verdict between a battery, on-site
generators and waiting for the grid. A battery bridges hours, not months; the page says so at the top and beside the verdict.

See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v10/#/battery/large-load (the bare link still opens
`/v6/`; `/v7/` to `/v9/` are unchanged). Branch `v10`. `/v10/` shows the Preview pill and `noindex`, like the other previews.

## New

- **Battery > Large load** (`#/battery/large-load`), at any priced node, hub or load zone. Inputs in the address: `loc year lmw
  fmw bh bs cov trig rf as vom wait`, so a link carries the case.
- **A year of curtailment**: one square per day, darker for more curtailed hours, and a play button that walks the events
  while a battery gauge drains and refills (a slider with reduced motion).
- **Tiles**: curtailed hours, events, longest event and energy short across the years on file; battery MW, MWh, cost range,
  cost per MW covered.
- **Earnings by reserve floor** (0, 25, 50, 75, 100%): a full year solved per floor with the load served first in curtailed
  intervals, plus 4CP avoided, against the battery's yearly capital charge.
- **Verdict**: yearly cost per MW of the load above the firm grid for a battery, generators and waiting, the cheapest named,
  and the input that would change it most.
- **Rules box**: every rule and assumption with its source and date (SB 6, ERCOT curtailment authority, PCLR, Docket 59220,
  battery and generator costs, gas, 4CP rate, the curtailment proxy, the fleet revenue in the top sentence, input defaults).
- Engine: `runYear` and `runDay` take a reserve floor and must-serve windows (results unchanged without them).
- Node reports link to Large load ("Size a large load"); Help > Method has a "How Large load sizes and compares" part.

## Moved or removed

- Data Center mode (the Battery or Data Center switch, v4 `dc` code) and 12CP: replaced by Large load.
  `#/battery?mode=dc...` and `#/studio?mode=dc...` open Large load with `load` as `lmw` and `loc`, `year`, `as` kept.
- The Data Center glossary and Learn copy: rewritten for Large load.

## Checks

- **The 9 GW example** from the customer discovery doc (`lmw=9000&fmw=0&bs=1&bh=4&cov=0.5`, HB_NORTH 2026): 36,000 MWh,
  $7,200M to $13,500M, the doc's $7 to 13.5 billion exactly. Earnings $362M a year at floor 0 (about $40/kW-yr, a
  perfect-foresight ceiling) against the doc's $234M at the fleet average ($26/kW-yr): same order, ceiling above average as
  expected. At the default 95% of events the battery is 51,750 MWh (5.75 h) and $10.4B to $19.4B.
- Every source in `web/src/v10/config/largeload.json` reopened Dec 13 except the PUCT 4CP rate PDF (the PUCT site refused the
  request; the rate is the one v4 already used and a test pins).
- Walked all 13 views at 1300 and 360 px, light and dark: no sideways scroll, no console errors. Old Data Center addresses
  land on Large load with their parameters.
- Full suites: npm test 1,450 pass (1 skipped), pytest 262 pass (the 12CP fetch test went with 12CP), build clean.
- First load: initial JS (the entry plus its modulepreloads) 1,329 kB, down from 1,341 kB in v9. The `index-*.js` file alone
  grew from 1,098 kB to 1,235 kB because the bundler folded shared chunks into it; all JS together is about 208 kB smaller.
  Home does not load the solver, the map, price files or report data. Large load is its own 59 kB chunk.

## Final review (Step 5) fixes

- **Waiting is now on the same yearly scale.** The plan priced waiting as the one-off value lost (value of earlier power x
  months) and set it beside one year of a 20-year capital charge. That favoured waiting about tenfold: at $10,000 per
  MW-month for 24 months, waiting ($240,000 once) is cheaper than a battery costing $78,000 a year for 20 years, yet the old
  verdict picked the battery. The one-off sum is now spread with the same capital recovery factor as the battery, so the three
  bars share one scale.
- The top sentence said "the average ERCOT battery earned X% of its installed cost a year in 2026". The figure is one month
  (September 2026, $2.15/kW-month) times 12, divided by the cost of a battery as long as yours. It now says that.
- Gas: EIA's December 2026 outlook has Henry Hub at $3.42 in 2026 and $2.91 in 2027 (config said "almost $4.00 in 2026"). The
  $4 default stays, now labelled as a delivered-price assumption.
- The curtailment-protocol rule now cites PURA 39.170(a) (it is not in 37.0561). Docket 59220 notes ERCOT's 60-minute notice.
  The generator entry notes that the source's table gives a higher heat rate than its text and that generator life is the
  battery's. The 4CP note says 12CP was published as a proposed rule on July 9, 2026, not adopted.
- The rules box now lists the fleet revenue behind the top sentence and the input defaults, including the $100,000 per
  MW-month placeholder for the value of earlier power.
- Earnings note: prices are taken as they were, so a battery big enough to move them would earn less.
- The verdict headline names what it covers ("the 75 MW above the firm grid through curtailment"), so it never reads as a
  battery replacing firm power.
- The Guide said the node report links to Large load; it did not. The report now has a "Size a large load" button.

## Known gaps

- Curtailment is a price proxy (top 177 hours of the load zone's real-time price by default). At a hub those hours sit near
  $100/MWh, so it gives many short events; a price trigger of a few hundred dollars gives fewer. ERCOT publishes nothing better.
- No sourced cost for reciprocating engines: generators use simple-cycle turbine figures. Value of earlier power has no
  public source: the default is a placeholder.
- Earnings are a perfect-foresight ceiling and treat prices as fixed; 4CP avoided is what the energy schedule happens to hold.
- 4CP may change: SB 6 requires the PUCT to amend the method by Dec 31, 2026 (12CP proposed in Project 58000).
- Ancillary services (`as=1`) use the built-in stacks, so they exist only for the 10 built-in nodes.
- Root stays on `/v6/`; no app code merged into `main`.
