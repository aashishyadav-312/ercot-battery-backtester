import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../../data/economics';
import { monthBlockRange, type YearValues } from '../../v7/range/ranges';
import { FIN_FIELDS } from '../config/finance';
import { beatShare, startingToll } from './cases';
import { defaultTerms, evaluateDeal, type DealInput } from './deal';

const VECTOR: YearValues = {
  2024: [3.1, 2.0, 4.5, 1.2, 6.0, 8.4, 12.5, 20.1, 9.0, 3.3, 2.2, 1.9],
  2025: [1.0, 6.5, 2.0, 0.8, 3.1, 4.4, 6.0, 9.9, 5.5, 2.0, 1.4, 1.1],
  2026: [2.2, 1.5, 3.0, 1.0, 2.6, 3.9, 7.1, 11.0, 4.2, 1.8, 0.9, null],
};

// A plausible node: yearly revenue $/kW-yr P90 / P50 / P10, a 2 h battery at the Economics defaults.
const RANGE = { p90: 90, p50: 130, p10: 175 };
const input = (over: Partial<DealInput> = {}): DealInput => ({
  range: RANGE,
  durationH: 2,
  assumptions: { ...DEFAULTS, costPerKwh: 250, powerCostPerKw: 60, fade: 0.02 },
  terms: defaultTerms(startingToll(RANGE.p90)),
  ...over,
});

describe('defaultTerms', () => {
  it('reads every default from the finance config, as fractions', () => {
    const t = defaultTerms(7);
    expect(t.tollPerKwMonth).toBe(7);
    expect(t.tollTermYears).toBe(FIN_FIELDS.tollTerm.default);
    expect(t.haircut).toBeCloseTo(FIN_FIELDS.haircutPct.default / 100, 12);
    expect(t.spreadMerchant).toBeCloseTo(FIN_FIELDS.spreadMerchantBps.default / 10_000, 12);
    expect(t.merchantSized).toBe('min');
  });
});

