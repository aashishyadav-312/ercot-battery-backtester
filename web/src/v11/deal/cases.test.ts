import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../../data/economics';
import { monthBlockRange, type YearValues } from '../../v7/range/ranges';
import { beatShare, haircutSeries, merchantSeries, startingToll, tolledSeries } from './cases';

// Test vector from docs/PLAN_V7.md: P90 44.20, P50 52.30, P10 62.40.
const VECTOR: YearValues = {
  2024: [3.1, 2.0, 4.5, 1.2, 6.0, 8.4, 12.5, 20.1, 9.0, 3.3, 2.2, 1.9],
  2025: [1.0, 6.5, 2.0, 0.8, 3.1, 4.4, 6.0, 9.9, 5.5, 2.0, 1.4, 1.1],
  2026: [2.2, 1.5, 3.0, 1.0, 2.6, 3.9, 7.1, 11.0, 4.2, 1.8, 0.9, null],
};

describe('merchantSeries', () => {
  const a = { ...DEFAULTS, lifeYears: 5, decline: 0.03, fade: 0, augYear: 0 };
  it('starts at the year-one figure with no haircut and declines each year', () => {
    const s = merchantSeries(a, 100);
    expect(s).toHaveLength(5);
    expect(s[0]).toBe(100);
    expect(s[1]).toBeCloseTo(97, 10);
    expect(s[2]).toBeCloseTo(94.09, 10); // 100 x 0.97^2
  });
  it('ignores the Economics haircut: the range is taken as it is', () => {
    expect(merchantSeries({ ...a, haircut: 0.5 }, 100)).toEqual(merchantSeries({ ...a, haircut: 0 }, 100));
  });
  it('applies capacity fade on top of the decline', () => {
    const s = merchantSeries({ ...a, fade: 0.02 }, 100);
    expect(s[2]).toBeCloseTo(100 * 0.97 ** 2 * 0.98 ** 2, 10);
  });
  it('lets augmentation restore capacity after its year', () => {
    const s = merchantSeries({ ...a, fade: 0.02, augYear: 2 }, 100);
    // Years 1 and 2 fade as usual; year 3 is back to full capacity after the year-2 augmentation.
    expect(s[2]).toBeCloseTo(100 * 0.97 ** 2, 10);
  });
});

describe('haircutSeries and tolledSeries', () => {
  it('takes the haircut off every year', () => {
    expect(haircutSeries([100, 50], 0.4)).toEqual([60, 30]);
    expect(haircutSeries([100], 2)).toEqual([0]);
  });
  it('pays the toll flat for its term, then the tail', () => {
    expect(tolledSeries(10, 2, [1, 2, 3, 4])).toEqual([120, 120, 3, 4]);
    expect(tolledSeries(10, 0, [1, 2])).toEqual([1, 2]);
    expect(tolledSeries(10, 9, [1, 2])).toEqual([120, 120]);
  });
});

describe('beatShare', () => {
  const totals = [10, 20, 30, 40];
  it('counts resampled years above a year of the toll', () => {
    expect(beatShare(totals, 2)).toBe(0.5); // 24 a year: 30 and 40 beat it
    expect(beatShare(totals, 0)).toBe(1);
    expect(beatShare(totals, 100)).toBe(0);
  });
  it('is strict: a year equal to the toll does not beat it', () => {
    expect(beatShare(totals, 2.5)).toBe(0.25); // 30 a year: only 40 is greater
  });
  it('is null with no resampled years', () => {
    expect(beatShare([], 5)).toBeNull();
  });
  it('matches a brute-force count on the v7 test vector', () => {
    const r = monthBlockRange(VECTOR)!;
    for (const toll of [0, 3, 3.7, r.p50 / 12, r.p10 / 12, 10]) {
      const brute = Array.from(r.totals).filter((v) => v > toll * 12).length / r.totals.length;
      expect(beatShare(r.totals, toll)).toBe(brute);
    }
    // The published P-values are rounded and the totals have ties, so only roughly: about 90% of years beat the P90 (downside)
    // year, about half beat the P50, about 10% beat the P10 (upside) year; and a higher toll is never beaten more often.
    expect(beatShare(r.totals, r.p90 / 12)!).toBeCloseTo(0.9, 1);
    expect(beatShare(r.totals, r.p50 / 12)!).toBeCloseTo(0.5, 1);
    expect(beatShare(r.totals, r.p10 / 12)!).toBeCloseTo(0.1, 1);
    expect(beatShare(r.totals, 4)!).toBeGreaterThanOrEqual(beatShare(r.totals, 5)!);
  });
});

describe('startingToll', () => {
  it('is the P90 year-one revenue over 12, cut down to a tenth, never above it', () => {
    expect(startingToll(44.2)).toBe(3.6); // 3.683 per month
    expect(startingToll(120)).toBe(10);
    expect(startingToll(0)).toBe(0);
    for (const p90 of [44.2, 83.37, 150.01, 211]) expect(startingToll(p90) * 12).toBeLessThanOrEqual(p90);
  });
});
