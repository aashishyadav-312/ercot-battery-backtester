import { describe, expect, it } from 'vitest';
import { levelPayment, sizeDebt } from './debt';

// Hand check (also in docs/v11-progress-1.md). Three years, 10% interest, 1.25x coverage.
// Revenue 60, 50, 40 less operating cost 10 gives cash 50, 40, 30. Cash over coverage: 40, 32, 24.
// The payment is the smallest, 24, set by year 3. Annuity factor: (1 - 1.1^-3) / 0.1 = 2.486852. Debt = 24 x 2.486852 = 59.6844.
describe('sizeDebt, hand-checked three-year case', () => {
  const d = sizeDebt([50, 40, 30], 1.25, 0.1, 3);
  it('sets the payment from the tightest year', () => {
    expect(d.payment).toBe(24);
    expect(d.bindingYear).toBe(3);
    expect(d.tenor).toBe(3);
  });
  it('capacity is the payment times the annuity factor', () => {
    expect(d.debt).toBeCloseTo(59.6844, 3);
  });
  it('reports the coverage reached in each year', () => {
    expect(d.dscrByYear[0]).toBeCloseTo(50 / 24, 10);
    expect(d.dscrByYear[1]).toBeCloseTo(40 / 24, 10);
    expect(d.dscrByYear[2]).toBeCloseTo(1.25, 10);
    for (const v of d.dscrByYear) expect(v!).toBeGreaterThanOrEqual(1.25 - 1e-12);
  });
  it('repays exactly: the payment over the tenor has present value equal to the debt', () => {
    let pv = 0;
    for (let t = 1; t <= 3; t++) pv += d.payment / 1.1 ** t;
    expect(pv).toBeCloseTo(d.debt, 10);
    expect(levelPayment(d.debt, 0.1, 3)).toBeCloseTo(d.payment, 10);
  });
});

describe('sizeDebt, other cases', () => {
  it('uses a coverage for each year when given a list', () => {
    // Cash 40, 40, 20; coverage 1.2, 1.2, 1.15: caps 33.33, 33.33, 17.39. Year 3 binds.
    const d = sizeDebt([40, 40, 20], [1.2, 1.2, 1.15], 0.05, 3);
    expect(d.payment).toBeCloseTo(20 / 1.15, 10);
    expect(d.bindingYear).toBe(3);
  });
  it('only looks at the years of the tenor', () => {
    const d = sizeDebt([50, 40, 30], 1.25, 0.1, 2); // year 3 is past the tenor
    expect(d.payment).toBe(32);
    expect(d.bindingYear).toBe(2);
    expect(d.dscrByYear).toHaveLength(2);
  });
  it('is capped by the length of the series', () => {
    expect(sizeDebt([50, 40], 1.25, 0.1, 10).tenor).toBe(2);
  });
  it('is zero when any year of the tenor has no cash', () => {
    const d = sizeDebt([50, -5, 30], 1.25, 0.1, 3);
    expect(d.debt).toBe(0);
    expect(d.payment).toBe(0);
    expect(d.bindingYear).toBe(2);
    expect(d.dscrByYear).toEqual([null, null, null]);
  });
  it('handles a zero rate and no tenor', () => {
    expect(sizeDebt([30, 30], 1.5, 0, 2).debt).toBe(40); // payment 20 x 2 years
    const none = sizeDebt([30], 1.5, 0.1, 0);
    expect(none.debt).toBe(0);
    expect(none.bindingYear).toBeNull();
  });
  it('more required coverage means less debt', () => {
    const cash = [50, 45, 40, 35];
    expect(sizeDebt(cash, 1.4, 0.07, 4).debt).toBeLessThan(sizeDebt(cash, 1.15, 0.07, 4).debt);
  });
});