describe('evaluateDeal', () => {
  const r = evaluateDeal(input());
  it('builds one series per case over the project life', () => {
    for (const s of Object.values(r.series)) expect(s).toHaveLength(20);
    expect(r.series.p50[0]).toBe(130);
    expect(r.series.p50Lender[0]).toBeCloseTo(130 * 0.6, 10);
    expect(r.series.toll.slice(0, 7).every((v) => v === r.series.toll[0])).toBe(true);
    expect(r.series.toll[7]).toBe(r.series.p90[7]); // after the toll: the P90 tail, for sizing
  });
  it('merchant cases order P10 > P50 > P90, in revenue and in equity NPV', () => {
    expect(r.equity.p10.npv).toBeGreaterThan(r.equity.p50.npv);
    expect(r.equity.p50.npv).toBeGreaterThan(r.equity.p90.npv);
  });
  it('names the lesser merchant test as binding; the tolled loan is a separate deal', () => {
    expect(r.bindingCase).toBe(r.debt.p50.debt < r.debt.p90.debt ? 'p50' : 'p90');
    const big = evaluateDeal(input({ terms: { ...defaultTerms(1), tollTermYears: 20 } }));
    expect(big.debt.tolled.debt).toBeLessThan(Math.min(big.debt.p50.debt, big.debt.p90.debt)); // a tiny toll carries the least debt...
    expect(big.bindingCase).not.toBe('tolled'); // ...but it does not size the merchant loan
    for (const k of ['tolled', 'p50', 'p90'] as const) {
      expect(r.debt[k].debt).toBeGreaterThanOrEqual(0);
      expect(r.debtShare[k]).toBeCloseTo(r.debt[k].debt / r.netCapex, 12);
      for (const d of r.debt[k].dscrByYear) expect(d!).toBeGreaterThan(1);
    }
  });
  it('sizes tolled debt at the tolled coverage inside the toll and the P90 coverage after it', () => {
    const t = r.debt.tolled;
    const terms = defaultTerms(startingToll(RANGE.p90));
    const a = input().assumptions;
    // Year 1 cash is the toll less operating cost; its coverage is at least the required 1.20x.
    expect(t.dscrByYear[0]!).toBeGreaterThanOrEqual(terms.dscrTolled - 1e-9);
    const tail = (r.series.toll[8] - a.omPerKwYr) / t.payment;
    expect(tail).toBeGreaterThanOrEqual(terms.dscrP90 - 1e-9);
    expect(t.bindingYear).not.toBeNull();
  });
  it('says when the years after the toll set the tolled debt', () => {
    const short = evaluateDeal(input({ terms: { ...defaultTerms(8), tollTermYears: 15 } }));
    expect(short.tolledTailBinds).toBe(short.debt.tolled.bindingYear! > 15);
    expect(r.tolledTailBinds).toBe(r.debt.tolled.bindingYear! > 7);
  });
  it('merchant equity carries the lesser of the two merchant tests, or the one picked', () => {
    const p50 = evaluateDeal(input({ terms: { ...defaultTerms(8), merchantSized: 'p50' } }));
    expect(p50.bindingCase).toBe('p50');
    expect(p50.equity.p50.debt).toBeCloseTo(Math.min(p50.debt.p50.debt, p50.netCapex), 10);
    const p90 = evaluateDeal(input({ terms: { ...defaultTerms(8), merchantSized: 'p90' } }));
    expect(p90.bindingCase).toBe('p90');
    expect(p90.equity.p10.debt).toBeCloseTo(Math.min(p90.debt.p90.debt, p90.netCapex), 10);
    const lesser = Math.min(r.debt.p50.debt, r.debt.p90.debt);
    for (const k of ['p90', 'p50', 'p10'] as const) expect(r.equity[k].debt).toBeCloseTo(Math.min(lesser, r.netCapex), 10);
  });
  it('year-0 equity is cost after the credit less the debt', () => {
    for (const k of ['tolled', 'p90', 'p50', 'p10'] as const) {
      expect(r.equity[k].flows[0]).toBeCloseTo(-(r.netCapex - r.equity[k].debt), 10);
    }
    // 250 x 2 + 60 = 560, less the 30% credit
    expect(r.netCapex).toBeCloseTo(560 * 0.7, 10);
  });
  it('beat share is null without resampled years and matches beatShare with them', () => {
    expect(r.beatShare).toBeNull();
    const range = monthBlockRange(VECTOR)!;
    const withTotals = evaluateDeal(input({ range: { p90: range.p90, p50: range.p50, p10: range.p10, totals: range.totals } }));
    expect(withTotals.beatShare).toBe(beatShare(range.totals, withTotals.series.toll[0] / 12));
  });
  it('a higher toll never lowers tolled equity NPV', () => {
    let prev = -Infinity;
    for (const price of [0, 4, 8, 12, 16, 20]) {
      const npv = evaluateDeal(input({ terms: defaultTerms(price) })).equity.tolled.npv;
      expect(npv).toBeGreaterThanOrEqual(prev);
      prev = npv;
    }
  });
});

describe('break-even toll', () => {
  it('equals the closed form when there is no debt', () => {
    // No debt (coverage so high nothing can be borrowed), so the toll and merchant P50 differ only inside the toll term:
    // 12 x toll x A(r, term) = PV of P50 revenue over the term.
    const terms = { ...defaultTerms(5), dscrTolled: 1e9, dscrP50: 1e9, dscrP90: 1e9, tollTermYears: 5, discountRate: 0.1, itc: 0 };
    const res = evaluateDeal(input({ terms }));
    expect(res.equity.p50.debt).toBeLessThan(1e-6);
    let pv = 0;
    for (let t = 1; t <= 5; t++) pv += res.series.p50[t - 1] / 1.1 ** t;
    const annuity = (1 - 1.1 ** -5) / 0.1;
    expect(res.breakEvenToll!).toBeCloseTo(pv / (12 * annuity), 2);
    expect(Math.abs(res.breakEvenToll! - pv / (12 * annuity))).toBeLessThanOrEqual(0.005 + 1e-9);
  });
  it('is within a cent: a cent lower is worse than merchant P50, a cent higher is better', () => {
    const base = input();
    const be = evaluateDeal(base).breakEvenToll!;
    expect(be).toBeGreaterThan(0);
    const at = (price: number) => {
      const x = evaluateDeal(input({ terms: { ...base.terms, tollPerKwMonth: price } }));
      return x.equity.tolled.npv - x.equity.p50.npv;
    };
    expect(at(be - 0.01)).toBeLessThan(0);
    expect(at(be + 0.01)).toBeGreaterThan(0);
  });
  it('is null when no toll within the search limit matches merchant', () => {
    const rich = evaluateDeal(input({ range: { p90: 9000, p50: 12000, p10: 15000 } }));
    expect(rich.breakEvenToll).toBeNull();
  });
});
