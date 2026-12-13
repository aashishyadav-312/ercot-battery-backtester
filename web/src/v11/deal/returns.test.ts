import { describe, expect, it } from 'vitest';
import { DEFAULTS, type Assumptions } from '../../data/economics';
import { equityReturns, netCapexPerKw, solveToll } from './returns';

// Hand check. Cost $100/kWh x 2 h = $200/kW, no tax credit, no augmentation, 3 years, operating cost $10.
const A: Assumptions = { ...DEFAULTS, costPerKwh: 100, omPerKwYr: 10, lifeYears: 3, augYear: 0, itc: 0, discountRate: 0.1, decline: 0, haircut: 0 };
const base = { revenue: [100, 90, 80], durationH: 2, assumptions: A, discountRate: 0.1, rate: 0.1, tenor: 3 };

describe('equityReturns', () => {
  it('all equity: flows are revenue less operating cost, NPV at 10% is 0.5259', () => {
    const e = equityReturns({ ...base, debt: 0 });
    expect(e.flows).toEqual([-200, 90, 80, 70]);
    // 90/1.1 + 80/1.21 + 70/1.331 = 81.8182 + 66.1157 + 52.5920 = 200.5259
    expect(e.npv).toBeCloseTo(0.5259, 3);
    expect(e.irr!).toBeGreaterThan(0.1);
    expect(e.irr!).toBeLessThan(0.11);
    expect(e.equity).toBe(200);
  });
  it('with debt: year 0 is the equity, each year pays the level debt service', () => {
    // Debt 100 over 3 years at 10%: payment 100 / 2.486852 = 40.2115.
    const e = equityReturns({ ...base, debt: 100 });
    expect(e.payment).toBeCloseTo(40.2115, 3);
    expect(e.flows[0]).toBe(-100);
    expect(e.flows[1]).toBeCloseTo(90 - 40.2115, 3);
    expect(e.flows[3]).toBeCloseTo(70 - 40.2115, 3);
    // Borrowing at exactly the discount rate leaves NPV unchanged.
    expect(e.npv).toBeCloseTo(0.5259, 3);
  });
  it('takes the tax credit off the cost and subtracts augmentation in its year', () => {
    const e = equityReturns({ ...base, debt: 0, assumptions: { ...A, itc: 0.3, augYear: 2, augCostPerKwh: 5 } });
    expect(netCapexPerKw({ ...A, itc: 0.3 }, 2)).toBe(140);
    expect(e.flows).toEqual([-140, 90, 70, 70]); // year 2: 80 - 10 - 5 x 2 h
  });
  it('never borrows more than the cost after the credit', () => {
    const e = equityReturns({ ...base, debt: 500 });
    expect(e.debt).toBe(200);
    expect(e.equity).toBe(0);
    expect(e.irr).toBeNull();
  });
  it('has no IRR when the flows never turn positive', () => {
    expect(equityReturns({ ...base, revenue: [5, 5, 5], debt: 0 }).irr).toBeNull();
  });
  it('treats years past the tenor as debt-free', () => {
    const e = equityReturns({ ...base, debt: 100, tenor: 2 });
    expect(e.flows[3]).toBe(70);
  });
});

describe('solveToll', () => {
  it('finds the root to the cent', () => {
    expect(solveToll((x) => 3 * x - 6, 0)).toBe(2);
    expect(solveToll((x) => x * x, 10)).toBe(3.16); // sqrt(10) = 3.1623
  });
  it('is zero when a free toll already reaches the target, null when the limit does not', () => {
    expect(solveToll((x) => x + 5, 3)).toBe(0);
    expect(solveToll((x) => x, 1000, 100)).toBeNull();
  });
});
