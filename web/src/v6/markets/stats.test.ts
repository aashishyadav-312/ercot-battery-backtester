import { describe, expect, it } from 'vitest';
import type { Series } from '../../custom/prices';
import {
  basis, dailySpreads, differenceByMonth, durationCurve, gridOf, heatmap, histogram, hourByMonth, kpis, matrixRange, negativeHoursByMonth, percentileSorted,
} from './stats';

// Two local days, January 1 and 2, 2025, hourly. January is standard time, so local midnight is 06:00 UTC.
const MIDNIGHT = Date.UTC(2025, 0, 1, 6);
const HOUR = 3_600_000;
const series = (price: number[], stepMs = HOUR, startMs = MIDNIGHT): Series => ({ startMs, stepMs, price: Float64Array.from(price) });

// Day 1 rises 0 to 23 through the day. Day 2 sits at 10, except hour 3 at -5 and hour 15 at 105.
const day1 = Array.from({ length: 24 }, (_, h) => h);
const day2 = Array.from({ length: 24 }, (_, h) => (h === 3 ? -5 : h === 15 ? 105 : 10));
const rt = series([...day1, ...day2]);
const flat10 = series(new Array(48).fill(10));

describe('gridOf', () => {
  it('works out local month, hour and day, and the date range', () => {
    const g = gridOf(rt);
    expect(g.dates).toEqual(['2025-01-01', '2025-01-02']);
    expect([g.month[0], g.hour[0], g.day[0]]).toEqual([0, 0, 0]);
    expect([g.month[30], g.hour[30], g.day[30]]).toEqual([0, 6, 1]);
    expect([g.lo, g.hi]).toEqual([0, 48]);
    const second = gridOf(rt, '2025-01-02', '2025-01-02');
    expect([second.lo, second.hi]).toEqual([24, 48]);
    const none = gridOf(rt, '2026-01-01', '2026-01-05');
    expect(none.hi - none.lo).toBe(0);
  });
});

