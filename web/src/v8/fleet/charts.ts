// The two Fleet charts as echarts options, built from the model. Pure apart from the colours they take from the chart theme.
import type { EChartsCoreOption } from 'echarts/core';
import { axisBase, legendBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { num, pct, usd } from '../../data/format';
import { UNKNOWN_ZONE } from './config';
import {
  bubbleSize, durationH, monthLabel, monthShort, ownerName, zoneName,
  type BubbleModel, type BubblePoint, type MonthPoint,
} from './model';
import type { FleetAsset } from './types';

/** One chart colour per load zone. The unknown zone is grey. */
export function zoneColor(t: ChartTheme, z: string): string {
  switch (z) {
    case 'LZ_NORTH': return t.blue;
    case 'LZ_HOUSTON': return t.orange;
    case 'LZ_SOUTH': return t.green;
    case 'LZ_WEST': return t.violet;
    default: return t.grey[0];
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The tooltip body for one battery. Says "estimated" beside every dollar figure. */
export function bubbleTip(a: FleetAsset): string {
  const len = durationH(a);
  return [
    `<b>${esc(a.name)}</b>`,
    `${esc(ownerName(a))}${a.node ? ` · node ${esc(a.node)}` : ''}`,
    `${num(a.mw)} MW${len != null ? ` · ${len} h` : ''} · ${zoneName(a.zone ?? UNKNOWN_ZONE)}`,
    `Node opportunity ${usd(a.opportunity, 2)}/kW-month`,
    `Energy capture ${pct(a.capture, 0)}`,
    `Estimated ${usd(a.perKw, 2)}/kW-month in all (rank ${a.rank})`,
    '<span style="opacity:.7">Click to open its page</span>',
  ].join('<br/>');
}

/**
 * Opportunity (x) against energy capture (y), one bubble per battery sized by MW, one series per load zone.
 * The axes are the same in every month, so a bubble that moves really moved. A battery with no row this month is drawn nowhere.
 */
export function bubbleOption(t: ChartTheme, model: BubbleModel, frame: Record<string, BubblePoint[]>): EChartsCoreOption {
  const series = model.zones.map((z) => ({
    id: `zone-${z}`,
    name: zoneName(z),
    type: 'scatter' as const,
    symbolSize: (v: unknown) => (Array.isArray(v) && typeof v[2] === 'number' ? bubbleSize(v[2]) : 0),
    itemStyle: { color: zoneColor(t, z), opacity: 0.72, borderColor: zoneColor(t, z), borderWidth: 1 },
    emphasis: { focus: 'self' as const, scale: 1.12, itemStyle: { opacity: 1, borderColor: t.text, borderWidth: 1.5 } },
    data: frame[z].map((p) => ({ id: p.id, name: p.name, value: p.value ?? ['-', '-', '-'], asset: p.asset })),
  }));
  // A quiet reference line at 100%: a battery on it captured everything a perfect-foresight schedule found at its node.
  series.push({
    id: 'ref', name: 'ref', type: 'scatter' as never, symbolSize: () => 0, data: [], silent: true,
    markLine: { silent: true, symbol: 'none', lineStyle: { color: t.axis, type: 'dashed', width: 1 }, label: { formatter: '100%', color: t.muted, fontSize: 11, position: 'insideEndTop' }, data: [{ yAxis: 1 }] },
  } as never);
  return {
    animationDurationUpdate: 800,
    animationEasingUpdate: 'cubicInOut',
    grid: { top: 40, left: 64, right: 20, bottom: 52 },
    legend: { ...legendBase(t), data: model.zones.map(zoneName), selectedMode: true },
    tooltip: {
      ...tooltipBase(t),
      trigger: 'item',
      formatter: (p: { data?: { asset?: FleetAsset | null } }) => (p.data?.asset ? bubbleTip(p.data.asset) : ''),
    },
    xAxis: {
      ...axisBase(t), type: 'value', min: 0, max: model.xMax, name: 'What the node offered, $/kW-month', nameLocation: 'middle', nameGap: 32,
      axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => usd(v, 0) },
    },
    yAxis: {
      ...axisBase(t), type: 'value', min: 0, max: model.yMax, name: 'Energy capture', nameLocation: 'middle', nameGap: 46,
      axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => pct(v, 0) },
    },
    series,
  };
}

/** Fleet size and the typical battery by month: bars for MW reporting, a line for the median $/kW-month. The chosen month is picked out. */
export function byMonthOption(t: ChartTheme, points: MonthPoint[], selected: string): EChartsCoreOption {
  return {
    grid: { top: 64, left: 56, right: 56, bottom: 36 },
    legend: { ...legendBase(t), data: ['MW reporting', 'Median, estimated $/kW-month'] },
    tooltip: {
      ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (items: { dataIndex: number }[]) => {
        const p = points[items[0]?.dataIndex];
        return p ? `<b>${monthLabel(p.month)}</b><br/>${num(p.mw)} MW in ${num(p.n)} batteries<br/>Median ${usd(p.medianPerKw, 2)}/kW-month (estimated)` : '';
      },
    },
    xAxis: { ...axisBase(t), type: 'category', data: points.map((p) => monthShort(p.month)), axisLabel: { ...axisBase(t).axisLabel, interval: 0, hideOverlap: true } },
    yAxis: [
      { ...axisBase(t), type: 'value', name: 'MW', nameLocation: 'end', axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => num(v) } },
      { ...axisBase(t), type: 'value', name: '$/kW-month', nameLocation: 'end', position: 'right', splitLine: { show: false }, axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => usd(v, 0) } },
    ],
    series: [
      {
        id: 'mw', name: 'MW reporting', type: 'bar', barMaxWidth: 36, itemStyle: { borderRadius: [4, 4, 0, 0] },
        data: points.map((p) => ({ value: p.mw, itemStyle: { color: p.month === selected ? t.highlight : t.grey[1], opacity: p.month === selected ? 1 : 0.55 } })),
      },
      {
        id: 'median', name: 'Median, estimated $/kW-month', type: 'line', yAxisIndex: 1, symbolSize: 8, smooth: false, lineStyle: { color: t.blue, width: 2.5 }, itemStyle: { color: t.blue },
        data: points.map((p) => p.medianPerKw),
      },
    ],
  };
}
