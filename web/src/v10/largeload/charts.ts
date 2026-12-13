// Chart options for the Large load page. Pure: data in, echarts option out (the page wraps them in ChartCard).
import { axisBase, legendBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import type { FloorResult } from './model';

const M = 1_000_000;
const fmtM = (v: number) => {
  const d = Math.abs(v) >= 10 * M ? 0 : 1;
  const s = Math.abs(v / M).toFixed(d);
  return `${v < 0 && /[1-9]/.test(s) ? '−' : ''}$${s}M`;
};

export interface EarningsChartInput {
  floors: FloorResult[];
  /** The capital charge of the battery at the middle of the cost range, $ a year; drawn as a line to read the bars against. */
  capitalUsdYr: number;
  capitalLabel: string;
  /** The floor the verdict uses. */
  picked: number;
  withAncillary: boolean;
}

/** Stacked bars by reserve floor: energy, ancillary (when allowed), 4CP avoided. A dashed line marks the yearly capital charge. */
export function earningsOption({ floors, capitalUsdYr, capitalLabel, picked, withAncillary }: EarningsChartInput) {
  return (t: ChartTheme) => {
    const cats = floors.map((f) => `${f.rf}%`);
    const bar = (name: string, color: string, pick: (f: FloorResult) => number) => ({
      id: name, name, type: 'bar' as const, stack: 'earn', barCategoryGap: '34%', itemStyle: { color },
      data: floors.map((f) => ({ value: pick(f), itemStyle: { color, opacity: f.rf === picked ? 1 : 0.62 } })),
    });
    const series: Record<string, unknown>[] = [bar('Energy', t.blue, (f) => f.energyUsd)];
    if (withAncillary) series.push(bar('Ancillary', t.violet, (f) => f.ancillaryUsd));
    series.push(bar('4CP avoided', t.orange, (f) => f.fourCpUsd));
    (series[series.length - 1] as { markLine?: unknown }).markLine = {
      silent: true, symbol: 'none', animation: false,
      lineStyle: { color: t.text, width: 1.5, type: 'dashed' },
      label: { show: true, position: 'insideEndTop', formatter: `${capitalLabel} ${fmtM(capitalUsdYr)}`, color: t.text, fontSize: 11 },
      data: [{ yAxis: capitalUsdYr }],
    };
    return {
      grid: { left: 8, right: 16, top: 40, bottom: 8, containLabel: true },
      legend: { ...legendBase(t), data: series.map((s) => s.name) },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: (ps: { axisValue: string; seriesName: string; value: number; marker: string }[]) =>
          `<b>Reserve floor ${ps[0]?.axisValue}</b><br/>${ps.map((p) => `${p.marker}${p.seriesName}: ${fmtM(p.value)} a year`).join('<br/>')}<br/>Total: ${fmtM(ps.reduce((a, p) => a + p.value, 0))} a year`,
      },
      xAxis: { type: 'category', data: cats, ...axisBase(t), axisTick: { show: false }, name: 'Reserve floor', nameLocation: 'middle', nameGap: 28 },
      yAxis: { type: 'value', ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => fmtM(v) }, min: Math.min(0, ...floors.map((f) => f.energyUsd + f.ancillaryUsd + f.fourCpUsd)) * 1.2, max: Math.max(capitalUsdYr, ...floors.map((f) => f.energyUsd + f.ancillaryUsd + f.fourCpUsd)) * 1.12 },
      series,
    };
  };
}
