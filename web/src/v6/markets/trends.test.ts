/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HUBS } from '../../data/loader';
import { findRow } from '../../data/research';
import type { IndexRun, Rtcb, Run } from '../../data/types';
import { degsIn, durationsIn, fleetRevenue, monthlyRevenue, nearest, revenueByYear, runFiles, rtcbPair, topTenShareByYear, trendPlaces } from './trends';

const row = (location: string, year: number, h: number, deg: number, extra: Partial<IndexRun> = {}): IndexRun => ({
  location, location_type: 'hub', year, duration_h: h, rte: 0.85, deg_cost_per_mwh: deg, file: `${location}_${year}_${h}h_${deg}.json`, first_day: `${year}-01-01`, last_day: `${year}-12-31`,
  revenue_per_kw_year: 0, annualized: false, days_covered: 365, top10_day_share: null, cycles_per_year: 0, avg_spread_captured: 0, ...extra,
});
const INDEX: IndexRun[] = [
  row('HB_WEST', 2024, 2, 10, { revenue_per_kw_year: 50, da_rt_revenue_per_kw_year: 30, top10_day_share: 0.4 }),
  row('HB_WEST', 2025, 2, 10, { revenue_per_kw_year: 40, da_rt_revenue_per_kw_year: 20, top10_day_share: 0.2 }),
  row('HB_WEST', 2026, 2, 10, { revenue_per_kw_year: 33, da_rt_revenue_per_kw_year: 15, top10_day_share: 0.3, annualized: true }),
  row('HB_HOUSTON', 2024, 2, 10, { revenue_per_kw_year: 55, da_rt_revenue_per_kw_year: 35, top10_day_share: 0.5 }),
  row('HB_HOUSTON', 2025, 2, 10, { revenue_per_kw_year: 45 }), // no day-ahead figure, no share
  row('HB_HOUSTON', 2024, 1, 0, { revenue_per_kw_year: 30 }),
];

describe('choices', () => {
  it('lists the lengths and wear costs the index has, ascending', () => {
    expect(durationsIn(INDEX)).toEqual([1, 2]);
    expect(degsIn(INDEX)).toEqual([0, 10]);
  });
  it('finds the closest value, the first on a tie', () => {
    expect(nearest([1, 2, 4], 3)).toBe(2);
    expect(nearest([1, 2, 4], 3.5)).toBe(4);
    expect(nearest([1, 2, 4], 8)).toBe(4);
    expect(nearest([], 2)).toBeUndefined();
  });
  it('offers the five hubs and the scenario place when it is not one of them', () => {
    expect(trendPlaces('HB_NORTH')).toEqual(HUBS);
    expect(trendPlaces('KEECHI_U1')).toEqual([...HUBS, 'KEECHI_U1']);
  });
});

describe('revenue by year', () => {
  const pf = revenueByYear(INDEX, { durationH: 2, deg: 10, basis: 'pf' });
  it('has one value per hub and year, null where the index has no row', () => {
    expect(pf.years).toEqual([2024, 2025, 2026]);
    expect(pf.series.map((s) => s.code)).toEqual(HUBS);
    expect(pf.series.find((s) => s.code === 'HB_WEST')!.values).toEqual([50, 40, 33]);
    expect(pf.series.find((s) => s.code === 'HB_HOUSTON')!.values).toEqual([55, 45, null]);
    expect(pf.series.find((s) => s.code === 'HB_NORTH')!.values).toEqual([null, null, null]);
  });
  it('marks a year to date as partial', () => {
    expect(pf.partial).toEqual([2026]);
    expect(revenueByYear(INDEX, { durationH: 2, deg: 10, basis: 'pf', codes: ['HB_HOUSTON'] }).partial).toEqual([]);
  });
  it('the day-ahead plan reads its own field and leaves a missing figure empty', () => {
    const da = revenueByYear(INDEX, { durationH: 2, deg: 10, basis: 'da' });
    expect(da.series.find((s) => s.code === 'HB_WEST')!.values).toEqual([30, 20, 15]);
    expect(da.series.find((s) => s.code === 'HB_HOUSTON')!.values).toEqual([35, null, null]);
  });
  it('another length or wear cost picks other rows', () => {
    expect(revenueByYear(INDEX, { durationH: 1, deg: 0, basis: 'pf' }).series.find((s) => s.code === 'HB_HOUSTON')!.values).toEqual([30, null, null]);
  });
});

