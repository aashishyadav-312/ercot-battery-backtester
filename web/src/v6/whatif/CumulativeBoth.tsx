// The running total with the what-if and the base run on one chart (v6 Step 8): shown instead of the single-series card while a
// what-if is on, so the cost of the what-if is the gap between the two lines.
import { useMemo } from 'react';
import { axisBase, legendBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { fmtDate, usd } from '../../data/format';
import type { Run } from '../../data/types';
import { ChartCard } from '../ui/ChartCard';

const cumulative = (run: Run) => {
  const k = run.meta.power_mw * 1000;
  let c = 0;
  return run.daily.revenue.map((r) => (c += r / k));
};

export function CumulativeBoth({ run, base }: { run: Run; base: Run }) {
  const w = useMemo(() => cumulative(run), [run]);
  const b = useMemo(() => cumulative(base), [base]);
  const option = (t: ChartTheme) => ({
    grid: { left: 52, right: 14, top: 56, bottom: 30 },
    legend: { ...legendBase(t), data: ['What-if', 'Base'] },
    tooltip: {
      ...tooltipBase(t), trigger: 'axis',
      formatter: (ps: { seriesName: string; value: [string, number] }[]) => `<b>${fmtDate(ps[0].value[0])}</b>` + ps.map((p) => `<br/>${p.seriesName}: ${usd(p.value[1], 2)} per kW`).join(''),
    },
    xAxis: { type: 'time', ...axisBase(t), splitLine: { show: false } },
    yAxis: { type: 'value', ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' }, name: '$/kW', nameGap: 14 },
    series: [
      { name: 'What-if', type: 'line', showSymbol: false, lineStyle: { width: 3, color: t.orange }, itemStyle: { color: t.orange }, data: run.daily.date.map((d, i) => [d, w[i]]) },
      { name: 'Base', type: 'line', showSymbol: false, lineStyle: { width: 2, type: 'dashed', color: t.blue }, itemStyle: { color: t.blue }, data: base.daily.date.map((d, i) => [d, b[i]]) },
    ],
  });
  return (
    <ChartCard
      title="Cumulative revenue, what-if and base" subtitle="Running total in $ per kW of power capacity, perfect foresight: the what-if against the real prices."
      note="What-if on past prices, not a forecast." option={option} height={300}
      csv={() => run.daily.date.map((d, i) => ({ date: d, what_if_cumulative_usd_per_kw: +w[i].toFixed(4), base_cumulative_usd_per_kw: base.daily.date[i] === d ? +b[i].toFixed(4) : null }))}
    />
  );
}
