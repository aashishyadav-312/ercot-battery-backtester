import { describe, expect, it } from 'vitest';
import { LL_COSTS } from '../config/largeload';
import { curtailYear, type PriceSeries } from './curtail';
import { coverage, reserveFloorMwh, sizeBattery } from './size';

const COST = { costLowUsdPerKwh: 200, costHighUsdPerKwh: 375 };
const base = { lmw: 100, fmw: 25, bh: 4, bs: 0.5, ...COST };

describe('sizeBattery', () => {
  it('is set by backup hours when they bind', () => {
    // P = max(100 - 25, 0.5 x 100) = 75 MW. Curtailment: 75 x 2 h = 150 MWh. Backup: 4 x 0.5 x 100 = 200 MWh. E = 200.
    const s = sizeBattery({ ...base, coverH: 2 });
    expect(s).toMatchObject({ mw: 75, mwh: 200, curtailedMw: 75, energyBinding: 'backup', powerBinding: 'curtailment' });
    expect(s.hoursAtFullPower).toBeCloseTo(200 / 75, 10);
    expect(s.costUsd.low).toBe(40_000_000); // 200 MWh x 1000 x $200
    expect(s.costUsd.high).toBe(75_000_000);
    expect(s.costUsd.mid).toBe(57_500_000); // mean of $200 and $375 = $287.5/kWh
  });

  it('is set by the event duration when curtailment binds', () => {
    // 75 MW x 5 h = 375 MWh beats the backup 200 MWh.
    const s = sizeBattery({ ...base, coverH: 5 });
    expect(s).toMatchObject({ mw: 75, mwh: 375, energyBinding: 'curtailment' });
    expect(s.costUsd.low).toBe(75_000_000);
    expect(s.costUsd.high).toBe(140_625_000);
  });

  it('raises power to the backup share when the firm grid covers most of the load', () => {
    // load 100, firm 80: curtailed 20 MW, backup 50 MW. P = 50.
    const s = sizeBattery({ ...base, fmw: 80, coverH: 1 });
    expect(s).toMatchObject({ mw: 50, curtailedMw: 20, powerBinding: 'backup', mwh: 200 });
  });

  it('does without backup when none is required', () => {
    const s = sizeBattery({ ...base, bh: 0, fmw: 80, coverH: 3 });
    expect(s).toMatchObject({ mw: 20, mwh: 60, energyBinding: 'curtailment' });
  });

  it('has nothing to size with no events and no backup, and clamps a firm grid above the load', () => {
    expect(sizeBattery({ ...base, bh: 0, coverH: 0 })).toMatchObject({ mwh: 0, energyBinding: 'none' });
    expect(sizeBattery({ ...base, bh: 0, fmw: 150, coverH: 4 })).toMatchObject({ mw: 0, mwh: 0, powerBinding: 'none' });
  });

  it('takes the cost range from config by default', () => {
    const s = sizeBattery({ lmw: 100, fmw: 25, bh: 4, bs: 0.5, coverH: 2 });
    expect(s.costUsd.low).toBe(200 * 1000 * LL_COSTS.battery.lowUsdPerKwh);
    expect(s.costUsd.high).toBe(200 * 1000 * LL_COSTS.battery.highUsdPerKwh);
  });

  it('converts the reserve floor percent to MWh', () => {
    expect(reserveFloorMwh(200, 25)).toBe(50);
    expect(reserveFloorMwh(200, 0)).toBe(0);
    expect(reserveFloorMwh(200, 150)).toBe(200);
  });
});

describe('coverage', () => {
  const STEP = 15 * 60_000;
  function year(spikes: Array<[number, number]>) {
    const price = new Float64Array(192).fill(30);
    for (const [a, b] of spikes) for (let i = a; i < b; i++) price[i] = 1000;
    const s: PriceSeries = { startMs: 0, stepMs: STEP, price };
    return curtailYear(s, { trigger: { mode: 'price', usdPerMwh: 500 }, lmw: 100, fmw: 25 });
  }

  it('covers a 3-hour event when E is 225 MWh and runs the battery to empty', () => {
    // Each of 12 intervals needs 75 x 0.25 = 18.75 MWh; 12 x 18.75 = 225.
    const c = coverage(year([[40, 52]]), { curtailedMw: 75, mw: 75, mwh: 225 });
    expect(c.events).toHaveLength(1);
    expect(c.events[0]).toMatchObject({ socStartMwh: 225, socEndMwh: 0, shortMwh: 0, covered: true });
    expect(c.coveredShare).toBe(1);
  });

  it('shows the shortfall when the battery is too small', () => {
    // 200 MWh serves 200 of the 225 MWh needed: 25 MWh short.
    const c = coverage(year([[40, 52]]), { curtailedMw: 75, mw: 75, mwh: 200 });
    expect(c.events[0].shortMwh).toBeCloseTo(25, 9);
    expect(c.events[0].covered).toBe(false);
    expect(c.coveredShare).toBe(0);
    expect(c.shortMwh).toBeCloseTo(25, 9);
  });

  it('refills between events at power x efficiency, so a quick second event can fall short', () => {
    // Gap of 5 intervals (1 h 15 min): refill 5 x 75 x 0.25 x 0.85 = 79.6875 MWh. Second event starts at 79.6875 and needs 225.
    const c = coverage(year([[40, 52], [57, 69]]), { curtailedMw: 75, mw: 75, mwh: 225 });
    expect(c.events.map((e) => e.covered)).toEqual([true, false]);
    expect(c.events[1].socStartMwh).toBeCloseTo(79.6875, 9);
    expect(c.events[1].shortMwh).toBeCloseTo(225 - 79.6875, 9);
    expect(c.coveredShare).toBe(0.5);
  });

  it('refills fully over a long gap and reports 100% when there are no events', () => {
    const c = coverage(year([[0, 12], [150, 162]]), { curtailedMw: 75, mw: 75, mwh: 225 });
    expect(c.events[1].socStartMwh).toBe(225);
    expect(coverage(year([]), { curtailedMw: 75, mw: 75, mwh: 225 })).toMatchObject({ events: [], coveredShare: 1 });
  });
});
