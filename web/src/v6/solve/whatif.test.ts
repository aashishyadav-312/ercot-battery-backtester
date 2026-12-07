import highsLoader from 'highs';
import { describe, expect, it } from 'vitest';
import { optimizeDay } from '../../custom/dispatch';
import type { DayRow } from '../../custom/runner';
import { NO_WHATIF, dropTopDays, isBaseWhatIf, parseWhatIf, scaleDay, whatIfQuery } from './whatif';

const row = (date: string, revenue: number, da: number | null = revenue / 2): DayRow => ({
  date,
  revenue,
  grossRevenue: revenue + 1,
  degradationCost: 1,
  energyChargedMwh: 2,
  energyDischargedMwh: 1.7,
  cycles: 0.85,
  usedMilp: false,
  intervals: 96,
  daRtRevenue: da,
  daDaRevenue: da === null ? null : da + 3,
  daCycles: da === null ? null : 0.8,
});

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

describe('dropTopDays', () => {
  const days = [row('2025-01-01', 5), row('2025-01-02', 50, null), row('2025-01-03', -3), row('2025-01-04', 20), row('2025-01-05', 20)];

  it('n = 0 returns the rows untouched', () => {
    expect(dropTopDays(days, 0)).toBe(days);
  });

  it('zeroes the n best perfect-foresight days in both strategies, keeping count and order', () => {
    const out = dropTopDays(days, 2);
    expect(out.map((d) => d.date)).toEqual(days.map((d) => d.date));
    // best is 01-02 (50); 01-04 and 01-05 tie at 20, the earlier date goes first
    expect(out.map((d) => d.revenue)).toEqual([5, 0, -3, 0, 20]);
    expect(out[1].daRtRevenue).toBeNull(); // a day the plan skipped stays skipped
    expect(out[3]).toMatchObject({ grossRevenue: 0, degradationCost: 0, daRtRevenue: 0, daDaRevenue: 0, cycles: 0.85 });
    expect(out[4]).toBe(days[4]);
    expect(days[1].revenue).toBe(50); // input unchanged
  });

  it('n larger than the period zeroes every day', () => {
    expect(dropTopDays(days, 99).every((d) => d.revenue === 0)).toBe(true);
  });
});

describe('URL form', () => {
  it('missing or unreadable values mean no change', () => {
    expect(parseWhatIf('')).toEqual(NO_WHATIF);
    expect(parseWhatIf('ws=abc&wd=')).toEqual(NO_WHATIF);
    expect(isBaseWhatIf(parseWhatIf('loc=HB_WEST'))).toBe(true);
  });

  it('reads and clamps ws (percent) and wd (days)', () => {
    expect(parseWhatIf('ws=70&wd=10')).toEqual({ spreadScale: 0.7, dropTopDays: 10 });
    expect(parseWhatIf('ws=10&wd=99')).toEqual({ spreadScale: 0.5, dropTopDays: 30 });
    expect(parseWhatIf('ws=400&wd=-2')).toEqual({ spreadScale: 1.5, dropTopDays: 0 });
  });

  it('round-trips, and the base what-if writes nothing', () => {
    expect(whatIfQuery(NO_WHATIF)).toEqual({});
    const w = { spreadScale: 0.7, dropTopDays: 10 };
    expect(parseWhatIf(new URLSearchParams(whatIfQuery(w)))).toEqual(w);
  });
});
