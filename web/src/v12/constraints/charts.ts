// Chart option for one constraint: binding hours by month as bars, the month on screen marked, and the mean shadow price as a line.
import type { EChartsCoreOption } from 'echarts/core';
import { axisBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { MONTHS, num, usd } from '../../data/format';
import type { CsvRow } from '../../v6/ui/chartCsv';
import type { Constraint } from './model';

export function constraintOption(t: ChartTheme, c: Constraint, mark: number, last: number): EChartsCoreOption {
  const bars = c.hours.map((h, i) => (i > last ? null : { value: h, itemStyle: { color: i === mark ? t.highlight : t.blue, borderRadius: [3, 3, 0, 0] } }));
  const price = c.meanShadow.map((v, i) => (i > last || v === null ? null : v));
  return {
    grid: { left: 52, right: 56, top: 48, bottom: 28 },
    legend: { top: 0, left: 'center', textStyle: { color: t.muted, fontSize: 11 }, itemWidth: 12, itemHeight: 8 },
    tooltip: {
      ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (ps: { dataIndex: number }[]) => {
        const i = ps[0].dataIndex;
        const p = c.meanShadow[i];
        return `<b>${MONTHS[i]}</b><br/>${num(c.hours[i])} hours binding<br/>${p === null ? 'no shadow price' : `${usd(p, 2)}/MWh mean shadow price`}`;
      },
    },
    xAxis: { type: 'category', data: [...MONTHS], ...axisBase(t) },
    yAxis: [
      { type: 'value', name: 'hours', nameGap: 8, ...axisBase(t) },
      { type: 'value', name: '$/MWh', nameGap: 8, position: 'right', ...axisBase(t), splitLine: { show: false } },
    ],
    series: [
      { name: 'Binding hours', type: 'bar', barMaxWidth: 28, data: bars },
      { name: 'Mean shadow price', type: 'line', yAxisIndex: 1, data: price, symbol: 'circle', symbolSize: 6, connectNulls: false, lineStyle: { color: t.text, width: 2 }, itemStyle: { color: t.text } },
    ],
  };
}

export function constraintCsv(c: Constraint, year: number): CsvRow[] {
  return c.hours.map((h, i) => ({
    constraint: c.id, month: `${year}-${String(i + 1).padStart(2, '0')}`, binding_hours: h,
    mean_shadow_usd_per_mwh: c.meanShadow[i] === null ? null : Math.round((c.meanShadow[i] as number) * 100) / 100,
    max_shadow_usd_per_mwh: c.maxShadow[i] === null ? null : Math.round((c.maxShadow[i] as number) * 100) / 100,
  }));
}
