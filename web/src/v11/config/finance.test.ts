import { describe, expect, it } from 'vitest';
import {
  FINANCE, FIN_COVERAGE, FIN_DEBT, FIN_FIELDS, FIN_HAIRCUT, FIN_RETURNS, FIN_TAX, FIN_TOLL, sourcedEntries,
} from './finance';

const URL_RE = /^https:\/\/[^\s]+$/;
const DATE_RE = /^\d{4}-\d{2}(-\d{2})?$/;

describe('deal finance config', () => {
  const entries = sourcedEntries();

  it('finds the sourced entries the plan asks for', () => {
    const paths = entries.map(([p]) => p);
    for (const need of [
      'caveat', 'merchantHaircut', 'coverage.tolled', 'coverage.merchantP50', 'coverage.merchantP90', 'debt.sizedCase',
      'debt.tenorYears', 'debt.baseRate', 'debt.spreadBps', 'debt.gearingCheck', 'tax.itc', 'tax.simplification',
      'toll.termYears', 'toll.market', 'toll.price', 'returns.discountRatePct',
    ]) expect(paths, need).toContain(need);
  });

  it('gives every entry an https source and a dated asOf', () => {
    for (const [path, e] of entries) {
      const srcs = ('sources' in e ? e.sources : [e.source]) as string[];
      expect(srcs.length, path).toBeGreaterThan(0);
      for (const s of srcs) expect(s, `${path} source`).toMatch(URL_RE);
      expect(String(e.asOf), `${path} asOf`).toMatch(DATE_RE);
      expect(String(e.checked), `${path} checked`).toMatch(DATE_RE);
      expect(typeof e.text, `${path} text`).toBe('string');
    }
  });

  it('flags every pick, derived number and placeholder as an assumption, and no published rule', () => {
    for (const a of [
      FIN_HAIRCUT, FIN_COVERAGE.merchantP50, FIN_COVERAGE.merchantP90, FIN_DEBT.sizedCase, FIN_DEBT.tenorYears, FIN_DEBT.baseRate,
      FIN_DEBT.spreadBps, FIN_TAX.itc, FIN_TAX.simplification, FIN_TOLL.price, FIN_RETURNS.discountRatePct, FINANCE.inputs,
    ]) expect(a.assumption).toBe(true);
    // The tolled 1.20x P90 ratio and the toll term example are stated by the source as they are.
    expect('assumption' in FIN_COVERAGE.tolled).toBe(false);
    expect('assumption' in FIN_TOLL.termYears).toBe(false);
  });

  it('keeps defaults inside published ranges and bounds', () => {
    expect(FIN_HAIRCUT.lowPct).toBeLessThan(FIN_HAIRCUT.highPct);
    expect(FIN_HAIRCUT.defaultPct).toBeGreaterThanOrEqual(FIN_HAIRCUT.lowPct);
    expect(FIN_HAIRCUT.defaultPct).toBeLessThanOrEqual(FIN_HAIRCUT.highPct);
    const p50 = FIN_COVERAGE.merchantP50, p90 = FIN_COVERAGE.merchantP90;
    expect(p50.value).toBeGreaterThanOrEqual(p50.lowValue);
    expect(p50.value).toBeLessThanOrEqual(p50.highValue);
    expect(p90.value).toBeGreaterThanOrEqual(p90.lowValue);
    expect(p90.value).toBeLessThanOrEqual(p90.highValue);
    for (const s of [FIN_DEBT.spreadBps.tolled, FIN_DEBT.spreadBps.merchant]) {
      expect(s.defaultBps).toBeGreaterThanOrEqual(s.lowBps);
      expect(s.defaultBps).toBeLessThanOrEqual(s.highBps);
    }
    expect(FIN_RETURNS.discountRatePct.default).toBeGreaterThanOrEqual(FIN_RETURNS.discountRatePct.lowPct);
    expect(FIN_RETURNS.discountRatePct.default).toBeLessThanOrEqual(FIN_RETURNS.discountRatePct.highPct);
    for (const [k, f] of Object.entries(FIN_FIELDS)) {
      const d = f as Record<string, unknown>;
      if (typeof d.default === 'number') {
        expect(d.default as number, k).toBeGreaterThanOrEqual(d.min as number);
        expect(d.default as number, k).toBeLessThanOrEqual(d.max as number);
      }
    }
  });

  it('agrees with itself: field defaults equal the entry defaults', () => {
    expect(FIN_FIELDS.haircutPct.default).toBe(FIN_HAIRCUT.defaultPct);
    expect(FIN_FIELDS.dscrTolled.default).toBe(FIN_COVERAGE.tolled.value);
    expect(FIN_FIELDS.dscrP50.default).toBe(FIN_COVERAGE.merchantP50.value);
    expect(FIN_FIELDS.dscrP90.default).toBe(FIN_COVERAGE.merchantP90.value);
    expect(FIN_FIELDS.tenor.default).toBe(FIN_DEBT.tenorYears.default);
    expect(FIN_FIELDS.baseRatePct.default).toBe(FIN_DEBT.baseRate.valuePct);
    expect(FIN_FIELDS.spreadTolledBps.default).toBe(FIN_DEBT.spreadBps.tolled.defaultBps);
    expect(FIN_FIELDS.spreadMerchantBps.default).toBe(FIN_DEBT.spreadBps.merchant.defaultBps);
    expect(FIN_FIELDS.itcPct.default).toBe(FIN_TAX.itc.defaultPct);
    expect(FIN_FIELDS.discountPct.default).toBe(FIN_RETURNS.discountRatePct.default);
    expect(FIN_FIELDS.tollTerm.default).toBe(FIN_TOLL.termYears.default);
    expect(FIN_FIELDS.tollPrice.max).toBe(FIN_TOLL.price.max);
  });

  it('does not use words the shared vocabulary retired or promise a forecast', () => {
    const words = JSON.stringify(FINANCE, (k, v) => (k === 'source' || k === 'sources' ? undefined : v)); // URLs excluded
    expect(words).not.toMatch(/kW-year/);
    expect(words).not.toMatch(/forecast|prediction/i);
  });
});
