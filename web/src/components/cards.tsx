import { useMemo, useState } from 'react';
import { Switch } from '@mantine/core';
import { Card, type CsvData } from './Card';
import { Chart, axisBase, legendBase, tooltipBase, type ChartTheme } from './Chart';
import { fade } from '../theme/chartColors';
import { ChartSkeleton } from './Skeletons';
import type { Run } from '../data/types';
import { MONTHS, fmtDate, pct, usd, yearLabel } from '../data/format';
import { kw } from '../data/analytics';
import { useContextData, useWeather } from '../hooks';
import { avgShareByHour, type DayWeather } from '../data/context';
import { locFull } from '../data/site';

const H = 280;
const tall = (expanded: boolean, h = H) => (expanded ? '70vh' : h);
const tag = (r: Run) => `${r.meta.location}_${r.meta.year}_${r.meta.duration_h}h_deg${r.meta.deg_cost_per_mwh}`;
const scenario = (r: Run) =>
  `${locFull(r.meta.location)} · ${r.meta.duration_h}h · ${yearLabel(r.meta.year)} · $${r.meta.deg_cost_per_mwh}/MWh degradation`;

function Loading({ h = H, variant }: { h?: number | string; variant?: 'bars' | 'grid' | 'block' }) {
  return <ChartSkeleton h={h} variant={variant} />;
}

/** "High 98°F, low 77°F in Houston" for the tooltip of a top-10 day. */
const wxLine = (w?: DayWeather) => (w ? `<br/><span style="opacity:.75">Weather: high ${w.hi}°F, low ${w.lo}°F (${w.city})</span>` : '');

/** Months with data (a YTD run has no later months). */
function monthsCovered(run: Run) {
  const last = Number(run.meta.last_day.slice(5, 7));
  return Array.from({ length: last }, (_, i) => i + 1);
}

