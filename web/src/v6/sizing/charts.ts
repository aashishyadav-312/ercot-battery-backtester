// Chart options for Best length and the range across years (v6 Step 9). Pure: data in, echarts option out.
import { axisBase, legendBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { usd } from '../../data/format';
import type { LengthRow } from './sizing';

export const hoursLabel = (d: number) => `${d} h`;

/** Revenue in $/kW-yr as bars (left axis) and NPV per kW as a line (right axis), by duration, the best length marked. */
export function lengthOption(rows: LengthRow[], best: LengthRow | null, revenueName: string) {
  return (t: ChartTheme) => ({
    grid: { left: 8, right: 8, top: 40, bottom: 8, containLabel: true },
    legend: legendBase(t),
    tooltip: {
      ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (ps: { dataIndex: number }[]) => {
        const r = rows[ps[0].dataIndex];
        return `<b>${hoursLabel(r.durationH)}</b>${r === best ? ' (highest NPV)' : ''}<br/>${revenueName}: ${usd(r.revenuePerKwYr, 0)}/kW-yr<br/>NPV: ${usd(r.npv, 0)}/kW`;
      },
    },
    xAxis: { type: 'category', data: rows.map((r) => hoursLabel(r.durationH)), ...axisBase(t), name: 'Duration', nameLocation: 'middle', nameGap: 28 },
    yAxis: [
      { type: 'value', ...axisBase(t), name: '$/kW-yr', nameGap: 10, axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' } },
      { type: 'value', ...axisBase(t), name: 'NPV $/kW', nameGap: 10, splitLine: { show: false }, axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' } },
    ],
    series: [
      {
        name: revenueName, type: 'bar', barMaxWidth: 28, yAxisIndex: 0,
        data: rows.map((r) => ({ value: r.revenuePerKwYr, itemStyle: { color: r === best ? t.highlight : t.foresight, borderRadius: [4, 4, 0, 0] } })),
      },
      {
        name: 'NPV per kW', type: 'line', yAxisIndex: 1, symbol: 'circle', symbolSize: 7, lineStyle: { color: t.text, width: 2 }, itemStyle: { color: t.text },
        data: rows.map((r) => r.npv),
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: t.grey[1], type: 'dashed', width: 1 }, data: [{ yAxis: 0 }] },
      },
    ],
  });
}

/** Energy cost at which NPV is zero, by duration, with the energy cost now in use as a dashed line. */
export function breakevenOption(rows: LengthRow[], costPerKwh: number) {
  return (t: ChartTheme) => ({
    grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (ps: { dataIndex: number }[]) => {
        const r = rows[ps[0].dataIndex];
        return `<b>${hoursLabel(r.durationH)}</b><br/>Breakeven energy cost: ${r.breakevenPerKwh == null ? 'none' : `${usd(r.breakevenPerKwh, 0)}/kWh`}<br/>Your energy cost: ${usd(costPerKwh, 0)}/kWh`;
      },
    },
    xAxis: { type: 'category', data: rows.map((r) => hoursLabel(r.durationH)), ...axisBase(t) },
    yAxis: { type: 'value', ...axisBase(t), name: '$/kWh', nameGap: 10, axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' } },
    series: [{
      name: 'Breakeven energy cost', type: 'bar', barMaxWidth: 28,
      data: rows.map((r) => ({ value: r.breakevenPerKwh, itemStyle: { color: (r.breakevenPerKwh ?? -Infinity) >= costPerKwh ? t.green : t.orange, borderRadius: [4, 4, 0, 0] } })),
      markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: t.text, type: 'dashed', width: 1 }, data: [{ yAxis: costPerKwh }] },
    }],
  });
}
