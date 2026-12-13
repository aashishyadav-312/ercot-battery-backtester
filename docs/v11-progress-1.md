STATUS: done

# V11 Step 1: deal maths (branch `v11-1-maths`)

Pure functions in `web/src/v11/deal/`, no React, no data loading. Step 2 imports `evaluateDeal` and `defaultTerms` from `deal.ts`.

- `cases.ts`: `merchantSeries` (year-one figure, decline and fade, no haircut), `haircutSeries`, `tolledSeries`, `beatShare(totals, toll)`, `startingToll(p90)`.
- `debt.ts`: `sizeDebt(cfads, dscr, rate, tenor)`, `levelPayment`. Debt = smallest yearly (cash / coverage) as a level payment over the tenor.
- `returns.ts`: `equityReturns`, `solveToll` (bisection, cent), `netCapexPerKw`. Reuses `npv`, `irr`, `installedPerKw` from `data/economics.ts`.
- `deal.ts`: `evaluateDeal({ range, durationH, assumptions, terms })` returns series, debt per case, `bindingCase`, `tolledTailBinds`, `debtShare`, equity (tolled, P90, P50, P10), `beatShare`, `breakEvenToll`.
- Additive: `augmentationInYear` in `data/economics.ts` (cashFlows now calls it, outputs unchanged); `model` entry and `FIN_MODEL` in `v11/config/finance.*`.

## Hand check (debt.test.ts)

Three years, 10%, 1.25x. Revenue 60, 50, 40, operating cost 10: cash 50, 40, 30. Cash / 1.25 = 40, 32, 24. Payment 24, year 3 binds.
Annuity factor (1 - 1.1^-3) / 0.1 = 2.486852. Debt 24 x 2.486852 = 59.6844. Coverage reached 2.083, 1.667, 1.25.
Equity check (returns.test.ts): cost 200, revenue 100, 90, 80, cost 10: flows -200, 90, 80, 70; NPV at 10% = 81.818 + 66.116 + 52.592 - 200 = 0.5259. Debt 100 at the same 10% leaves NPV unchanged.
Beat share (cases.test.ts): totals 10, 20, 30, 40; toll 2/month = 24 a year: 30 and 40 beat it, 0.5; toll 2.5 = 30: strictly greater, 0.25; plus a brute-force count on the v7 test vector.

## Decisions (all in `finance.json` model, flagged assumption)

1. Merchant equity cases take the range as it is (haircut 0); the lender haircut cuts only the P50 sizing case. The P90 sizing case has none.
2. Toll is flat and does not fade. After its term, the tolled case earns merchant P50 in equity returns and merchant P90 (at the P90 coverage, tolled rate) when sizing debt.
3. Augmentation is paid by equity and is not in the cash that services debt.
4. Debt is level year-end payments, capped at cost after the credit in equity flows. Tolled debt uses the tolled spread, merchant debt the merchant spread. Merchant equity cases share one loan, sized on `merchantSized` (default P90).
5. Equity IRR is null when no equity goes in at year 0. Equity NPV discounts at one rate for every case.
6. `bindingCase` = the case with the least debt. `tolledTailBinds` flags when a year after the toll sets tolled debt (it does at the defaults: a 7-year toll with 15-year debt), so Step 2 should say a higher toll does not raise debt there.
7. Break-even: tolled equity NPV (own toll, own debt) = merchant P50 equity NPV; null if even $100/kW-month falls short, 0 if a free toll already reaches it.

## Tests

`npx vitest run src/v11` (cases, debt, returns, deal; 42 new tests), plus `data/economics.test.ts`, `copy`, `shell/numbers.test.ts` unchanged and passing.

## Unverified

Nothing here has been compared with a lender model; every convention is on the Deal page's "assumption" list. Step 2 must label P90 (downside), P50, P10 (upside) on first use.
