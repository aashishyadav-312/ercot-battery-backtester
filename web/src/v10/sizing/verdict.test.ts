import { describe, expect, it } from 'vitest';
import { crf, configCosts, optionCosts, swings, verdict, type VerdictInputs } from './verdict';

// 100 MW load, 25 MW firm: 75 MW of compute covered. Battery 75 MW / 200 MWh. CRF at 8% over 20 years = 0.1018522.
const base: VerdictInputs = {
  lmw: 100, fmw: 25, batteryMw: 75, batteryMwh: 200,
  batteryUsdPerKwh: 287.5, earningsUsdYr: 0, fourCpUsdYr: 0,
  genCapexUsdPerKw: 1300, genHeatRateBtuPerKwh: 9000, gasUsdPerMmbtu: 4, genFixedOmUsdPerMwYr: 13_500, genVarOmUsdPerMwh: 4.25,
  genEnergyMwh: 1000, vomUsdPerMwMonth: 100_000, waitMonths: 24, rate: 0.08, lifeYears: 20,
};

describe('crf', () => {
  it('matches the capital recovery factor and the zero-rate limit', () => {
    expect(crf(0.08, 20)).toBeCloseTo(0.1018522, 6);
    expect(crf(0, 20)).toBeCloseTo(0.05, 12);
  });
});

describe('verdict', () => {
  it('computes each option by hand', () => {
    const { costs, breakdown } = optionCosts(base);
    // Battery: 200 MWh x 1000 x $287.5 = $57.5M; x 0.1018522 = $5,856,502 a year; / 75 MW = $78,087 per MW-yr.
    expect(breakdown.battery.capital).toBeCloseTo(5_856_502, -1);
    expect(costs.battery).toBeCloseTo(78_086.7, 0);
    // Generators: 75,000 kW x $1,300 = $97.5M x 0.1018522 = $9,930,590; fuel 9 MMBtu/MWh x $4 x 1000 MWh = $36,000;
    // fixed O&M 75 x $13,500 = $1,012,500; variable $4.25 x 1000 = $4,250; total $10,983,340; / 75 = $146,444.
    expect(breakdown.generators.capital).toBeCloseTo(9_930_590, -1);
    expect(breakdown.generators).toMatchObject({ fuel: 36_000, fixedOm: 1_012_500, variableOm: 4_250 });
    expect(costs.generators).toBeCloseTo(146_444.5, 0);
    // Wait: $100,000 per MW-month x 24 months = $2.4M one-off, spread with the same CRF: $244,445 per MW a year.
    expect(costs.wait).toBeCloseTo(244_445.3, 0);
    expect(breakdown.coveredMw).toBe(75);
  });

  it('names the battery when it is cheapest, with the gap to the next', () => {
    const v = verdict(base);
    expect(v.cheapest).toBe('battery');
    expect(v.next).toBe('generators');
    expect(v.order).toEqual(['battery', 'generators', 'wait']);
    expect(v.gap).toBeCloseTo(146_444.5 - 78_086.7, 0);
  });

  it('names the generators when the battery is dear', () => {
    // $600/kWh: 200,000 kWh x 600 x 0.1018522 = $12.22M / 75 = $162,963 > $146,444.
    const v = verdict({ ...base, batteryUsdPerKwh: 600 });
    expect(v.cheapest).toBe('generators');
    expect(v.next).toBe('battery');
  });

  it('names waiting when earlier power is worth little', () => {
    // $1,000 x 24 = $24,000 per MW one-off, x 0.1018522 = $2,444 a year: beats both.
    const v = verdict({ ...base, vomUsdPerMwMonth: 1000 });
    expect(v.cheapest).toBe('wait');
    expect(v.costs.wait).toBeCloseTo(2_444.5, 0);
  });

  it('spreads the wait like capital, so a one-off loss smaller than the battery\'s lifetime cost wins', () => {
    // $10,000 x 24 = $240,000 one-off. The battery costs $78,087 a year, about $766,700 over 20 years at 8%, so waiting is cheaper:
    // $240,000 x 0.1018522 = $24,445 a year.
    const v = verdict({ ...base, vomUsdPerMwMonth: 10_000 });
    expect(v.cheapest).toBe('wait');
    expect(v.costs.wait).toBeCloseTo(24_444.5, 0);
  });

  it('subtracts earnings and 4CP from the battery', () => {
    // $3M a year of earnings and $0.75M of 4CP take the battery from $5,856,502 to $2,106,502: $28,087 per MW.
    const { costs } = optionCosts({ ...base, earningsUsdYr: 3_000_000, fourCpUsdYr: 750_000 });
    expect(costs.battery).toBeCloseTo(28_086.7, 0);
  });

  it('has no battery or generator cost when there is nothing to cover', () => {
    const v = verdict({ ...base, fmw: 100 });
    expect(v.cheapest).toBe('wait');
    expect(swings({ ...base, fmw: 100 })).toEqual([]);
  });

  it('builds the cost parts from config at low, mid and high', () => {
    const lo = configCosts('low');
    const hi = configCosts('high');
    const m = configCosts('mid');
    expect(lo.batteryUsdPerKwh).toBe(200);
    expect(hi.batteryUsdPerKwh).toBe(375);
    expect(m.batteryUsdPerKwh).toBe(287.5);
    expect(m.genCapexUsdPerKw).toBe(1300);
    expect(m.gasUsdPerMmbtu).toBe(4);
    expect(optionCosts({ ...base, ...lo }).costs.battery).toBeLessThan(optionCosts({ ...base, ...hi }).costs.battery);
  });
});

describe('swings', () => {
  it('ranks inputs by how far the answer moves and flags flips', () => {
    // Battery wins by $68,358. Generator capital is $132,408 per MW, so +-20% moves the margin by $52,963 in all. The battery cost
    // moves it by $31,235. The wait inputs do not move it: waiting is not the runner-up.
    const rows = swings(base);
    expect(rows[0].key).toBe('genCapexUsdPerKw');
    expect(rows[0].swing).toBeCloseTo(52_963, -1);
    expect(rows[0].flips).toBe(false);
    const bat = rows.find((r) => r.key === 'batteryUsdPerKwh')!;
    expect(bat.swing).toBeCloseTo(31_235, -1);
    expect(rows.find((r) => r.key === 'vomUsdPerMwMonth')!.swing).toBe(0);
    expect(rows.find((r) => r.key === 'earningsUsdYr')).toBeUndefined(); // zero input: skipped
  });

  it('flags an input that flips the winner', () => {
    // At $500/kWh the battery costs $135,803 per MW and generators $146,444: +20% on battery cost flips it.
    const rows = swings({ ...base, batteryUsdPerKwh: 500 });
    const bat = rows.find((r) => r.key === 'batteryUsdPerKwh')!;
    expect(bat.flips).toBe(true);
    expect(bat.cheapestHigh).toBe('generators');
    expect(bat.cheapestLow).toBe('battery');
  });
});
