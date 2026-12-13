// Chart options for the Deal page. Pure: data in, echarts option out (the page wraps them in ChartCard).
import { axisBase, legendBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { usd } from '../../data/format';
import { DEBT_ORDER, DEBT_SHORT, STYLE } from './config';
import type { DealResult } from './deal';
import type { DebtKey } from './model';

export interface FanInput {
  series: DealResult['series'];
  /** Years the toll is paid; the toll line stops after this many. */
  tollYears: number;
  /** The toll as a yearly figure, $/kW-yr. */
  tollPerYear: number;
}

/** Yearly merchant revenue as a band from P90 (downside) to P10 (upside) with the P50 line, and the toll as a flat line over its term. */
export function fanOption({ series, tollYears, tollPerYear }: FanInput) {
  return (t: ChartTheme) => {
    const years = series.p50.map((_, i) => i + 1);
    const lo = series.p90;
    const hi = series.p10;
    const mid = series.p50;
    const toll = years.map((y) => (y <= tollYears ? tollPerYear : null));
    const line = (name: string, data: (number | null)[], color: string, width: number, extra: Record<string, unknown> = {}) => ({
      name, type: 'line' as const, data, symbol: 'none', smooth: false, z: 3,
      lineStyle: { color, width }, itemStyle: { color }, emphasis: { disabled: true }, ...extra,
    });
    return {
      grid: { left: 8, right: 16, top: 40, bottom: 34, containLabel: true },
      legend: { ...legendBase(t), data: ['P10 (upside)', 'P50', 'P90 (downside)', 'Toll'] },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: t.axis } },
        formatter: (ps: { axisValue: string; dataIndex: number }[]) => {
          const i = ps[0]?.dataIndex ?? 0;
          const rows = [`P10 (upside): ${usd(hi[i], 0)}`, `P50: ${usd(mid[i], 0)}`, `P90 (downside): ${usd(lo[i], 0)}`];
          if (toll[i] !== null) rows.push(`Toll: ${usd(toll[i], 0)}`);
          return `<b>Year ${years[i]}</b> · $/kW-yr<br/>${rows.join('<br/>')}`;
        },
      },
      xAxis: { type: 'category', data: years, boundaryGap: false, ...axisBase(t), name: 'Year of operation', nameLocation: 'middle', nameGap: 26 },
      yAxis: { type: 'value', ...axisBase(t), name: '$/kW-yr', nameTextStyle: { ...axisBase(t).nameTextStyle, align: 'left' }, min: 0 },
      series: [
        // The band: P90 as an invisible base, then the gap up to P10 filled.
        { name: 'base', type: 'line', data: lo, stack: 'band', symbol: 'none', lineStyle: { opacity: 0 }, silent: true, tooltip: { show: false }, z: 1 },
        { name: 'band', type: 'line', data: hi.map((v, i) => v - lo[i]), stack: 'band', symbol: 'none', lineStyle: { opacity: 0 }, silent: true, tooltip: { show: false }, z: 1, areaStyle: { color: t.blue, opacity: STYLE.bandOpacity } },
        line('P10 (upside)', hi, t.blue, STYLE.edgeWidth, { lineStyle: { color: t.blue, width: STYLE.edgeWidth, type: STYLE.dashed } }),
        line('P50', mid, t.blue, STYLE.p50Width),
        line('P90 (downside)', lo, t.blue, STYLE.edgeWidth, { lineStyle: { color: t.blue, width: STYLE.edgeWidth, type: STYLE.dashed } }),
        line('Toll', toll, t.orange, STYLE.tollWidth, { connectNulls: false, z: 4 }),
      ],
    };
  };
}

export interface DebtInput {
  debt: Record<DebtKey, number>;
  binding: DebtKey;
  /** Debt as a share of that cost, for the bar labels. */
  share: Record<DebtKey, number>;
}

/** Three bars of debt capacity in $/kW, with the merchant test that sets the merchant loan picked out and each bar's share of the cost after the tax credit. */
export function debtOption({ debt, binding, share }: DebtInput) {
  return (t: ChartTheme) => {
    const order = [...DEBT_ORDER].reverse(); // a category axis draws bottom-up
    const pctOf = (k: DebtKey) => `${Math.round(share[k] * 100)}%`;
    return {
      grid: { left: 8, right: 56, top: 12, bottom: 30, containLabel: true },
      tooltip: {
        ...tooltipBase(t), trigger: 'item',
        formatter: (p: { dataIndex: number }) => {
          const k = order[p.dataIndex];
          return `<b>${DEBT_SHORT[k]}</b><br/>Debt ${usd(debt[k], 0)}/kW · ${pctOf(k)} of cost after the tax credit${k === binding ? '<br/>Sets the merchant loan' : ''}`;
        },
      },
      xAxis: { type: 'value', ...axisBase(t), name: 'Debt capacity, $/kW', nameLocation: 'middle', nameGap: 24, min: 0, max: Math.max(...order.map((k) => debt[k]), 1) * 1.3 },
      yAxis: { type: 'category', data: order.map((k) => DEBT_SHORT[k]), ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, color: t.text, margin: 8 } },
      series: [{
        type: 'bar', barMaxWidth: 30,
        data: order.map((k) => ({ value: debt[k], itemStyle: { color: k === binding ? t.orange : t.blue } })),
        label: { show: true, position: 'right', color: t.text, fontSize: 11, formatter: (p: { dataIndex: number }) => `${usd(debt[order[p.dataIndex]], 0)} · ${pctOf(order[p.dataIndex])}` },
      }],
    };
  };
}
