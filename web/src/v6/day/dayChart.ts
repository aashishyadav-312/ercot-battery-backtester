// The Day replay chart: three panels on one time axis (Central time): prices, battery power, state of charge.
import type { EChartsCoreOption } from 'echarts/core';
import { axisBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { fade } from '../../theme/chartColors';
import { clock, type DayView } from './dayModel';

const LEFT = 58;
const RIGHT = 16;
/** Top and height of the three panels, px. */
const PANELS = [
  { top: 74, height: 150 },
  { top: 278, height: 130 },
  { top: 462, height: 100 },
] as const;
export const DAY_CHART_HEIGHT = 612;

const sign = (v: number) => (v < 0 ? '−' : '');
const money = (v: number | null) => (v == null ? 'n/a' : `${sign(v)}$${Math.abs(v).toFixed(2)}`);

export function dayChartOption(t: ChartTheme, v: DayView, powerMw: number, energyMwh: number, cursor: number | null): EChartsCoreOption {
  const labels = v.t.map(clock);
  const base = axisBase(t);
  const mark = (name: string) => cursor == null ? undefined : ({
    silent: true, symbol: 'none', animation: false, label: { show: false },
    lineStyle: { color: t.text, width: 1.5, type: 'solid' as const, opacity: 0.8 },
    data: [{ xAxis: Math.min(labels.length - 1, Math.max(0, Math.round(cursor))), name }],
  });
  const title = (text: string, i: number) => ({ text, left: 0, top: PANELS[i].top - 26, textStyle: { color: t.muted, fontSize: 12, fontWeight: 600 as const } });
  const xAxis = (i: number) => ({
    ...base, type: 'category' as const, data: labels, gridIndex: i, boundaryGap: true,
    axisLabel: { ...base.axisLabel, show: i === 2, interval: (idx: number) => idx % 12 === 0, hideOverlap: true },
    axisTick: { show: false },
  });
  const yAxis = (i: number, name: string, extra: object) => ({ ...base, type: 'value' as const, gridIndex: i, name, nameGap: 8, nameTextStyle: { ...base.nameTextStyle, align: 'right' as const }, ...extra });

  return {
    aria: { enabled: true },
    title: [title('Prices, $/MWh', 0), title('Battery power, MW', 1), title('State of charge, MWh', 2)],
    legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 14, itemHeight: 3, itemGap: 14, textStyle: { color: t.muted, fontSize: 11 }, data: ['Real-time', 'Day-ahead', 'Charging', 'Discharging'] },
    grid: PANELS.map((p) => ({ left: LEFT, right: RIGHT, top: p.top, height: p.height })),
    xAxis: [xAxis(0), xAxis(1), xAxis(2)],
    yAxis: [
      yAxis(0, '', { scale: true }),
      yAxis(1, '', { min: -powerMw, max: powerMw, splitNumber: 2 }),
      yAxis(2, '', { min: 0, max: energyMwh, splitNumber: 2 }),
    ],
    axisPointer: { link: [{ xAxisIndex: 'all' }], lineStyle: { color: t.axis } },
    tooltip: {
      ...tooltipBase(t),
      trigger: 'axis',
      axisPointer: { type: 'line' },
      formatter: (p: unknown) => {
        const i = (p as { dataIndex: number }[])[0]?.dataIndex ?? 0;
        const rows = [
          `<b>${labels[i]}</b>`,
          `Real-time ${money(v.rt[i])}`,
          `Day-ahead ${money(v.da[i])}`,
          v.chargeMw[i] > 0 ? `Charging ${v.chargeMw[i].toFixed(1)} MW` : v.dischargeMw[i] > 0 ? `Discharging ${v.dischargeMw[i].toFixed(1)} MW` : 'Idle',
          `Charge ${v.socMwh[i].toFixed(1)} MWh`,
        ];
        return rows.join('<br/>');
      },
    },
    series: [
      {
        name: 'Real-time', type: 'line', xAxisIndex: 0, yAxisIndex: 0, data: v.rt, symbol: 'none', lineStyle: { color: t.grey[0], width: 1.5 }, itemStyle: { color: t.grey[0] },
        markLine: mark('rt'),
      },
      {
        name: 'Day-ahead', type: 'line', xAxisIndex: 0, yAxisIndex: 0, data: v.da, step: 'start', symbol: 'none', connectNulls: false,
        lineStyle: { color: t.plan, width: 2 }, itemStyle: { color: t.plan },
      },
      {
        name: 'Charging', type: 'bar', stack: 'mw', xAxisIndex: 1, yAxisIndex: 1, data: v.chargeMw.map((x) => (x > 0 ? -x : 0)), itemStyle: { color: t.charge }, barCategoryGap: '8%',
        markLine: mark('battery'),
      },
      { name: 'Discharging', type: 'bar', stack: 'mw', xAxisIndex: 1, yAxisIndex: 1, data: v.dischargeMw, itemStyle: { color: t.discharge } },
      {
        name: 'State of charge', type: 'line', xAxisIndex: 2, yAxisIndex: 2, data: v.socMwh, symbol: 'none', lineStyle: { color: t.violet, width: 2 }, itemStyle: { color: t.violet },
        areaStyle: { color: fade(t.violet, 0.3) },
        markLine: mark('soc'),
      },
    ],
  };
}
