import { describe, expect, it } from 'vitest';
import type { ChartTheme } from '../../components/Chart';
import { nextMonthCsv, nextMonthOption, pastMonthsCsv, pastMonthsOption, revealed, toPoints, type MonthPoint } from './charts';

const t = {
  mode: 'light', surface: '#fff', text: '#000', muted: '#666', grid: '#eee', axis: '#ccc', tooltipBg: '#fff', tooltipBorder: '#ccc',
  blue: '#00f', green: '#0f0', cyan: '#0ff', violet: '#80f', orange: '#f80', rose: '#f08', grey: ['#111', '#888', '#ddd'], line2: '#ccc', noData: '#999',
  land: '#eee', landStroke: '#ccc', foresight: '#0f0', plan: '#00f', charge: '#0f0', discharge: '#f80', before: '#888', after: '#00f', selected: '#00f', highlight: '#f80',
} as unknown as ChartTheme;

type Series = { name: string; data: unknown[] };
const series = (o: unknown, name: string) => (o as { series: Series[] }).series.find((s) => s.name === name)!.data;

const pts: MonthPoint[] = [
  { month: '2025-11', live: false, range: [10, 20, 40], actual: 25, inside: true },
  { month: '2025-12', live: false, range: [10, 20, 40], actual: 5, inside: false },
  { month: '2026-01', live: true, range: [12, 22, 44], actual: 30, inside: true },
];

describe('next month chart', () => {
  it('stacks a hidden base and the width from P90 to P10, with the P50 marked at each hub', () => {
    const rows = [{ hub: 'HB_WEST', range: [1, 2, 6] as [number, number, number] }, { hub: 'HB_NORTH', range: [2, 3, 4] as [number, number, number] }];
    const o = nextMonthOption(t, rows);
    expect(series(o, 'base')).toEqual([1, 2]);
    expect(series(o, 'P90 (downside) to P10 (upside)')).toEqual([5, 2]);
    expect((series(o, 'P50') as unknown[][]).map((d) => d[0])).toEqual([2, 3]);
  });
  it('writes csv rows with P labels in the column names', () => {
    expect(nextMonthCsv('2027-01', [{ hub: 'HB_WEST', range: [1, 2, 6] }], 2, 'pf')[0]).toMatchObject({ month: '2027-01', p90_downside_usd_per_kw: 1, p10_upside_usd_per_kw: 6 });
  });
});

describe('past months chart', () => {
  it('draws only the months revealed so far', () => {
    expect(revealed([1, 2, 3], 2)).toEqual([1, 2, null]);
    const o = pastMonthsOption(t, pts, 1);
    expect(series(o, 'base')).toEqual([10, null, null]);
    expect((series(o, 'Actual, inside') as unknown[][]).map((d) => d[1])).toEqual([25, null, null]);
  });
  it('puts a miss in its own series and every month in exactly one actual series', () => {
    const o = pastMonthsOption(t, pts, 3);
    expect((series(o, 'Actual, outside') as unknown[][]).map((d) => d[1])).toEqual([null, 5, null]);
    expect((series(o, 'Actual, inside') as unknown[][]).map((d) => d[1])).toEqual([25, null, 30]);
  });
  it('styles the backtest apart from months published in advance', () => {
    const o = pastMonthsOption(t, pts, 3);
    const bars = series(o, 'Range') as { itemStyle: { borderType?: string; color: string } }[];
    expect(bars[0].itemStyle.borderType).toBe('dashed');
    expect(bars[2].itemStyle.borderType).toBeUndefined();
    expect(bars[2].itemStyle.color).toBe(t.blue);
  });
  it('marks the RTC+B month when it is on the axis', () => {
    const o = pastMonthsOption(t, pts, 3) as { series: { name: string; markLine?: { data: { xAxis: string }[] } }[] };
    expect(o.series.find((s) => s.name === 'base')!.markLine!.data[0].xAxis).toBe('2025-12');
    const none = pastMonthsOption(t, [pts[2]], 1) as typeof o;
    expect(none.series.find((s) => s.name === 'base')!.markLine).toBeUndefined();
  });
  it('turns score rows into points and csv rows', () => {
    const p = toPoints([{ row: { month: 'm', hub: 'h', dur: 2, strategy: 'pf', range: [1, 2, 3], actual: 2, inside: true, below: false, above: false }, live: true }]);
    expect(pastMonthsCsv('h', 2, 'pf', p)[0]).toMatchObject({ published_in_advance: 'yes', inside: 'yes', actual_usd_per_kw: 2 });
  });
});
