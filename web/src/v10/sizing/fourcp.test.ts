import { describe, expect, it } from 'vitest';
import { LL_FOURCP } from '../config/largeload';
import { fourCpAvoided, type FourCpYear } from './fourcp';

// A day of 15-minute intervals from 2025-06-19 00:00 UTC. The June 4CP interval ends 22:00 UTC (17:00 Central), so the engine counts
// 21:45 and 22:00 (both conventions): intervals 87 and 88.
const grid = { startMs: Date.parse('2025-06-19T00:00:00Z'), stepMs: 900_000 };
const iv = (month: number, label: string, start: string, end: string) => ({
  month, label, interval_ending_local: '', start_utc: start, end_utc: end, resolution_minutes: 15,
});
const cp: FourCpYear = {
  year: 2025, status: 'official', complete: false, daily_peaks: [], sources: {}, notes: [],
  intervals: [iv(6, 'June', '2025-06-19T21:45:00Z', '2025-06-19T22:00:00Z'), iv(7, 'July', '2025-07-15T21:45:00Z', '2025-07-15T22:00:00Z')],
};

function discharge(a: number, b: number) {
  const d = new Float64Array(96);
  d[87] = a;
  d[88] = b;
  return d;
}

describe('fourCpAvoided', () => {
  it('values the smaller of the two counted intervals', () => {
    // cut = min(load 100, 75, 60) = 60 MW; 60 x 1000 kW x $17.14 = $1,028,400.
    const r = fourCpAvoided(cp, grid, discharge(75, 60), 100, 17.14);
    expect(r.cuts[0]).toMatchObject({ month: 6, cutMw: 60, inGrid: true });
    expect(r.cuts[0].valueUsd).toBeCloseTo(1_028_400, 6);
    expect(r.totalUsd).toBeCloseTo(1_028_400, 6);
  });

  it('never counts more than the site load, or a negative cut', () => {
    expect(fourCpAvoided(cp, grid, discharge(75, 60), 50, 10).cuts[0].cutMw).toBe(50);
    expect(fourCpAvoided(cp, grid, discharge(75, -20), 100, 10).cuts[0].cutMw).toBe(0); // charging at one of the two intervals
    expect(fourCpAvoided(cp, grid, discharge(75, 0), 100, 10).totalUsd).toBe(0);
  });

  it('takes the load per interval when given a series', () => {
    const load = new Float64Array(96).fill(100);
    load[88] = 40;
    expect(fourCpAvoided(cp, grid, discharge(75, 60), load, 10).cuts[0].cutMw).toBe(40);
  });

  it('skips intervals outside the grid and uses the config rate by default', () => {
    const r = fourCpAvoided(cp, grid, discharge(10, 10), 100);
    expect(r.cuts[1]).toMatchObject({ month: 7, cutMw: 0, valueUsd: 0, inGrid: false });
    expect(r.cuts[0].valueUsd).toBeCloseTo(10 * 1000 * LL_FOURCP.value, 6);
  });
});
