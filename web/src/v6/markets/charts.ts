// Chart options and CSV rows for Markets > Prices. Each builder is a pure function of the statistics in stats.ts, so a test can
// check what a chart is given without drawing it.
import type { EChartsCoreOption } from 'echarts/core';
import { axisBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { MONTHS, num, usd } from '../../data/format';
import type { CsvRow } from '../ui/chartCsv';
import type { DurationCurve, DaySpread, Histogram, HourMonth, HeatMode } from './stats';
import { matrixRange } from './stats';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;

/** What the heatmap's colour means for each switch position, for the subtitle and the legend ends. */
export const HEAT_WORDS: Record<HeatMode, { title: string; lede: string; unit: string }> = {
  rt: { title: 'Real-time', lede: 'Average real-time price by hour of day and month.', unit: '$/MWh' },
  da: { title: 'Day-ahead', lede: 'Average day-ahead price by hour of day and month.', unit: '$/MWh' },
  diff: { title: 'Real-time minus day-ahead', lede: 'Average real-time price minus the day-ahead price for the same hour, by hour of day and month. Orange: real-time was higher.', unit: '$/MWh' },
};

/** Hour by month heatmap. `signed` colours below and above zero in two hues around the surface colour. */
export function heatmapOption(t: ChartTheme, m: HourMonth, signed: boolean, unit = '$/MWh'): EChartsCoreOption {
  const cells: [number, number, number][] = [];
  m.forEach((row, mi) => row.forEach((v, h) => { if (v != null) cells.push([h, mi, v]); }));
  const r = matrixRange(m);
  const cap = Math.max(Math.abs(r.min), Math.abs(r.max)) || 1;
  return {
    grid: { left: 40, right: 16, top: 8, bottom: 64 },
    tooltip: {
      ...tooltipBase(t), trigger: 'item',
      formatter: (p: { value: [number, number, number] }) => `<b>${MONTHS[p.value[1]]}, ${hourLabel(p.value[0])}</b><br/>${usd(p.value[2], 1)} per MWh`,
    },
    xAxis: {
      type: 'category', data: HOURS.map(hourLabel), ...axisBase(t), splitLine: { show: false },
      axisLabel: { ...axisBase(t).axisLabel, interval: 2 },
    },
    yAxis: { type: 'category', data: [...MONTHS], inverse: true, ...axisBase(t), splitLine: { show: false } },
    visualMap: {
      min: signed ? -cap : Math.min(0, r.min), max: signed ? cap : r.max, calculable: false, orient: 'horizontal', left: 'center', bottom: 0,
      itemWidth: 12, itemHeight: 180, textStyle: { color: t.muted, fontSize: 11 },
      text: [`${usd(signed ? cap : r.max, 0)}`, `${usd(signed ? -cap : Math.min(0, r.min), 0)}`], formatter: (v: number) => usd(v, 0),
      inRange: { color: signed ? [t.blue, t.surface, t.orange] : [t.surface, t.blue] },
    },
    series: [{
      name: unit, type: 'heatmap', data: cells,
      itemStyle: { borderColor: t.surface, borderWidth: 1.5, borderRadius: 2 },
      emphasis: { itemStyle: { borderColor: t.text, borderWidth: 1.5 } },
    }],
  };
}

export function heatmapCsv(m: HourMonth, valueName: string): CsvRow[] {
  const rows: CsvRow[] = [];
  m.forEach((row, mi) => row.forEach((v, h) => rows.push({ month: MONTHS[mi], hour: h, [valueName]: v == null ? null : Math.round(v * 100) / 100 })));
  return rows;
}

/** Price duration curve: price against the share of intervals at or above it. `clipped` cuts the axis at the clip percentile. */
export function curveOption(t: ChartTheme, c: DurationCurve, clipped: boolean): EChartsCoreOption {
  const top = clipped ? c.clip : undefined;
  const levels = c.above.filter((a) => a.level > 0 && (top == null || a.level <= top) && a.level <= c.max);
  return {
    grid: { left: 56, right: 24, top: 16, bottom: 40 },
    tooltip: {
      ...tooltipBase(t), trigger: 'axis',
      formatter: (ps: { value: [number, number] }[]) => `${usd(ps[0].value[1], 0)} per MWh<br/>reached or beaten in ${num(ps[0].value[0], 1)}% of intervals`,
    },
    xAxis: { type: 'value', min: 0, max: 100, name: '% of intervals at or above', nameLocation: 'middle', nameGap: 26, ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: '{value}%' } },
    yAxis: { type: 'value', max: top, name: '$/MWh', nameGap: 8, ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => usd(v, 0) } },
    series: [{
      name: 'Price', type: 'line', showSymbol: false, data: c.points, lineStyle: { width: 2.5, color: t.blue }, itemStyle: { color: t.blue },
      areaStyle: { color: t.blue, opacity: 0.08 },
      markLine: {
        silent: true, symbol: 'none', lineStyle: { color: t.grey[0], type: 'dashed', width: 1 },
        label: { color: t.muted, fontSize: 11, position: 'insideEndTop', formatter: (p: { value: number }) => usd(p.value, 0) },
        data: levels.map((a) => ({ yAxis: a.level })),
      },
    }],
  };
}

