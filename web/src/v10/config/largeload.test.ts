import { describe, expect, it } from 'vitest';
import dcRules from '../../custom/config/datacenter_rules.json';
import { LARGE_LOAD, LL_COSTS, LL_FIELDS, LL_FOURCP, LL_RULES, sourcedEntries } from './largeload';

const URL_RE = /^https:\/\/[^\s]+$/;
const DATE_RE = /^\d{4}-\d{2}(-\d{2})?$/;

describe('large load config', () => {
  const entries = sourcedEntries();

  it('finds the sourced entries the plan asks for', () => {
    const paths = entries.map(([p]) => p);
    for (const need of [
      'rules.sb6Threshold', 'rules.sb6Backup', 'rules.ercotCurtailment', 'rules.pclr', 'rules.colocation',
      'costs.battery', 'costs.generator', 'costs.gasPrice', 'fourCp.ratePerKwPer4cp', 'curtailmentProxy', 'frame.fleetRevenue',
    ]) expect(paths, need).toContain(need);
  });

  it('gives every entry an https source and a dated asOf', () => {
    for (const [path, e] of entries) {
      const srcs = ('sources' in e ? e.sources : [e.source]) as string[];
      expect(srcs.length, path).toBeGreaterThan(0);
      for (const s of srcs) expect(s, `${path} source`).toMatch(URL_RE);
      expect(String(e.asOf), `${path} asOf`).toMatch(DATE_RE);
    }
  });

  it('flags every derived or unverified number as an assumption', () => {
    expect(LL_COSTS.battery.assumption).toBe(true);
    expect(LL_COSTS.generator.assumption).toBe(true);
    expect(LL_COSTS.gasPrice.assumption).toBe(true);
    expect(LL_FOURCP.assumption).toBe(true);
    expect(LARGE_LOAD.curtailmentProxy.assumption).toBe(true);
    expect(LARGE_LOAD.inputs.assumption).toBe(true);
  });

  it('keeps the shared rule numbers equal to the v4 Data Center config', () => {
    expect(LL_FOURCP.value).toBe(dcRules.fourCp.defaultRatePerKwPer4cp.value);
    expect(LL_RULES.sb6Threshold.valueMw).toBe(dcRules.sb6.provisions.find((p) => p.id === 'threshold')!.valueMw);
  });

  it('has ordered ranges and defaults inside their bounds', () => {
    expect(LL_COSTS.battery.lowUsdPerKwh).toBeLessThan(LL_COSTS.battery.highUsdPerKwh);
    expect(LL_COSTS.generator.capexLowUsdPerKw).toBeLessThan(LL_COSTS.generator.capexHighUsdPerKw);
    for (const [k, f] of Object.entries(LL_FIELDS)) {
      const d = f as Record<string, unknown>;
      if (typeof d.default === 'number' && typeof d.min === 'number' && typeof d.max === 'number') {
        expect(d.default as number, k).toBeGreaterThanOrEqual(d.min);
        expect(d.default as number, k).toBeLessThanOrEqual(d.max);
      }
    }
    expect(LL_FIELDS.fmw.default).toBeLessThanOrEqual(LL_FIELDS.lmw.default);
    expect(LL_FIELDS.rf.options).toEqual([0, 25, 50, 75, 100]);
    expect(LL_FIELDS.trig.defaultTopHours).toBe(LARGE_LOAD.curtailmentProxy.defaultTopHours);
  });

  it('keeps the honest frame sentence with its one token', () => {
    expect(LARGE_LOAD.frame.honest.text).toContain('{earnShare}');
    expect(LARGE_LOAD.frame.honest.text.toLowerCase()).toContain('hours, not months');
  });
});
