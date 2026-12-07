import { describe, expect, it } from 'vitest';
import type { DayRow } from '../../custom/runner';
import type { DayDetail } from '../solve';
import {
  advanceCursor, bestDays, clock, dateRange, dayRevenue, dayRows, daySummary, dayView, isDate, neighborDay, readoutAt, shiftDate, stripLevel, windows,
} from './dayModel';

const STEP = 900_000;
/** 2025-03-04 00:00 US/Central is 06:00 UTC. */
const T0 = Date.UTC(2025, 2, 4, 6, 0);

/** Eight quarter-hours: charges in the 2nd and 3rd, discharges in the 6th and 7th. */
function fakeDay(): DayDetail {
  const chargeMw = [0, 50, 50, 0, 0, 0, 0, 0];
  const dischargeMw = [0, 0, 0, 0, 0, 50, 50, 0];
  const rt = [20, 10, 12, 30, 40, 100, 90, 50];
  const soc = [0, 12, 24, 24, 24, 12, 0, 0];
  const intervals = rt.map((p, i) => ({
    t: T0 + i * STEP, rt: p, da: i < 4 ? 15 : 60, chargeMw: chargeMw[i], dischargeMw: dischargeMw[i], socMwh: soc[i],
    revenue: (p * (dischargeMw[i] - chargeMw[i]) - 2 * dischargeMw[i]) * 0.25,
  }));
  const plan = intervals.map((_, i) => ({ chargeMw: i === 0 ? 50 : 0, dischargeMw: i === 7 ? 50 : 0, socMwh: 0, revenue: i === 7 ? 500 : -100 }));
  return { date: '2025-03-04', intervals, plan, totals: { pf: intervals.reduce((s, x) => s + x.revenue, 0), plan: 400, cycles: 0.5 }, socStartMwh: 0 };
}

describe('dates', () => {
  it('shifts across month and year ends', () => {
    expect(shiftDate('2025-03-01', -1)).toBe('2025-02-28');
    expect(shiftDate('2024-03-01', -1)).toBe('2024-02-29');
    expect(shiftDate('2025-12-31', 1)).toBe('2026-01-01');
  });
  it('accepts only real dates', () => {
    expect(isDate('2025-02-28')).toBe(true);
    expect(isDate('2025-02-30')).toBe(false);
    expect(isDate('2025-2-3')).toBe(false);
    expect(isDate(null)).toBe(false);
  });
  it('lists a range with both ends', () => {
    expect(dateRange('2025-02-27', '2025-03-02')).toEqual(['2025-02-27', '2025-02-28', '2025-03-01', '2025-03-02']);
  });
  it('formats the clock in US/Central', () => {
    expect(clock(T0)).toBe('12:00 AM');
    expect(clock(T0 + 13 * 3_600_000 + 15 * 60_000)).toBe('1:15 PM');
  });
});

describe('best days and neighbours', () => {
  const row = (date: string, revenue: number, daRtRevenue: number | null) => ({ date, revenue, daRtRevenue }) as DayRow;
  const days = [row('2025-01-01', 5, 4), row('2025-01-02', 50, null), row('2025-01-03', 20, 30), row('2025-01-05', 10, 1)];
  it('ranks by the strategy and leaves out days the plan skipped', () => {
    expect(bestDays(days, 'pf', 2).map((d) => d.date)).toEqual(['2025-01-02', '2025-01-03']);
    expect(bestDays(days, 'da', 10).map((d) => d.date)).toEqual(['2025-01-03', '2025-01-01', '2025-01-05']);
    expect(dayRevenue(days[1], 'da')).toBeNull();
  });
  it('steps to the nearest solved day, jumping a gap, and stops at the ends', () => {
    const solved = days.map((d) => d.date);
    expect(neighborDay('2025-01-03', 1, solved, '2025-01-01', '2025-01-31')).toBe('2025-01-05');
    expect(neighborDay('2025-01-05', -1, solved, '2025-01-01', '2025-01-31')).toBe('2025-01-03');
    expect(neighborDay('2025-01-05', 1, solved, '2025-01-01', '2025-01-31')).toBeNull();
  });
  it('steps by one date inside the range when the solved days are not known yet', () => {
    expect(neighborDay('2025-01-01', -1, null, '2025-01-01', '2025-01-31')).toBeNull();
    expect(neighborDay('2025-01-01', 1, null, '2025-01-01', '2025-01-31')).toBe('2025-01-02');
    expect(neighborDay('2025-01-31', 1, null, '2025-01-01', '2025-01-31')).toBeNull();
  });
});