describe('top ten days', () => {
  it('is the share each hub earned in its ten best days', () => {
    const t = topTenShareByYear(INDEX, { durationH: 2, deg: 10 });
    expect(t.series.find((s) => s.code === 'HB_WEST')!.values).toEqual([0.4, 0.2, 0.3]);
    expect(t.series.find((s) => s.code === 'HB_HOUSTON')!.values).toEqual([0.5, null, null]);
  });
});

describe('RTC+B pair', () => {
  const rtcb = {
    meta: {}, locations: {
      HB_WEST: { location_type: 'hub', matched_days: 3, prices: {}, runs: [{
        duration_h: 2, deg_cost_per_mwh: 10, days: 300,
        before: { pf_revenue_per_kw: 30, da_rt_revenue_per_kw: 20, value_of_perfect_foresight_per_kw: 10, capture_rate: 0.66, da_losing_days: 1 },
        after: { pf_revenue_per_kw: 24, da_rt_revenue_per_kw: 12, value_of_perfect_foresight_per_kw: 12, capture_rate: 0.5, da_losing_days: 2 },
        change: { pf_revenue: -0.2, da_rt_revenue: -0.4, capture_rate_pts: -16 }, monthly: {},
      }] },
    },
  } as unknown as Rtcb;
  it('reads the matching run', () => {
    expect(rtcbPair(rtcb, 'HB_WEST', 2, 10)).toEqual({ days: 300, pf: { before: 30, after: 24 }, da: { before: 20, after: 12 }, capture: { before: 0.66, after: 0.5 }, capturePts: -16 });
  });
  it('is null for a place, length or wear cost the study does not have', () => {
    expect(rtcbPair(rtcb, 'HB_WEST', 4, 10)).toBeNull();
    expect(rtcbPair(rtcb, 'HB_WEST', 2, 0)).toBeNull();
    expect(rtcbPair(rtcb, 'HB_NORTH', 2, 10)).toBeNull();
  });
});

describe('fleet and revenue', () => {
  const run = (year: number, last: string, monthly: Record<string, number>): Run => ({ meta: { year, last_day: last }, metrics: { monthly_revenue_per_kw: monthly } }) as unknown as Run;
  it('joins monthly revenue to the fleet of the same month; a year to date covers only its months', () => {
    const runs = [run(2024, '2024-12-31', { 11: 2, 12: 3 }), run(2025, '2025-02-28', { 1: 5, 2: 6 }), undefined];
    const rev = monthlyRevenue(runs);
    expect(rev['2024-11']).toBe(2);
    expect(rev['2025-02']).toBe(6);
    expect(rev['2025-03']).toBeUndefined();
    expect(rev['2024-01']).toBe(0); // a month the file does not list is zero revenue, as the Research card does
    const joined = fleetRevenue(runs, [{ month: '2024-12', mw: 100, mwh: 1, units: 1 }, { month: '2025-01', mw: 150, mwh: 1, units: 1 }, { month: '2025-03', mw: 160, mwh: 1, units: 1 }]);
    expect(joined).toEqual([{ month: '2024-12', revenue: 3, fleetMw: 100 }, { month: '2025-01', revenue: 5, fleetMw: 150 }]);
  });
  it('names the run file for each year, undefined where there is none', () => {
    expect(runFiles(INDEX, 'HB_WEST', 2, 10)).toEqual([
      { year: 2024, file: 'HB_WEST_2024_2h_10.json' }, { year: 2025, file: 'HB_WEST_2025_2h_10.json' }, { year: 2026, file: 'HB_WEST_2026_2h_10.json' },
    ]);
    expect(runFiles(INDEX, 'HB_HOUSTON', 2, 10)[2].file).toBeUndefined();
  });
});

describe('against the result files', () => {
  const real = JSON.parse(readFileSync(new URL('../../../../results/index.json', import.meta.url), 'utf8')).runs as IndexRun[];
  it('every figure equals its index row', () => {
    for (const [h, deg] of [[1, 0], [2, 10], [4, 10]]) {
      const d = revenueByYear(real, { durationH: h, deg, basis: 'pf' });
      for (const s of d.series) d.years.forEach((y, i) => expect(s.values[i]).toBe(findRow(real, s.code, y, h, deg)?.revenue_per_kw_year ?? null));
    }
  });
});