// ---------------------------------------------------------------- dispatch heatmap
export function HeatmapCard({ run }: { run?: Run }) {
  const ctx = useContextData().data;
  const [overlay, setOverlay] = useState(false);
  // Solar and wind share of ERCOT generation by hour, averaged over the months the run covers.
  const share = useMemo(() => {
    const y = run && ctx?.fuel.years[String(run.meta.year)];
    if (!run || !y) return undefined;
    const months = monthsCovered(run);
    return { solar: avgShareByHour(y.solar_pct, months), wind: avgShareByHour(y.wind_pct, months) };
  }, [run, ctx]);
  const build = useMemo(() => {
    if (!run) return undefined;
    const { values } = run.metrics.heatmap_net_mw;
    const months = monthsCovered(run);
    const pw = run.meta.power_mw;
    const cells: [number, number, number][] = [];
    months.forEach((m, yi) => values[m - 1].forEach((v, h) => cells.push([h, yi, Math.round((v / pw) * 1000) / 10])));
    const peak = Math.max(...cells.map((c) => Math.abs(c[2])));
    const cap = Math.max(20, Math.ceil(peak / 10) * 10); // symmetric so green and orange are comparable
    return (t: ChartTheme) => ({
      grid: { left: 40, right: overlay && share ? 44 : 14, top: 10, bottom: 84 },
      tooltip: {
        ...tooltipBase(t),
        formatter: (p: { seriesType?: string; seriesName?: string; dataIndex?: number; value: [number, number, number] | number | null }) => {
          if (p.seriesType === 'line') {
            const h = p.dataIndex ?? 0;
            return `<b>${p.seriesName}, ${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00</b><br/>${p.value == null ? '–' : `${p.value}%`} of ERCOT generation<br/><span style="opacity:.7">average over the months shown</span>`;
          }
          const [h, yi, v] = p.value as [number, number, number];
          const mode = v > 0.5 ? 'discharging' : v < -0.5 ? 'charging' : 'idle';
          return `<b>${MONTHS[months[yi] - 1]}, ${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00</b><br/>${mode}: ${Math.abs(v).toFixed(0)}% of rated power<br/><span style="opacity:.7">${((v / 100) * pw).toFixed(1)} MW avg net</span>`;
        },
      },
      xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')), splitArea: { show: false }, ...axisBase(t), splitLine: { show: false }, name: 'Hour of day (Central time)', nameLocation: 'middle', nameGap: 28 },
      yAxis: [
        { type: 'category', data: months.map((m) => MONTHS[m - 1]), inverse: true, ...axisBase(t), splitLine: { show: false } },
        // Second axis for the optional solar/wind lines: percent of generation, 0-100, on the right edge.
        { type: 'value', min: 0, max: 100, show: !!(overlay && share), position: 'right', ...axisBase(t), splitLine: { show: false }, axisLabel: { ...axisBase(t).axisLabel, formatter: '{value}%' } },
      ],
      visualMap: {
        min: -cap, max: cap, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 12, itemHeight: 160,
        text: ['Discharging', 'Charging'], textStyle: { color: t.muted, fontSize: 11 },
        inRange: { color: [t.charge, t.surface, t.discharge] },
        formatter: (v: number) => `${Math.round(v)}%`,
      },
      series: [{
        type: 'heatmap', data: cells, itemStyle: { borderColor: t.surface, borderWidth: 1.5, borderRadius: 2 },
        emphasis: { itemStyle: { borderColor: t.text, borderWidth: 1.5 } },
      },
      ...(overlay && share ? [
        { name: 'Solar share', data: share.solar, dash: 'solid' },
        { name: 'Wind share', data: share.wind, dash: 'dashed' },
      ].map((l) => ({
        name: l.name, type: 'line', yAxisIndex: 1, data: l.data, showSymbol: false, z: 6,
        lineStyle: { width: 3, type: l.dash, color: t.text, shadowColor: t.surface, shadowBlur: 4 }, itemStyle: { color: t.text },
      })) : []),
      ],
    });
  }, [run, overlay, share]);
  const csv = (): CsvData | undefined =>
    run && {
      filename: `dispatch_heatmap_${tag(run)}.csv`,
      headers: ['month', 'hour_central', 'avg_net_discharge_mw', 'pct_of_rated_power'],
      rows: monthsCovered(run).flatMap((m) =>
        run.metrics.heatmap_net_mw.values[m - 1].map((v, h) => [MONTHS[m - 1], h, v, Math.round((v / run.meta.power_mw) * 1000) / 10]),
      ),
    };
  return (
    <Card
      title="Charging pattern by hour and month"
      subtitle={run ? `Average net dispatch as % of rated power · ${scenario(run)}` : undefined}
      look="Green cells charge, orange cells discharge. Read across a row for one month's day."
      csv={csv}
    >
      {(ex) => (
        <>
          <Switch
            size="sm" mb="xs" checked={overlay} onChange={(e) => setOverlay(e.currentTarget.checked)} disabled={!share}
            label="Overlay solar and wind share of ERCOT generation"
            description={share ? `Solid line = solar, dashed line = wind, as % of generation by hour (right axis); ${run?.meta.year} fuel mix averaged over the months shown. Shown beside the dispatch pattern, not as its cause.` : ctx ? 'No fuel-mix data for this year.' : 'Loading fuel mix…'}
          />
          {build ? <Chart build={build} height={ex ? '72vh' : 360} label="Heatmap of average net battery dispatch by hour of day and month" /> : <Loading h={360} variant="grid" />}
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- typical day
export function TypicalDayCard({ run }: { run?: Run }) {
  const data = useMemo(() => {
    if (!run) return undefined;
    const months = monthsCovered(run);
    const v = run.metrics.heatmap_net_mw.values;
    return Array.from({ length: 24 }, (_, h) => months.reduce((s, m) => s + v[m - 1][h], 0) / months.length / run.meta.power_mw);
  }, [run]);
  const build = useMemo(() => {
    if (!data) return undefined;
    const lim = Math.max(0.2, Math.ceil(Math.max(...data.map(Math.abs)) * 5) / 5); // on the 20% tick grid, so end labels don't collide
    return (t: ChartTheme) => ({
      grid: { left: 48, right: 12, top: 16, bottom: 44 },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: (p: { dataIndex: number }[]) => {
          const v = data[p[0].dataIndex];
          return `<b>${String(p[0].dataIndex).padStart(2, '0')}:00</b><br/>${v >= 0 ? 'discharging' : 'charging'} ${Math.abs(v * 100).toFixed(0)}% of rated power`;
        },
      },
      xAxis: { type: 'category', data: data.map((_, h) => String(h).padStart(2, '0')), ...axisBase(t), name: 'Hour of day (Central time)', nameLocation: 'middle', nameGap: 28 },
      yAxis: { type: 'value', ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => `${Math.round(v * 100)}%` }, min: -lim, max: lim },
      series: [{
        type: 'bar', barMaxWidth: 14,
        data: data.map((v) => ({ value: v, itemStyle: { color: v >= 0 ? t.discharge : t.charge, borderRadius: v >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3] } })),
      }],
    });
  }, [data]);
  const csv = (): CsvData | undefined =>
    run && data && { filename: `typical_day_${tag(run)}.csv`, headers: ['hour_central', 'avg_net_pct_of_rated_power'], rows: data.map((v, h) => [h, Math.round(v * 1000) / 10]) };
  return (
    <Card
      title="Typical day" subtitle="Average net dispatch by hour across the months covered." csv={csv}
      look="Green bars below zero are charging hours. Orange bars above zero are discharging hours."
    >
      {(ex) => (build ? <Chart build={build} height={tall(ex)} label="Average hourly net dispatch profile" /> : <Loading />)}
    </Card>
  );
}

// ---------------------------------------------------------------- cumulative revenue
export function CumulativeCard({ run }: { run?: Run }) {
  const wx = useWeather(run?.meta.location);
  const calc = useMemo(() => {
    if (!run) return undefined;
    const k = kw(run);
    let c = 0;
    const cum = run.daily.revenue.map((r) => (c += r / k));
    const top = new Set(run.metrics.top10_days);
    const marks = run.daily.date.map((d, i) => (top.has(d) ? [d, cum[i], run.daily.revenue[i] / k] : null)).filter(Boolean) as [string, number, number][];
    return { cum, marks, k };
  }, [run]);
  const build = useMemo(() => {
    if (!run || !calc) return undefined;
    const { cum, marks } = calc;
    return (t: ChartTheme) => ({
      grid: { left: 48, right: 14, top: 56, bottom: 30 },
      legend: { ...legendBase(t), data: ['Cumulative revenue', '10 best days'] },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis',
        formatter: (ps: { seriesName: string; value: [string, number, number?]; dataIndex: number }[]) => {
          const base = ps.find((p) => p.seriesName === 'Cumulative revenue') ?? ps[0];
          const date = base.value[0];
          const i = run.daily.date.indexOf(date);
          const day = run.daily.revenue[i] / calc.k;
          const isTop = run.metrics.top10_days.includes(date);
          return `<b>${fmtDate(date)}</b>${isTop ? ' <span style="color:' + t.highlight + '">top-10 day</span>' : ''}<br/>Cumulative ${usd(base.value[1], 2)}/kW<br/>That day ${usd(day, 2)}/kW${isTop ? wxLine(wx?.on(date)) : ''}`;
        },
      },
      xAxis: { type: 'time', ...axisBase(t), splitLine: { show: false } },
      yAxis: { type: 'value', ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' }, name: '$/kW', nameGap: 8 },
      series: [
        { name: 'Cumulative revenue', type: 'line', showSymbol: false, symbol: 'none', lineStyle: { width: 2, color: t.blue }, itemStyle: { color: t.blue }, areaStyle: { color: fade(t.blue, t.mode === 'dark' ? 0.28 : 0.18) }, data: run.daily.date.map((d, i) => [d, cum[i]]) },
        { name: '10 best days', type: 'scatter', symbolSize: 10, itemStyle: { color: t.highlight, borderColor: t.surface, borderWidth: 2 }, data: marks, z: 5 },
      ],
    });
  }, [run, calc, wx]);
  const csv = (): CsvData | undefined =>
    run && calc && {
      filename: `cumulative_revenue_${tag(run)}.csv`,
      headers: ['date', 'daily_revenue_usd_per_kw', 'cumulative_usd_per_kw', 'is_top10_day'],
      rows: run.daily.date.map((d, i) => [d, Math.round((run.daily.revenue[i] / calc.k) * 1e4) / 1e4, Math.round(calc.cum[i] * 1e4) / 1e4, run.metrics.top10_days.includes(d) ? 1 : 0]),
    };
  const t10 = run?.metrics.top10_day_share;
  return (
    <Card
      title="Cumulative revenue" terms="top10_day_share"
      subtitle={run ? `Orange dots mark the 10 best days${t10 != null ? `, together ${pct(t10, 0)} of the total` : ''} · ${scenario(run)}` : undefined}
      look="Steep steps are the best days. Flat stretches earned little."
      csv={csv}
    >
      {(ex) => (build ? <Chart build={build} height={tall(ex)} label="Cumulative revenue line with top ten days marked" /> : <Loading />)}
    </Card>
  );
}

// ---------------------------------------------------------------- capture prices
export function CapturePricesCard({ run }: { run?: Run }) {
  const m = run?.metrics;
  const build = useMemo(() => {
    if (!m) return undefined;
    const vals = [m.avg_charge_price, m.avg_discharge_price];
    return (t: ChartTheme) => ({
      grid: { left: 52, right: 16, top: 24, bottom: 28 },
      tooltip: { ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (p: { dataIndex: number }[]) => `${['Average charge price', 'Average discharge price'][p[0].dataIndex]}: ${usd(vals[p[0].dataIndex], 2)}/MWh` },
      xAxis: { type: 'category', data: ['Buys at', 'Sells at'], ...axisBase(t) },
      yAxis: { type: 'value', ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' }, name: '$/MWh', nameGap: 8 },
      series: [{
        type: 'bar', barMaxWidth: 56,
        label: { show: true, position: 'top', color: t.text, fontSize: 12, formatter: (p: { value: number }) => usd(p.value, 0) },
        data: [{ value: vals[0], itemStyle: { color: t.charge, borderRadius: [4, 4, 0, 0] } }, { value: vals[1], itemStyle: { color: t.discharge, borderRadius: [4, 4, 0, 0] } }],
      }],
    });
  }, [m]);
  const csv = (): CsvData | undefined =>
    run && m && { filename: `capture_prices_${tag(run)}.csv`, headers: ['metric', 'usd_per_mwh'], rows: [['avg_charge_price', m.avg_charge_price], ['avg_discharge_price', m.avg_discharge_price], ['avg_spread_captured', m.avg_spread_captured]] };
  return (
    <Card
      title="Prices paid and received" terms="spread_captured"
      subtitle={m ? `Energy-weighted. Spread captured ${usd(m.avg_spread_captured, 0)}/MWh (sell price minus buy price).` : undefined}
      look="Green is the average price paid to charge, orange the price received. The gap is the spread."
      csv={csv}
    >
      {(ex) => (build ? <Chart build={build} height={tall(ex)} label="Average charge versus discharge price" /> : <Loading />)}
    </Card>
  );
}

