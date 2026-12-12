import { describe, expect, it } from 'vitest';
import { LL_FIELDS } from '../config/largeload';
import { paramsHash, readParams, readTrigger } from './address';
import { DEFAULT_LOC } from './config';

describe('Large load address', () => {
  it('opens on the default node with every default from config', () => {
    const p = readParams('#/battery/large-load');
    expect(p.loc).toBe(DEFAULT_LOC);
    expect(p).toMatchObject({ lmw: LL_FIELDS.lmw.default, fmw: LL_FIELDS.fmw.default, bh: LL_FIELDS.bh.default, bs: LL_FIELDS.bs.default, cov: LL_FIELDS.cov.default, rf: LL_FIELDS.rf.default, vom: LL_FIELDS.vom.default, wait: LL_FIELDS.wait.default, as: false, year: null });
    expect(p.trig).toEqual({ mode: 'topHours', hours: LL_FIELDS.trig.defaultTopHours });
  });

  it('round-trips every input', () => {
    const p = readParams('#/battery/large-load?loc=COYOTE_ESS1&year=2025&lmw=300&fmw=90&bh=6&bs=0.6&cov=0.9&trig=p400&rf=50&as=1&vom=250000&wait=18');
    expect(p).toMatchObject({ loc: 'COYOTE_ESS1', year: 2025, lmw: 300, fmw: 90, bh: 6, bs: 0.6, cov: 0.9, rf: 50, as: true, vom: 250000, wait: 18 });
    expect(p.trig).toEqual({ mode: 'price', usdPerMwh: 400 });
    expect(readParams(paramsHash(p))).toEqual(p);
  });

  it('leaves values equal to their default out of the address, but always names the node', () => {
    expect(paramsHash(readParams('#/battery/large-load'))).toBe(`#/battery/large-load?loc=${DEFAULT_LOC}`);
    expect(paramsHash(readParams('#/battery/large-load?loc=HB_WEST&lmw=200'))).toBe('#/battery/large-load?loc=HB_WEST&lmw=200');
  });

  it('keeps odd values inside the bounds and the firm grid inside the load', () => {
    const p = readParams('#/battery/large-load?lmw=999999&fmw=oops&bs=7&rf=-4&wait=x&year=1800');
    expect(p.lmw).toBe(LL_FIELDS.lmw.max);
    expect(p.fmw).toBe(LL_FIELDS.fmw.default);
    expect(p.bs).toBe(LL_FIELDS.bs.max);
    expect(p.rf).toBe(0);
    expect(p.wait).toBe(LL_FIELDS.wait.default);
    expect(p.year).toBeNull();
    expect(readParams('#/battery/large-load?lmw=40&fmw=90').fmw).toBe(40);
  });

  it('reads the trigger as top hours or a price, and falls back on nonsense', () => {
    expect(readTrigger('h200')).toEqual({ mode: 'topHours', hours: 200 });
    expect(readTrigger('p250.5')).toEqual({ mode: 'price', usdPerMwh: 250.5 });
    expect(readTrigger('h99999')).toEqual({ mode: 'topHours', hours: LL_FIELDS.trig.maxTopHours });
    expect(readTrigger('p1')).toEqual({ mode: 'price', usdPerMwh: LL_FIELDS.trig.minUsdPerMwh });
    expect(readTrigger('banana')).toEqual({ mode: 'topHours', hours: LL_FIELDS.trig.defaultTopHours });
    expect(readTrigger(null)).toEqual({ mode: 'topHours', hours: LL_FIELDS.trig.defaultTopHours });
  });
});
