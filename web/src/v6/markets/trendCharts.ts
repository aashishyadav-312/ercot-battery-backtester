// Chart options and CSV rows for Markets > Trends.
import type { EChartsCoreOption } from 'echarts/core';
import { axisBase, legendBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { usd, yearLabel } from '../../data/format';
import { locName } from '../../data/site';
import type { CsvRow } from '../ui/chartCsv';
import type { RtcbPair, YearSeries } from './trends';

/** One hue per series, from the chart tokens. */
export const seriesColors = (t: ChartTheme): string[] => [t.blue, t.green, t.orange, t.violet, t.cyan, t.rose];

const short = (code: string) => (code.startsWith('HB_') ? locName(code).replace(/ Hub$/, '') : code);

/** Grouped bars: one group for each year, one bar for each place. `format` writes a value for the axis and the tooltip. */
export function yearBarsOption(t: ChartTheme, d: YearSeries, opts: { unit: string; format: (v: number) => string; axis?: (v: number) => string }): EChartsCoreOption {
  const colors = seriesColors(t);
  return {
    grid: { left: 52, right: 16, top: 48, bottom: 34 },
    legend: { ...legendBase(t), data: d.series.map((s) => short(s.code)) },
    tooltip: { ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number | null) => (v == null ? 'no data' : opts.format(v)) },
    xAxis: { type: 'category', data: d.years.map(yearLabel), ...axisBase(t) },
    yAxis: { type: 'value', name: opts.unit, nameGap: 12, ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => (opts.axis ?? opts.format)(v) } },
    series: d.series.map((s, i) => ({ name: short(s.code), type: 'bar', barMaxWidth: 32, data: s.values, itemStyle: { color: colors[i % colors.length], borderRadius: [3, 3, 0, 0] } })),
  };
}

export function yearCsv(d: YearSeries, name: string): CsvRow[] {
  return d.years.flatMap((y, i) => d.series.map((s) => ({ year: y, location: s.code, [name]: s.values[i] == null ? null : Math.round(s.values[i]! * 10000) / 10000 })));
}

/** Before and after RTC+B on matched days: perfect foresight and the day-ahead plan. */
export function rtcbOption(t: ChartTheme, p: RtcbPair): EChartsCoreOption {
  return {
    grid: { left: 52, right: 16, top: 48, bottom: 34 },
    legend: { ...legendBase(t), data: ['Before RTC+B', 'After RTC+B'] },
    tooltip: { ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => `${usd(v, 2)} per kW` },
    xAxis: { type: 'category', data: ['Perfect foresight', 'Day-ahead plan'], ...axisBase(t) },
    yAxis: { type: 'value', name: '$/kW over the matched days', nameGap: 12, ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => usd(v, 0) } },
    series: [
      { name: 'Before RTC+B', type: 'bar', barMaxWidth: 56, data: [p.pf.before, p.da.before], itemStyle: { color: t.before, borderRadius: [3, 3, 0, 0] } },
      { name: 'After RTC+B', type: 'bar', barMaxWidth: 56, data: [p.pf.after, p.da.after], itemStyle: { color: t.after, borderRadius: [3, 3, 0, 0] } },
    ],
  };
}

export const rtcbCsv = (p: RtcbPair): CsvRow[] => [
  { strategy: 'perfect foresight', before_usd_per_kw: p.pf.before, after_usd_per_kw: p.pf.after, matched_days: p.days },
  { strategy: 'day-ahead plan', before_usd_per_kw: p.da.before, after_usd_per_kw: p.da.after, matched_days: p.days },
];
