// Chart options for Market > Track record. Plain echarts options built from the track files; no numbers are typed here.
import type { EChartsCoreOption } from 'echarts/core';
import { axisBase, legendBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { usd } from '../../data/format';
import { locName } from '../../data/site';
import { RTCB_GO_LIVE } from '../../v4/config';
import { monthLabel, monthShort, type Range, type ScoreRow } from './model';

const hubShort = (code: string) => locName(code).replace(/ Hub$/, '');
const axisUsd = (v: number) => usd(v, 0);
/** Opacity of a range bar (the actual result sits on top, so the bar stays pale). */
const BAR_FILL = 0.28;
const BACKTEST_FILL = 0.14;

/** Next month: one horizontal bar per hub from P90 (downside) to P10 (upside), with the P50 marked. */
export function nextMonthOption(t: ChartTheme, rows: { hub: string; range: Range }[]): EChartsCoreOption {
  const names = rows.map((r) => hubShort(r.hub));
  return {
    grid: { left: 84, right: 24, top: 36, bottom: 30 },
    legend: { ...legendBase(t), data: ['P90 (downside) to P10 (upside)', 'P50'] },
    tooltip: {
      ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (p: unknown) => {
        const i = (p as { dataIndex: number }[])[0]?.dataIndex ?? 0;
        const r = rows[i]?.range;
        return r ? `<b>${names[i]}</b><br/>P90 (downside) ${usd(r[0], 2)}<br/>P50 ${usd(r[1], 2)}<br/>P10 (upside) ${usd(r[2], 2)}` : '';
      },
    },
    xAxis: { type: 'value', name: '$/kW for the month', nameLocation: 'middle', nameGap: 26, ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: axisUsd } },
    yAxis: { type: 'category', inverse: true, data: names, ...axisBase(t), splitLine: { show: false } },
    series: [
      { name: 'base', type: 'bar', stack: 'range', silent: true, itemStyle: { color: 'transparent' }, data: rows.map((r) => r.range[0]), tooltip: { show: false } },
      { name: 'P90 (downside) to P10 (upside)', type: 'bar', stack: 'range', barWidth: 16, itemStyle: { color: t.blue, opacity: BAR_FILL, borderColor: t.blue, borderWidth: 1, borderRadius: 4 }, data: rows.map((r) => r.range[2] - r.range[0]) },
      { name: 'P50', type: 'scatter', symbol: 'rect', symbolSize: [3, 22], itemStyle: { color: t.blue }, z: 5, data: rows.map((r, i) => [r.range[1], names[i]]) },
    ],
  };
}

export interface MonthPoint { month: string; live: boolean; range: Range; actual: number; inside: boolean }

export const toPoints = (s: { row: ScoreRow; live: boolean }[]): MonthPoint[] =>
  s.map(({ row, live }) => ({ month: row.month, live, range: row.range, actual: row.actual, inside: row.inside }));

/** The first `shown` points keep their values; the rest are null so they are not drawn yet. */
export const revealed = <T,>(points: T[], shown: number): (T | null)[] => points.map((p, i) => (i < shown ? p : null));

/**
 * Past months for one hub: a bar for each month's range (pale and dashed for the backtest, blue for months published in advance),
 * the P50 as a tick and the actual result as a dot (a triangle in the miss colour when it fell outside the range).
 */
export function pastMonthsOption(t: ChartTheme, points: MonthPoint[], shown: number): EChartsCoreOption {
  const vis = revealed(points, shown);
  const cats = points.map((p) => p.month);
  const rtcb = RTCB_GO_LIVE.slice(0, 7);
  return {
    grid: { left: 52, right: 16, top: 64, bottom: 40 },
    legend: { ...legendBase(t), data: ['Range', 'P50', 'Actual, inside', 'Actual, outside'] },
    tooltip: {
      ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (p: unknown) => {
        const i = (p as { dataIndex: number }[])[0]?.dataIndex ?? 0;
        const pt = vis[i];
        if (!pt) return '';
        return `<b>${monthLabel(pt.month)}</b> ${pt.live ? '' : '(backtest)'}<br/>P90 (downside) ${usd(pt.range[0], 2)}<br/>P50 ${usd(pt.range[1], 2)}<br/>P10 (upside) ${usd(pt.range[2], 2)}<br/>Actual ${usd(pt.actual, 2)} ${pt.inside ? 'inside' : pt.actual < pt.range[0] ? 'below P90' : 'above P10'}`;
      },
    },
    xAxis: { type: 'category', data: cats, ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: (v: string) => monthShort(v), hideOverlap: true } },
    yAxis: { type: 'value', ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: axisUsd } },
    series: [
      {
        name: 'base', type: 'bar', stack: 'range', silent: true, itemStyle: { color: 'transparent' }, tooltip: { show: false },
        data: vis.map((p) => (p ? p.range[0] : null)),
        markLine: cats.includes(rtcb)
          ? { silent: true, symbol: 'none', lineStyle: { color: t.muted, type: 'dashed' }, label: { color: t.muted, fontSize: 11, formatter: 'RTC+B', position: 'insideEndTop' }, data: [{ xAxis: rtcb }] }
          : undefined,
      },
      {
        name: 'Range', type: 'bar', stack: 'range', barMaxWidth: 22,
        data: vis.map((p) => (p ? {
          value: p.range[2] - p.range[0],
          itemStyle: p.live
            ? { color: t.blue, opacity: BAR_FILL, borderColor: t.blue, borderWidth: 1 }
            : { color: t.grey[1], opacity: BACKTEST_FILL, borderColor: t.grey[0], borderWidth: 1, borderType: 'dashed' },
        } : null)),
      },
      { name: 'P50', type: 'scatter', symbol: 'rect', symbolSize: [18, 3], itemStyle: { color: t.muted }, z: 4, data: vis.map((p, i) => (p ? [cats[i], p.range[1]] : [cats[i], null])) },
      { name: 'Actual, inside', type: 'scatter', symbol: 'circle', symbolSize: 9, itemStyle: { color: t.green }, z: 6, data: vis.map((p, i) => (p && p.inside ? [cats[i], p.actual] : [cats[i], null])) },
      { name: 'Actual, outside', type: 'scatter', symbol: 'triangle', symbolSize: 11, itemStyle: { color: t.rose }, z: 6, data: vis.map((p, i) => (p && !p.inside ? [cats[i], p.actual] : [cats[i], null])) },
    ],
  };
}

export const nextMonthCsv = (month: string, rows: { hub: string; range: Range }[], dur: number, strategy: string) =>
  rows.map((r) => ({ month, hub: r.hub, duration_h: dur, strategy, p90_downside_usd_per_kw: r.range[0], p50_usd_per_kw: r.range[1], p10_upside_usd_per_kw: r.range[2] }));

export const pastMonthsCsv = (hub: string, dur: number, strategy: string, points: MonthPoint[]) =>
  points.map((p) => ({ month: p.month, hub, duration_h: dur, strategy, published_in_advance: p.live ? 'yes' : 'no (backtest)', p90_downside_usd_per_kw: p.range[0], p50_usd_per_kw: p.range[1], p10_upside_usd_per_kw: p.range[2], actual_usd_per_kw: p.actual, inside: p.inside ? 'yes' : 'no' }));
