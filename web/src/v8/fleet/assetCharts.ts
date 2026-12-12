// Chart options for one battery's page: monthly estimated revenue against its node's opportunity, capture by month, rank by month.
// Pure: rows in, echarts option out. Colours come from the chart theme only.
import type { EChartsCoreOption } from 'echarts/core';
import { axisBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { monthLabel, monthShort, type MonthRow } from './assetModel';

const usd = (v: number | null) => (v === null ? 'n/a' : `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}`);
const pctText = (v: number | null) => (v === null ? 'n/a' : `${Math.round(v * 100)}%`);
const cats = (rows: MonthRow[]) => rows.map((r) => monthShort(r.month));
const GRID = { left: 8, right: 16, top: 36, bottom: 8, containLabel: true };

/** Stacked bars (energy, ancillary services) in $/kW-month with the node's opportunity as a line. Months with missing days are drawn paler. */
export function monthlyOption(rows: MonthRow[]) {
  return (t: ChartTheme): EChartsCoreOption => {
    const base = axisBase(t);
    const part = (i: number) => rows[i]?.coverage !== null && (rows[i]?.coverage ?? 1) < 1;
    return {
      aria: { enabled: true },
      grid: GRID,
      legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 14, itemHeight: 3, itemGap: 14, textStyle: { color: t.muted, fontSize: 11 }, data: ['Energy (estimated)', 'Ancillary services (estimated)', 'What the node offered (energy)'] },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: (ps: unknown) => {
          const i = (ps as { dataIndex: number }[])[0]?.dataIndex ?? 0;
          const r = rows[i];
          if (!r) return '';
          const lines = [`<b>${monthLabel(r.month)}</b>`, `Energy ${usd(r.energy)}/kW`, `Ancillary services ${usd(r.as)}/kW`, `Total ${usd(r.total)}/kW`, `Node offered ${usd(r.opportunity)}/kW`, `Energy capture ${pctText(r.capture)}`];
          if (part(i)) lines.push(`Data for ${Math.round((r.coverage ?? 1) * 100)}% of days`);
          return lines.join('<br/>');
        },
      },
      xAxis: { type: 'category', data: cats(rows), ...base, axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false } },
      yAxis: { type: 'value', ...base, name: '$/kW-month', nameGap: 10, axisLabel: { ...base.axisLabel, formatter: '${value}' } },
      series: [
        {
          name: 'Energy (estimated)', type: 'bar', stack: 'rev', barCategoryGap: '30%', itemStyle: { color: t.blue },
          data: rows.map((r, i) => ({ value: r.energy, itemStyle: { color: t.blue, opacity: part(i) ? 0.55 : 1 } })),
        },
        {
          name: 'Ancillary services (estimated)', type: 'bar', stack: 'rev', itemStyle: { color: t.violet },
          data: rows.map((r, i) => ({ value: r.as, itemStyle: { color: t.violet, opacity: part(i) ? 0.55 : 1 } })),
        },
        {
          name: 'What the node offered (energy)', type: 'line', data: rows.map((r) => r.opportunity), symbol: 'circle', symbolSize: 7,
          lineStyle: { color: t.orange, width: 2, type: 'dashed' }, itemStyle: { color: t.orange }, connectNulls: false, z: 5,
        },
      ],
    };
  };
}

/** Energy capture by month, with 100% marked: the most a battery could take with perfect foresight at this node. */
export function captureOption(rows: MonthRow[]) {
  return (t: ChartTheme): EChartsCoreOption => {
    const base = axisBase(t);
    const top = Math.max(1, ...rows.map((r) => r.capture ?? 0));
    return {
      aria: { enabled: true },
      grid: { ...GRID, top: 16 },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis',
        formatter: (ps: unknown) => {
          const i = (ps as { dataIndex: number }[])[0]?.dataIndex ?? 0;
          const r = rows[i];
          return r ? `<b>${monthLabel(r.month)}</b><br/>Energy capture ${pctText(r.capture)}` : '';
        },
      },
      xAxis: { type: 'category', data: cats(rows), ...base, axisTick: { show: false } },
      yAxis: { type: 'value', ...base, min: 0, max: Math.ceil(top * 10) / 10, axisLabel: { ...base.axisLabel, formatter: (v: number) => `${Math.round(v * 100)}%` } },
      series: [{
        name: 'Energy capture', type: 'line', data: rows.map((r) => r.capture), symbol: 'circle', symbolSize: 8, connectNulls: false,
        lineStyle: { color: t.blue, width: 2.5 }, itemStyle: { color: t.blue },
        markLine: { silent: true, symbol: 'none', animation: false, lineStyle: { color: t.axis, type: 'dashed', width: 1 }, label: { color: t.muted, fontSize: 11, formatter: '100%', position: 'insideEndTop' }, data: [{ yAxis: 1 }] },
      }],
    };
  };
}

/** Rank by month, 1 at the top. */
export function rankOption(rows: MonthRow[]) {
  return (t: ChartTheme): EChartsCoreOption => {
    const base = axisBase(t);
    const worst = Math.max(2, ...rows.map((r) => r.rank ?? 0));
    return {
      aria: { enabled: true },
      grid: { ...GRID, top: 16 },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis',
        formatter: (ps: unknown) => {
          const i = (ps as { dataIndex: number }[])[0]?.dataIndex ?? 0;
          const r = rows[i];
          return r ? `<b>${monthLabel(r.month)}</b><br/>Rank ${r.rank ?? 'n/a'}` : '';
        },
      },
      xAxis: { type: 'category', data: cats(rows), ...base, axisTick: { show: false } },
      yAxis: { type: 'value', ...base, inverse: true, min: 1, max: worst + 1, minInterval: 1 },
      series: [{
        name: 'Rank', type: 'line', data: rows.map((r) => r.rank), symbol: 'circle', symbolSize: 8, connectNulls: false,
        lineStyle: { color: t.violet, width: 2.5 }, itemStyle: { color: t.violet },
      }],
    };
  };
}

/** Rows behind the monthly chart, for Download CSV. */
export function monthlyCsv(rows: MonthRow[]) {
  return rows.map((r) => ({
    month: r.month, energy_usd_per_kw: r.energy, ancillary_usd_per_kw: r.as, total_usd_per_kw: r.total,
    node_opportunity_usd_per_kw: r.opportunity, energy_capture: r.capture, rank: r.rank, rank_previous_month: r.rankPrev, share_of_days_with_data: r.coverage,
  }));
}
