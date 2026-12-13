import { describe, expect, it } from 'vitest';
import { DEFAULTS, capacityFactor, cashFlows, compute, tollPerKwMonth, tornado, type Assumptions, type Resource } from '../../data/economics';
import { bestLength, cumulative, lengthRows, runRevenue, type LengthRow, type RunRevenue } from './sizing';
import { whatIfNote } from './text';
import type { Run } from '../../data/types';

const RES: Resource = { durationH: 2, revenuePerKwYr: 120, cyclesPerYear: 300 };
const rev = (pf: number): RunRevenue => ({ pf, cyclesPf: 300, annualized: false, first: '2025-01-01', last: '2025-12-31' });

describe('power cost (hand-checked)', () => {
  // d = 2 h, energy $100/kWh, power $50/kW, no tax credit, O&M or augmentation, 2-year life, 10%, revenue $150/kW-yr kept in full.
  // Year 0: -(100 x 2 + 50) = -250. Years 1 and 2: +150 each.
  // NPV = -250 + 150 / 1.1 + 150 / 1.21 = -250 + 136.3636 + 123.9669 = 10.3306 $/kW.
  // Breakeven energy cost: PV after year 0 = 260.3306, so c = (260.3306 - 50) / 2 = 105.1653 $/kWh.
  const a: Assumptions = { costPerKwh: 100, powerCostPerKw: 50, omPerKwYr: 0, augCostPerKwh: 0, augYear: 0, lifeYears: 2, discountRate: 0.1, itc: 0, haircut: 0, decline: 0 };
  const r: Resource = { durationH: 2, revenuePerKwYr: 150, cyclesPerYear: 300 };
  it('adds the power cost to year 0', () => {
    expect(cashFlows(a, r)).toEqual([-250, 150, 150]);
    expect(compute(a, r).netCapex).toBe(250);
  });
  it('gives the hand-checked NPV and breakeven', () => {
    const out = compute(a, r);
    expect(out.npv).toBeCloseTo(10.3306, 4);
    expect(out.breakevenCapexPerKwh).toBeCloseTo(105.1653, 4);
    expect(compute({ ...a, costPerKwh: out.breakevenCapexPerKwh! }, r).npv).toBeCloseTo(0, 9);
  });
  it('takes the tax credit off the power cost too', () => {
    expect(cashFlows({ ...a, itc: 0.3 }, r)[0]).toBeCloseTo(-175, 9);
    const out = compute({ ...a, itc: 0.3 }, r);
    expect(compute({ ...a, itc: 0.3, costPerKwh: out.breakevenCapexPerKwh! }, r).npv).toBeCloseTo(0, 9);
  });
  it('power cost 0 gives exactly the old numbers', () => {
    expect(compute({ ...DEFAULTS, powerCostPerKw: 0 }, RES)).toEqual(compute(DEFAULTS, RES));
  });
});

describe('capacity fade', () => {
  it('fade 0 reproduces today\'s numbers exactly', () => {
    expect(compute({ ...DEFAULTS, fade: 0 }, RES)).toEqual(compute(DEFAULTS, RES));
    expect(tornado({ ...DEFAULTS, fade: 0, powerCostPerKw: 0 }, RES)).toEqual(tornado(DEFAULTS, RES));
  });
  it('shrinks revenue in proportion and augmentation restores it', () => {
    const a = { ...DEFAULTS, fade: 0.1, augYear: 3, haircut: 0, decline: 0, omPerKwYr: 0, augCostPerKwh: 0, lifeYears: 5 };
    expect([1, 2, 3, 4, 5].map((t) => capacityFactor(a, t))).toEqual([1, 0.9, 0.81, 1, 0.9]);
    expect(cashFlows(a, RES).slice(1).map((v) => +v.toFixed(6))).toEqual([120, 108, 97.2, 120, 108]);
  });
  it('lowers NPV and raises levelized cost', () => {
    const a = compute(DEFAULTS, RES);
    const b = compute({ ...DEFAULTS, fade: 0.02 }, RES);
    expect(b.npv).toBeLessThan(a.npv);
    expect(b.lcosPerMwh!).toBeGreaterThan(a.lcosPerMwh!);
  });
  it('adds a tornado row only when set', () => {
    expect(tornado(DEFAULTS, RES).some((r) => r.key === 'fade' || r.key === 'power')).toBe(false);
    const keys = tornado({ ...DEFAULTS, fade: 0.02, powerCostPerKw: 100 }, RES).map((r) => r.key);
    expect(keys).toContain('fade');
    expect(keys).toContain('power');
  });
});

describe('toll equivalent', () => {
  it('is year-one revenue over 12', () => {
    expect(tollPerKwMonth(120)).toBe(10);
  });
});

describe('best length', () => {
  const results = [0.5, 1, 2, 4, 8].map((d, i) => ({ durationH: d, revenue: rev([40, 70, 110, 150, 170][i]) }));
  it('picks the duration with the highest NPV', () => {
    const rows = lengthRows(results, DEFAULTS);
    const best = bestLength(rows)!;
    expect(best.npv).toBe(Math.max(...rows.map((r) => r.npv)));
    for (const r of rows) expect(r.npv).toBeCloseTo(compute(DEFAULTS, { durationH: r.durationH, revenuePerKwYr: r.revenuePerKwYr, cyclesPerYear: 300 }).npv, 9);
  });
  it('moves to a longer battery when cost shifts to power', () => {
    const cheapEnergy = { ...DEFAULTS, costPerKwh: 60, powerCostPerKw: 400 };
    const a = bestLength(lengthRows(results, { ...DEFAULTS, costPerKwh: 200 }))!;
    const b = bestLength(lengthRows(results, cheapEnergy))!;
    expect(b.durationH).toBeGreaterThan(a.durationH);
  });
  it('breaks a tie toward the shorter battery, and skips durations not solved yet', () => {
    const rows: LengthRow[] = [{ durationH: 4, revenuePerKwYr: 1, npv: 5, irr: null, breakevenPerKwh: null }, { durationH: 1, revenuePerKwYr: 1, npv: 5, irr: null, breakevenPerKwh: null }];
    expect(bestLength(rows)!.durationH).toBe(1);
    expect(bestLength([])).toBeNull();
    expect(lengthRows([{ durationH: 1 }, { durationH: 2, revenue: rev(100) }], DEFAULTS).map((r) => r.durationH)).toEqual([2]);
  });
});

describe('cumulative', () => {
  it('sums the flows', () => {
    expect(cumulative([-100, 30, 40, 50])).toEqual([-100, -70, -30, 20]);
  });
});

describe('what the run says', () => {
  it('reads revenue, cycles and the period from a run', () => {
    const run = { metrics: { revenue_per_kw_year: 100, da_rt_revenue_per_kw_year: 70, cycles_per_year: 320, annualized: true }, daily: { date: ['2026-01-01', '2026-10-30'] } } as unknown as Run;
    expect(runRevenue(run)).toEqual({ pf: 100, cyclesPf: 320, annualized: true, first: '2026-01-01', last: '2026-10-30' });
  });
  it('says what-if, not forecast', () => {
    expect(whatIfNote({ spreadScale: 1 })).toBeNull();
    expect(whatIfNote({ spreadScale: 0.7 })).toBe('What-if on past prices, not a forecast: daily spreads at 70%.');
  });
});