export function curveCsv(c: DurationCurve): CsvRow[] {
  return c.points.map(([share, price]) => ({ share_of_intervals_at_or_above_pct: Math.round(share * 1000) / 1000, price_usd_per_mwh: price }));
}

/** Daily spread over the year, one point a day. */
export function spreadLineOption(t: ChartTheme, days: DaySpread[]): EChartsCoreOption {
  return {
    grid: { left: 56, right: 16, top: 16, bottom: 34 },
    tooltip: { ...tooltipBase(t), trigger: 'axis', formatter: (ps: { value: [string, number] }[]) => `<b>${ps[0].value[0]}</b><br/>${usd(ps[0].value[1], 0)} per MWh` },
    xAxis: { type: 'time', ...axisBase(t), splitLine: { show: false } },
    yAxis: { type: 'value', name: '$/MWh', nameGap: 8, ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => usd(v, 0) } },
    series: [{ name: 'Daily spread', type: 'line', showSymbol: false, data: days.map((d) => [d.date, d.spread]), lineStyle: { width: 1.5, color: t.blue }, itemStyle: { color: t.blue } }],
  };
}

export function spreadHistogramOption(t: ChartTheme, h: Histogram): EChartsCoreOption {
  const labels = h.counts.map((_, i) => `${usd(h.edges[i], 0)} to ${usd(h.edges[i + 1], 0)}`);
  return {
    grid: { left: 48, right: 16, top: 16, bottom: 48 },
    tooltip: { ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (ps: { dataIndex: number }[]) => `<b>${labels[ps[0].dataIndex]}</b><br/>${num(h.counts[ps[0].dataIndex])} days` },
    xAxis: { type: 'category', data: h.counts.map((_, i) => usd(h.edges[i], 0)), ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, interval: 'auto' } },
    yAxis: { type: 'value', name: 'days', nameGap: 8, minInterval: 1, ...axisBase(t) },
    series: [{ name: 'Days', type: 'bar', barCategoryGap: '8%', data: h.counts, itemStyle: { color: t.blue, borderRadius: [3, 3, 0, 0] } }],
  };
}

export function spreadCsv(days: DaySpread[]): CsvRow[] {
  return days.map((d) => ({ date: d.date, daily_spread_usd_per_mwh: Math.round(d.spread * 100) / 100 }));
}

/** One bar for each month. `unit` is the axis name. Values may be null (no data). */
export function monthBarsOption(t: ChartTheme, values: (number | null)[], opts: { unit: string; format: (v: number) => string; signed?: boolean }): EChartsCoreOption {
  return {
    grid: { left: 52, right: 16, top: 16, bottom: 30 },
    tooltip: { ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (ps: { dataIndex: number }[]) => { const v = values[ps[0].dataIndex]; return `<b>${MONTHS[ps[0].dataIndex]}</b><br/>${v == null ? 'no data' : opts.format(v)}`; } },
    xAxis: { type: 'category', data: [...MONTHS], ...axisBase(t) },
    yAxis: { type: 'value', name: opts.unit, nameGap: 8, ...axisBase(t) },
    series: [{
      name: opts.unit, type: 'bar', barMaxWidth: 28, data: values,
      itemStyle: { color: (p: { value: number | null }) => (opts.signed && p.value != null && p.value > 0 ? t.orange : t.blue), borderRadius: [3, 3, 0, 0] },
    }],
  };
}

export function monthCsv(values: (number | null)[], name: string): CsvRow[] {
  return values.map((v, i) => ({ month: MONTHS[i], [name]: v == null ? null : Math.round(v * 100) / 100 }));
}