describe('day view', () => {
  it('shows the perfect-foresight schedule with revenue so far', () => {
    const d = fakeDay();
    const v = dayView(d, 'pf');
    expect(v.mode).toBe('pf');
    expect(v.total).toBe(d.totals.pf);
    expect(v.cumulative.at(-1)).toBeCloseTo(d.totals.pf, 9);
    expect(v.cumulative[1]).toBeCloseTo(v.revenue[0] + v.revenue[1], 9);
  });
  it('shows the plan when asked, and falls back to perfect foresight when the plan skipped the day', () => {
    const d = fakeDay();
    const p = dayView(d, 'da');
    expect(p.mode).toBe('da');
    expect(p.total).toBe(400);
    expect(p.chargeMw[0]).toBe(50);
    expect(dayView({ ...d, plan: null }, 'da').mode).toBe('pf');
  });
  it('reads the three numbers at an interval and clamps outside the day', () => {
    const v = dayView(fakeDay(), 'pf');
    const r = readoutAt(v, 5);
    expect(r).toMatchObject({ index: 5, time: '1:15 AM', price: 100, socMwh: 12, dischargeMw: 50 });
    expect(r.revenueSoFar).toBeCloseTo(v.cumulative[5], 9);
    expect(readoutAt(v, 99).index).toBe(7);
    expect(readoutAt(v, -3).index).toBe(0);
  });
  it('has one CSV row per interval', () => {
    const rows = dayRows(dayView(fakeDay(), 'pf'));
    expect(rows).toHaveLength(8);
    expect(rows[1]).toMatchObject({ time_central: '12:15 AM', real_time_price: 10, charge_mw: 50 });
  });
});

describe('summary', () => {
  it('names the charge and discharge windows and the revenue per kW', () => {
    const v = dayView(fakeDay(), 'pf');
    const text = daySummary(v, 100);
    expect(text).toBe(`With perfect foresight, the battery charges 12:15 AM to 12:45 AM, discharges 1:15 AM to 1:45 AM and earns $${Math.round(v.total).toLocaleString('en-US')} ($${(v.total / 100_000).toFixed(2)} per kW).`);
  });
  it('says so when the plan is shown', () => {
    expect(daySummary(dayView(fakeDay(), 'da'), 100)).toContain('Following the day-ahead plan');
  });
  it('says the battery sat idle when nothing moved', () => {
    const d = fakeDay();
    const idle = { ...d, intervals: d.intervals.map((i) => ({ ...i, chargeMw: 0, dischargeMw: 0, revenue: 0 })), totals: { ...d.totals, pf: 0 } };
    expect(daySummary(dayView(idle, 'pf'), 100)).toContain('stays idle');
  });
  it('merges windows across a short pause and puts the bigger one first', () => {
    const t = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i * STEP);
    const w = windows(t, [10, 0, 10, 0, 0, 0, 0, 40], STEP);
    expect(w).toHaveLength(2);
    expect(w[0].start).toBe(7 * STEP);
    expect(w[1]).toMatchObject({ start: 0, end: 3 * STEP });
    expect(w[1].mwh).toBeCloseTo(5, 9);
  });
});

describe('play and the strip', () => {
  it('moves the cursor across the day in the play time and stops at the end', () => {
    expect(advanceCursor(0, 5_000, 96, 10_000)).toEqual({ cursor: 48, done: false });
    expect(advanceCursor(90, 5_000, 96, 10_000)).toEqual({ cursor: 95, done: true });
  });
  it('scales colour with the square root of revenue and leaves zero and missing days plain', () => {
    expect(stripLevel(25, 100)).toBeCloseTo(0.5, 9);
    expect(stripLevel(100, 100)).toBe(1);
    expect(stripLevel(500, 100)).toBe(1);
    expect(stripLevel(0, 100)).toBe(0);
    expect(stripLevel(-4, 100)).toBe(0);
    expect(stripLevel(null, 100)).toBe(0);
    expect(stripLevel(5, 0)).toBe(0);
  });
});