describe('percentileSorted', () => {
  it('interpolates between ranks like numpy', () => {
    expect(percentileSorted([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentileSorted([1, 2, 3, 4], 0)).toBe(1);
    expect(percentileSorted([1, 2, 3, 4], 100)).toBe(4);
    expect(percentileSorted([], 50)).toBeNaN();
  });
});

describe('kpis', () => {
  it('matches a hand count', () => {
    // Sum 276 + 320 = 596 over 48 intervals; one interval below zero. Sorted ranks 44 and 45 are 21 and 22, so p95 is 21.65.
    // Daily spread for a 1 hour battery: 23 - 0 = 23 and 105 - (-5) = 110, mean 66.5.
    const k = kpis(gridOf(rt), 1);
    expect(k.mean).toBeCloseTo(596 / 48, 10);
    expect(k.median).toBe(10);
    expect(k.p5).toBeCloseTo(1.35, 10);
    expect(k.p95).toBeCloseTo(21.65, 10);
    expect(k.negShare).toBeCloseTo(1 / 48, 10);
    expect(k.meanSpread).toBeCloseTo(66.5, 10);
    expect([k.intervals, k.days]).toEqual([48, 2]);
  });

  it('uses only the days in range and skips missing prices', () => {
    const k = kpis(gridOf(rt, '2025-01-02', '2025-01-02'), 1);
    expect(k.mean).toBeCloseTo(320 / 24, 10);
    expect(k.meanSpread).toBeCloseTo(110, 10);
    const gap = series([...day1, ...day2].map((v, i) => (i === 0 ? NaN : v)));
    expect(kpis(gridOf(gap), 1).intervals).toBe(47);
  });
});

describe('hour by month heatmap', () => {
  it('averages each local hour over the days of the month', () => {
    const m = hourByMonth(gridOf(rt));
    expect(m[0][0]).toBe(5); // (0 + 10) / 2
    expect(m[0][3]).toBe(-1); // (3 + -5) / 2
    expect(m[0][15]).toBe(60); // (15 + 105) / 2
    expect(m[1][0]).toBeNull();
  });

  it('real-time minus day-ahead pairs each interval with its own hour', () => {
    const d = differenceByMonth(gridOf(rt), gridOf(flat10));
    expect(d[0][3]).toBe(-11); // ((3 - 10) + (-5 - 10)) / 2
    expect(d[0][15]).toBe(50); // ((15 - 10) + (105 - 10)) / 2 = (5 + 95) / 2
    // 15-minute real-time against an hourly day-ahead series: each quarter takes the price of the hour it sits in.
    const quarter = series([0, 4, 8, 12, 20, 24, 28, 32], HOUR / 4);
    const hourly = series([10, 20], HOUR);
    const q = differenceByMonth(gridOf(quarter), gridOf(hourly));
    expect(q[0][0]).toBe(-4); // mean of -10, -6, -2, 2
    expect(q[0][1]).toBe(6); // mean of 0, 4, 8, 12
  });

  it('the switch picks the series', () => {
    const r = gridOf(rt);
    const d = gridOf(flat10);
    expect(heatmap(r, d, 'rt')[0][3]).toBe(-1);
    expect(heatmap(r, d, 'da')[0][3]).toBe(10);
    expect(heatmap(r, d, 'diff')[0][3]).toBe(-11);
  });

  it('range of a matrix', () => {
    expect(matrixRange(hourByMonth(gridOf(rt)))).toEqual({ min: -1, max: 60 });
    expect(matrixRange([[null]])).toEqual({ min: 0, max: 0 });
  });
});

describe('duration curve', () => {
  const c = durationCurve(gridOf(rt));
  it('runs from the highest price to the lowest', () => {
    expect(c.points[0]).toEqual([0, 105]);
    expect(c.points.at(-1)).toEqual([100, -5]);
    expect(c.points.every((p, i) => i === 0 || p[1] <= c.points[i - 1][1])).toBe(true);
    expect(c.max).toBe(105);
  });
  it('clips at the 99th percentile and counts the high-price intervals', () => {
    expect(c.clip).toBeCloseTo(23 + (105 - 23) * 0.53, 10); // rank 46.53 of 0..47
    expect(c.above).toEqual([
      { level: 100, share: 1 / 48, intervals: 1 },
      { level: 1000, share: 0, intervals: 0 },
    ]);
  });
});

describe('daily spread', () => {
  it('is the mean of the highest N hours minus the mean of the lowest N hours', () => {
    const g = gridOf(rt);
    expect(dailySpreads(g, 1)).toEqual([{ date: '2025-01-01', spread: 23 }, { date: '2025-01-02', spread: 110 }]);
    // Two hours: day 1 (23 + 22) / 2 - (0 + 1) / 2 = 22; day 2 (105 + 10) / 2 - (-5 + 10) / 2 = 55.
    expect(dailySpreads(g, 2).map((d) => d.spread)).toEqual([22, 55]);
  });
  it('skips a day that has fewer than 2N hours of prices', () => {
    const short = series([1, 2, 3], HOUR);
    expect(dailySpreads(gridOf(short), 2)).toEqual([]);
    expect(dailySpreads(gridOf(short), 1)).toHaveLength(1);
  });
  it('uses 15-minute intervals when that is the series', () => {
    // 2 hours is 8 intervals. Eight values 1..8 repeated for the rest of a day: the top 8 mean minus the bottom 8 mean.
    const q = series(Array.from({ length: 96 }, (_, i) => i), HOUR / 4);
    expect(dailySpreads(gridOf(q), 2)[0].spread).toBeCloseTo(mean(88, 95) - mean(0, 7), 10);
  });
});

const mean = (a: number, b: number) => (a + b) / 2;

describe('histogram', () => {
  it('counts values in equal-width bins, the top edge in the last bin', () => {
    expect(histogram([0, 1, 2, 3, 4, 10], 2)).toEqual({ edges: [0, 5, 10], counts: [5, 1] });
    expect(histogram([], 3)).toEqual({ edges: [], counts: [] });
    expect(histogram([4, 4], 2).counts.reduce((a, b) => a + b, 0)).toBe(2);
  });
});

describe('negative prices', () => {
  it('counts hours below zero by month', () => {
    const h = negativeHoursByMonth(gridOf(rt));
    expect(h[0]).toBe(1);
    expect(h.slice(1).every((x) => x === 0)).toBe(true);
    const q = series([-1, -1, 5, -1], HOUR / 4);
    expect(negativeHoursByMonth(gridOf(q))[0]).toBe(0.75);
  });
});

describe('basis', () => {
  it('a series against itself plus a constant', () => {
    const b = basis(gridOf(rt), gridOf(series([...day1, ...day2].map((v) => v + 5))));
    expect(b.monthly[0]).toBe(-5);
    expect(b.monthly[1]).toBeNull();
    expect(b.matrix[0][3]).toBe(-5);
    expect(b.correlation).toBeCloseTo(1, 10);
    expect(b.pairs).toBe(48);
  });
  it('a mirror image has correlation -1, and a flat series has none', () => {
    expect(basis(gridOf(rt), gridOf(series([...day1, ...day2].map((v) => -v)))).correlation).toBeCloseTo(-1, 10);
    expect(basis(gridOf(rt), gridOf(flat10)).correlation).toBeNull();
  });
  it('pairs the same moments when the second series starts later', () => {
    // b starts 24 hours after a, so only day 2 of a has partners: a's day 2 minus b's day 1 values.
    const later = series(day1, HOUR, MIDNIGHT + 24 * HOUR);
    const b = basis(gridOf(rt), gridOf(later));
    expect(b.pairs).toBe(24);
    expect(b.matrix[0][3]).toBe(-5 - 3);
  });
});
