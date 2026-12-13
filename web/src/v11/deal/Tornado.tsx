// What moves NPV most: each input moved down and up on its own (moved here from Economics, v11 Step 2). The base case is the merchant P50
// year with no debt, so it answers "which input matters to the project", while the Returns card answers "what does equity earn".
import { useMemo } from 'react';
import { Card, type CsvData } from '../../components/Card';
import { Chart, axisBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { type TornadoRow } from '../../data/economics';
import { usd } from '../../data/format';

export function TornadoCard({ rows, base, scenario }: { rows: TornadoRow[]; base: number; scenario: string }) {
  // Row order: echarts draws a category axis bottom-up, so reverse to put the largest swing on top.
  const build = useMemo(() => {
    const ordered = [...rows].reverse();
    const lo = ordered.map((r) => Math.min(r.npvLow, r.npvHigh) - base);
    const hi = ordered.map((r) => Math.max(r.npvLow, r.npvHigh) - base);
    return (t: ChartTheme) => ({
      grid: { left: 8, right: 16, top: 28, bottom: 28, containLabel: true },
      legend: { top: 0, left: 0, icon: 'circle', itemWidth: 8, itemHeight: 8, itemGap: 16, textStyle: { color: t.muted, fontSize: 11 } },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: (p: { dataIndex: number }[]) => {
          const r = ordered[p[0].dataIndex];
          return `<b>${r.label}</b><br/>${r.lowText}: NPV ${usd(r.npvLow, 0)}/kW<br/>${r.highText}: NPV ${usd(r.npvHigh, 0)}/kW<br/>Base: ${usd(base, 0)}/kW`;
        },
      },
      xAxis: {
        type: 'value', ...axisBase(t), name: 'Change in NPV, $/kW', nameLocation: 'middle', nameGap: 26,
        axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => (v > 0 ? `+${v}` : `${v}`) },
      },
      yAxis: { type: 'category', data: ordered.map((r) => r.label), ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, margin: 8, color: t.text } },
      series: [
        { name: 'NPV falls', type: 'bar', stack: 'swing', data: lo, barMaxWidth: 20, itemStyle: { color: t.orange } },
        {
          name: 'NPV rises', type: 'bar', stack: 'swing', data: hi, barMaxWidth: 20, itemStyle: { color: t.green },
          markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: t.grey[1], type: 'solid', width: 1 }, data: [{ xAxis: 0 }] },
        },
      ],
    });
  }, [rows, base]);
  const csv = (): CsvData => ({
    filename: 'deal_sensitivity.csv',
    headers: ['input', 'lower_value', 'npv_at_lower_usd_per_kw', 'higher_value', 'npv_at_higher_usd_per_kw', 'base_npv_usd_per_kw'],
    rows: rows.map((r) => [r.label, r.lowText, Math.round(r.npvLow * 100) / 100, r.highText, Math.round(r.npvHigh * 100) / 100, Math.round(base * 100) / 100]),
  });
  return (
    <Card
      title="What moves project NPV most" terms="tornado"
      subtitle={`Each input moved down and up on its own, others held · merchant P50, no debt · base NPV ${usd(base, 0)}/kW · ${scenario}`} csv={csv}
    >
      {(ex) => <Chart build={build} height={ex ? '70vh' : 360} label="Sensitivity tornado chart of net present value" />}
    </Card>
  );
}

