import highsLoader from 'highs';
import { describe, expect, it } from 'vitest';
import { optimizeDay } from '../../custom/dispatch';
import { NO_WHATIF, isBaseWhatIf, parseWhatIf, scaleDay, whatIfQuery } from './whatif';

describe('scaleDay', () => {
  it('returns the same array at s = 1, so the base run is reproduced exactly', () => {
    const p = new Float64Array([0.1, 0.2, 0.7]);
    expect(scaleDay(p, 1)).toBe(p);
  });

  it('scales around the daily mean (hand-checked 3-interval day, s = 0.5)', () => {
    // mean 30: 10 -> 20, 20 -> 25, 60 -> 45
    expect([...scaleDay(new Float64Array([10, 20, 60]), 0.5)]).toEqual([20, 25, 45]);
    // s = 0 flattens the day to its mean; the input is not changed
    const p = new Float64Array([10, 20, 60]);
    expect([...scaleDay(p, 0)]).toEqual([30, 30, 30]);
    expect([...p]).toEqual([10, 20, 60]);
  });

  it('a 1 MW / 1 MWh lossless battery earns the scaled spread on that day', async () => {
    const highs = await highsLoader();
    const base = optimizeDay(highs, new Float64Array([10, 20, 60]), 1, 1, 1, 1, 0, 0);
    const half = optimizeDay(highs, scaleDay(new Float64Array([10, 20, 60]), 0.5), 1, 1, 1, 1, 0, 0);
    expect(base.revenue).toBeCloseTo(50, 9); // buy at 10, sell at 60
    expect(half.revenue).toBeCloseTo(25, 9); // buy at 20, sell at 45
  });
});

describe('URL form', () => {
  it('missing or unreadable values mean no change', () => {
    expect(parseWhatIf('')).toEqual(NO_WHATIF);
    expect(parseWhatIf('ws=abc&wd=')).toEqual(NO_WHATIF);
    expect(isBaseWhatIf(parseWhatIf('loc=HB_WEST'))).toBe(true);
  });

  it('reads and clamps ws (percent), and ignores wd, which v11 removed', () => {
    expect(parseWhatIf('ws=70')).toEqual({ spreadScale: 0.7 });
    expect(parseWhatIf('ws=10')).toEqual({ spreadScale: 0.5 });
    expect(parseWhatIf('ws=400')).toEqual({ spreadScale: 1.5 });
    expect(parseWhatIf('ws=70&wd=10')).toEqual({ spreadScale: 0.7 });
    expect(parseWhatIf('wd=5')).toEqual(NO_WHATIF);
  });

  it('round-trips, and the base what-if writes nothing', () => {
    expect(whatIfQuery(NO_WHATIF)).toEqual({});
    const w = { spreadScale: 0.7 };
    expect(parseWhatIf(new URLSearchParams(whatIfQuery(w)))).toEqual(w);
  });
});
