import { describe, expect, it } from 'vitest';
import { LL_COSTS, LL_FRAME } from '../config/largeload';
import { verdict } from '../sizing';
import { assumptionRows, buildStrip, earnShareRange, eventTimeLabel, floorTotal, frameText, ruleRows, servedShare, sizeFor, verdictInputs, windowsOf, yearView } from './model';

/** Two days of 15-minute prices from 2025-01-01 00:00 UTC at $30, a 3 h spike (idx 40..51) and a 1.5 h spike (idx 100..105), both $1,000. */
const SERIES = (() => {
  const price = new Float64Array(192).fill(30);
  for (let i = 40; i < 52; i++) price[i] = 1000;
  for (let i = 100; i < 106; i++) price[i] = 1000;
  return { startMs: Date.UTC(2025, 0, 1), stepMs: 900_000, price };
})();
const view = () => yearView(2025, SERIES, { mode: 'price', usdPerMwh: 500 }, 100, 25);

describe('windowsOf', () => {
  it('gives one [start, end) window per run of curtailed intervals, in UTC ms', () => {
    const w = windowsOf(view().curtail);
    expect(w).toEqual([
      [Date.UTC(2025, 0, 1, 10), Date.UTC(2025, 0, 1, 13)],
      [Date.UTC(2025, 0, 1, 25), Date.UTC(2025, 0, 1, 26, 30)],
    ]);
  });
  it('is empty when nothing is curtailed', () => {
    expect(windowsOf(yearView(2025, SERIES, { mode: 'price', usdPerMwh: 5000 }, 100, 25).curtail)).toEqual([]);
  });
});

describe('buildStrip', () => {
  it('has one cell per day, shades the days with curtailed hours, and marks days past the data', () => {
    const s = buildStrip(view());
    expect(s.cells).toHaveLength(365);
    const jan1 = s.cells.find((c) => c.date === '2025-01-01')!;
    const jan2 = s.cells.find((c) => c.date === '2025-01-02')!;
    // 10:00 to 13:00 UTC is 04:00 to 07:00 Central; 01:00 to 02:30 UTC the next day is 19:00 to 20:30 Central on Jan 1... the spike sits on Jan 1 local.
    expect(jan1.hours + jan2.hours).toBe(4.5);
    expect(jan1.noData).toBe(false);
    expect(s.cells.find((c) => c.date === '2025-06-01')!.noData).toBe(true);
    expect(s.months[0]).toEqual({ label: 'Jan', col: 0 });
    expect(s.months).toHaveLength(12);
  });
  it('puts Jan 1 2025 (a Wednesday) in row 3 of the first week', () => {
    const c = buildStrip(view()).cells[0];
    expect([c.col, c.row]).toEqual([0, 3]);
  });
});

describe('sizeFor', () => {
  it('sizes from the events on file: backup binds with 4 backup hours, curtailment with a longer event', () => {
    const y = view();
    const a = sizeFor([y], { lmw: 100, fmw: 25, bh: 4, bs: 0.5, cov: 0.5 })!;
    expect(a.coverH).toBe(1.5); // half of the two events fit in 1.5 h
    expect(a.size.mw).toBe(75);
    expect(a.size.mwh).toBe(200); // backup 4 x 0.5 x 100 beats 75 x 1.5
    expect(a.size.energyBinding).toBe('backup');
    const b = sizeFor([y], { lmw: 100, fmw: 25, bh: 1, bs: 0.5, cov: 1 })!;
    expect(b.size.mwh).toBe(225); // 75 MW x 3 h
    expect(b.size.energyBinding).toBe('curtailment');
  });
  it('returns null with no years', () => expect(sizeFor([], { lmw: 1, fmw: 0, bh: 0, bs: 0, cov: 1 })).toBeNull());
});

describe('frame sentence', () => {
  it('fills the earnings share from config and the battery length, never leaving a token behind', () => {
    const r = earnShareRange(4)!;
    expect(r.low).toBeCloseTo((LL_FRAME.fleetRevenue.valueUsdPerKwMonth * 12) / (4 * LL_COSTS.battery.highUsdPerKwh), 10);
    expect(r.high).toBeGreaterThan(r.low);
    const t = frameText(4);
    expect(t).not.toContain('{');
    expect(t).toContain('%');
    expect(frameText(0)).not.toContain('{');
  });
});

describe('verdict inputs', () => {
  it('feeds the Step 2 verdict from the sized battery, config mid costs and the floor earnings', () => {
    const sized = sizeFor([view()], { lmw: 100, fmw: 25, bh: 4, bs: 0.5, cov: 0.5 })!;
    const inputs = verdictInputs({ p: { lmw: 100, fmw: 25, vom: 100000, wait: 24 }, size: sized.size, summary: sized.summary, earningsUsdYr: 1_000_000, fourCpUsdYr: 50_000 });
    // energy short: (3 + 1.5) h x 75 MW = 337.5 MWh
    expect(inputs).toMatchObject({ batteryMw: 75, batteryMwh: 200, genEnergyMwh: 337.5, earningsUsdYr: 1_000_000, waitMonths: 24 });
    expect(inputs.batteryUsdPerKwh).toBe((LL_COSTS.battery.lowUsdPerKwh + LL_COSTS.battery.highUsdPerKwh) / 2);
    expect(verdict(inputs).cheapest).toBe('battery');
  });
});

describe('floor results', () => {
  const f = { rf: 25, energyUsd: 100, ancillaryUsd: 20, fourCpUsd: 5, servedMwh: 75, shortMwh: 25 };
  it('adds the three parts and reports the share of curtailed load served', () => {
    expect(floorTotal(f)).toBe(125);
    expect(servedShare(f)).toBe(0.75);
    expect(servedShare({ ...f, servedMwh: 0, shortMwh: 0 })).toBe(1);
  });
});

describe('labels', () => {
  it('writes an event time in Central time', () => {
    expect(eventTimeLabel(Date.UTC(2025, 6, 14, 22, 30))).toBe('Jul 14, 5:30 pm');
    expect(eventTimeLabel(Date.UTC(2025, 0, 30, 7, 15))).toBe('Jan 30, 1:15 am');
  });
  it('gives every rule and assumption a source and a date', () => {
    for (const r of [...ruleRows(), ...assumptionRows()]) {
      expect(r.sources.length, r.key).toBeGreaterThan(0);
      expect(r.asOf, r.key).toMatch(/^\d{4}/);
      expect(r.text.length, r.key).toBeGreaterThan(20);
    }
    expect(assumptionRows().every((r) => r.assumption)).toBe(true);
  });
});
