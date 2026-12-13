// Deal maths, part 2: how much debt a case carries. The largest level yearly payment such that, in every year of the tenor,
// payment x required coverage <= cash available for debt service (CFADS). Debt is that payment over the tenor at the
// case's interest rate, paid at year end. Plan: docs/PLAN_V11.md, "Debt sizing (exact)".
import { annuityFactor } from '../../data/economics';

export interface DebtSize {
  /** Debt capacity, $ per kW. Zero when some year of the tenor has no cash to cover. */
  debt: number;
  /** Level yearly payment, $ per kW. */
  payment: number;
  /** Year (1-based) whose cash divided by its coverage is smallest: the year that sets the payment. Null with no tenor. */
  bindingYear: number | null;
  /** Years of debt. */
  tenor: number;
  /** Interest rate as a fraction. */
  rate: number;
  /** Coverage actually achieved in each year of the tenor: CFADS over the payment (null when the payment is 0). */
  dscrByYear: (number | null)[];
}

/** Payment that repays `debt` over `tenor` years at `rate`, level, year end. */
export const levelPayment = (debt: number, rate: number, tenor: number) => (tenor > 0 ? debt / annuityFactor(rate, tenor) : 0);

/**
 * Size debt for one case. `cfads[y-1]` is cash available for debt service in year y ($/kW: revenue less operating cost);
 * `dscr` is the coverage the lender requires, one number or one per year. Only the first `tenor` years count.
 */
export function sizeDebt(cfads: number[], dscr: number | number[], rate: number, tenor: number): DebtSize {
  const years = Math.max(0, Math.min(Math.round(tenor), cfads.length));
  const need = (y: number) => (Array.isArray(dscr) ? dscr[y] : dscr);
  let best = Infinity;
  let bindingYear: number | null = null;
  for (let y = 0; y < years; y++) {
    const cap = cfads[y] / need(y);
    if (cap < best) { best = cap; bindingYear = y + 1; }
  }
  const payment = years > 0 && best > 0 ? best : 0;
  const debt = payment * annuityFactor(rate, years);
  return {
    debt,
    payment,
    bindingYear,
    tenor: years,
    rate,
    dscrByYear: Array.from({ length: years }, (_, y) => (payment > 0 ? cfads[y] / payment : null)),
  };
}
