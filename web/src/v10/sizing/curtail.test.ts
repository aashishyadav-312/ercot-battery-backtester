import { describe, expect, it } from 'vitest';
import { coverDuration, curtailYear, DEFAULT_TRIGGER, mustServeMw, summarizeYears, topHoursFlags, type PriceSeries } from './curtail';

// Two days of 15-minute prices: 192 intervals. Interval i starts at i x 15 min, so 10:00 is 40 and 13:00 is 52.
const STEP = 15 * 60_000;
const BASE = 30;
function series(spikes: Array<[number, number, number]>, n = 192): PriceSeries {
  const price = new Float64Array(n).fill(BASE);
  for (const [from, to, v] of spikes) for (let i = from; i < to; i++) price[i] = v;
  return { startMs: Date.UTC(2025, 5, 1, 5), stepMs: STEP, price };
}

describe('curtailYear', () => {
  it('finds one 3-hour event at a price trigger', () => {
    const y = curtailYear(series([[40, 52, 1000]]), { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 25 });
    expect(y.curtailedHours).toBe(3);
    expect(y.events).toHaveLength(1);
    expect(y.events[0]).toMatchObject({ startIdx: 40, endIdx: 52, spanHours: 3, curtailedHours: 3 });
    expect(y.events[0].startMs).toBe(Date.UTC(2025, 5, 1, 5) + 40 * STEP);
    expect(y.longestEventH).toBe(3);
    expect(y.energyShortMwh).toBe(225); // (100 - 25) MW x 3 h
    expect(y.events[0].energyShortMwh).toBe(225);
    expect(y.triggerUsdPerMwh).toBe(500);
  });

  it('gets the same event from "top 3 hours" and reports the price it landed on', () => {
    const y = curtailYear(series([[40, 52, 1000]]), { trigger: { mode: 'topHours', hours: 3 }, lmw: 100, fmw: 25 });
    expect(y.curtailedHours).toBe(3);
    expect(y.events).toHaveLength(1);
    expect(y.triggerUsdPerMwh).toBe(1000);
  });

  it('merges events with a gap of up to one hour and keeps them apart beyond it', () => {
    // 10:00-13:00, then 14:00-14:30: the gap is exactly 1 h (4 intervals), so one event.
    const merged = curtailYear(series([[40, 52, 1000], [56, 58, 1000]]), { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 25 });
    expect(merged.events).toHaveLength(1);
    expect(merged.events[0]).toMatchObject({ startIdx: 40, endIdx: 58, spanHours: 4.5, curtailedHours: 3.5 });
    expect(merged.curtailedHours).toBe(3.5);
    expect(merged.energyShortMwh).toBe(262.5); // 75 x 3.5: the gap is not curtailed
    // A 1 h 15 min gap (5 intervals) is two events.
    const apart = curtailYear(series([[40, 52, 1000], [57, 58, 1000]]), { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 25 });
    expect(apart.events.map((e) => e.spanHours)).toEqual([3, 0.25]);
    expect(apart.longestEventH).toBe(3);
  });

  it('picks exactly N hours on ties, earliest first', () => {
    const { flags } = topHoursFlags(new Float64Array(96).fill(50), 0.25, 1);
    expect([...flags.slice(0, 6)]).toEqual([1, 1, 1, 1, 0, 0]);
    expect(flags.reduce((a, b) => a + b, 0)).toBe(4);
  });

  it('never curtails a missing price', () => {
    const s = series([[40, 52, 1000]]);
    (s.price as Float64Array)[44] = NaN;
    const byPrice = curtailYear(s, { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 25 });
    expect(byPrice.curtailedHours).toBe(2.75);
    expect(byPrice.events).toHaveLength(1); // the one-interval hole is inside the 1 h merge gap
    expect(byPrice.events[0].spanHours).toBe(3);
    const byHours = curtailYear(s, { trigger: { mode: 'topHours', hours: 20 }, lmw: 100, fmw: 25 });
    expect(byHours.flags[44]).toBe(0);
    expect(byHours.curtailedHours).toBe(20); // 11 spike intervals + 69 of the next highest; NaN skipped
  });

  it('has no energy short when the grid covers the load, and no events when nothing is curtailed', () => {
    const y = curtailYear(series([[40, 52, 1000]]), { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 120 });
    expect(y.curtailedHours).toBe(3);
    expect(y.energyShortMwh).toBe(0);
    const none = curtailYear(series([]), { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 25 });
    expect(none.events).toEqual([]);
    expect(none.longestEventH).toBe(0);
    expect(topHoursFlags(new Float64Array(0), 0.25, 5).trigger).toBeNaN();
  });

  it('defaults to the top 177 hours from config', () => {
    expect(DEFAULT_TRIGGER).toEqual({ mode: 'topHours', hours: 177 });
  });

  it('turns an event into the load the battery must serve', () => {
    const y = curtailYear(series([[40, 44, 1000]]), { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 25 });
    const m = mustServeMw(y, 100, 25);
    expect([m[39], m[40], m[43], m[44]]).toEqual([0, 75, 75, 0]);
  });
});

describe('summarizeYears and coverDuration', () => {
  it('gives the range across years and pools the event spans', () => {
    const a = curtailYear(series([[40, 52, 1000]]), { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 25 });
    const b = curtailYear(series([[10, 14, 1000], [100, 112, 1000]]), { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 25 });
    const s = summarizeYears([a, b]);
    expect(s.hours).toEqual({ min: 3, mean: 3.5, max: 4 });
    expect(s.events).toEqual({ min: 1, mean: 1.5, max: 2 });
    expect(s.longestEventH).toBe(3);
    expect(s.energyShortMwh).toEqual({ min: 225, mean: 262.5, max: 300 });
    expect(s.spans).toEqual([1, 3, 3]);
    expect(() => summarizeYears([])).toThrow();
  });

  it('uses nearest rank for the cover share', () => {
    const spans = [10, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    expect(coverDuration(spans, 0.95)).toBe(10); // ceil(0.95 x 10) = 10th of 10
    expect(coverDuration(spans, 0.5)).toBe(5);
    expect(coverDuration(spans, 0.9)).toBe(9);
    expect(coverDuration(spans, 1)).toBe(10);
    expect(coverDuration(spans, 0)).toBe(1);
    expect(coverDuration([], 0.95)).toBe(0);
  });
});
