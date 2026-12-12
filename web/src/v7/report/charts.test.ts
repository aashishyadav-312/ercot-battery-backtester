import { describe, expect, it } from 'vitest';
import type { ChartTheme } from '../../components/Chart';
import { makeReport } from './fixture';
import { PLACEHOLDER_SLOTS, premiumOption, rankOption } from './charts';

const t = { mode: 'light', surface: '#fff', text: '#000', muted: '#333', grid: '#ddd', axis: '#bbb', tooltipBg: '#fff', tooltipBorder: '#ddd', grey: ['#111', '#222', '#333'] } as unknown as ChartTheme;
type Opt = { xAxis: { data: string[] }; series: { data: unknown[]; markArea?: unknown; markLine?: { data: { xAxis: string }[] } }[] };

describe('premium chart', () => {
  const rows = makeReport().premium['2']!;
  it('draws a hatched block before the first month when older months have no node prices', () => {
    const o = premiumOption({ rows, hub: 'HB_WEST', earlier: true, earlierLabel: 'Hub and zone prices only' })(t) as unknown as Opt;
    expect(o.xAxis.data).toHaveLength(PLACEHOLDER_SLOTS + rows.length);
    expect(o.series[0].markArea).toBeTruthy();
    expect(o.series[0].data.slice(0, PLACEHOLDER_SLOTS).every((x) => x === null)).toBe(true);
  });
  it('has no block when the months reach back as far as the hub history', () => {
    const o = premiumOption({ rows, hub: 'HB_WEST', earlier: false, earlierLabel: '' })(t) as unknown as Opt;
    expect(o.xAxis.data).toHaveLength(rows.length);
    expect(o.series[0].markArea).toBeUndefined();
  });
  it('marks RTC+B at December 2025 only when that month is on file', () => {
    const on = premiumOption({ rows, hub: null, earlier: false, earlierLabel: '' })(t) as unknown as Opt;
    expect(on.series[0].markLine?.data[0].xAxis).toBe('2025-12');
    const short = premiumOption({ rows: rows.slice(0, 10), hub: null, earlier: false, earlierLabel: '' })(t) as unknown as Opt;
    expect(short.series[0].markLine).toBeUndefined();
  });
});

describe('rank chart', () => {
  it('has one line per length and makes the chosen length the thickest', () => {
    const o = rankOption({ report: makeReport(), dur: 4 })(t) as unknown as { series: { name: string; lineStyle: { width: number }; data: number[] }[] };
    expect(o.series.map((s) => s.name)).toEqual(['1 h', '2 h', '4 h']);
    const widths = o.series.map((s) => s.lineStyle.width);
    expect(widths[2]).toBeGreaterThan(widths[0]);
    expect(o.series[1].data).toEqual([94.1, 96.7, 93.2]);
  });
});
