// Chart options for the report: premium over hub by month, and rank by year. Pure: data in, echarts option out.
import { axisBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { MONTHS } from '../../data/format';
import { allPctYears, monthLabel, signedUsd, yearTag, type ReportFile } from './model';
import { DURATIONS, RANK_GUIDES, RTCB, type Dur } from './config';

/** Empty slots drawn before a node's first month, standing for the years that have hub and zone prices only. */
export const PLACEHOLDER_SLOTS = 5;

export interface PremiumChartInput {
  rows: readonly [string, number | null][];
  hub: string | null;
  /** Show the hatched "hub and zone prices only" block before the first month. */
  earlier: boolean;
  earlierLabel: string;
}

/** Bars above zero in the highlight colour, bars below in grey; RTC+B marked with a vertical line when it falls inside the months on file. */
export function premiumOption({ rows, hub, earlier, earlierLabel }: PremiumChartInput) {
  return (t: ChartTheme) => {
    const above = t.highlight;
    const below = t.grey[1];
    const slots = earlier ? Array.from({ length: PLACEHOLDER_SLOTS }, (_, i) => `earlier-${i}`) : [];
    const cats = [...slots, ...rows.map((r) => r[0])];
    const inRange = rows.some((r) => r[0] === RTCB.month);
    return {
      grid: { left: 8, right: 16, top: 34, bottom: 8, containLabel: true },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: (ps: { name: string; value: number | null }[]) => {
          const p = ps.find((x) => !x.name.startsWith('earlier-'));
          if (!p || p.value === null || p.value === undefined) return '';
          return `<b>${monthLabel(p.name, MONTHS)}</b><br/>${signedUsd(p.value)}/kW ${p.value >= 0 ? 'above' : 'below'} ${hub ?? 'the hub'}`;
        },
      },
      xAxis: {
        type: 'category', data: cats, ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, interval: 0, formatter: (v: string) => (v.endsWith('-01') ? v.slice(0, 4) : '') },
        axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false },
      },
      yAxis: { type: 'value', ...axisBase(t), name: '$/kW', nameGap: 10, axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' } },
      series: [{
        id: 'premium', type: 'bar', barCategoryGap: '25%',
        data: [...slots.map(() => null), ...rows.map((r) => (r[1] === null ? null : { value: r[1], itemStyle: { color: r[1] >= 0 ? above : below, borderRadius: r[1] >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3] } }))],
        markArea: earlier ? {
          silent: true,
          itemStyle: { color: t.grid, opacity: 0.55, decal: { symbol: 'rect', dashArrayX: [1, 0], dashArrayY: [2, 5], rotation: Math.PI / 4, color: t.axis }, borderColor: t.axis, borderType: 'dashed', borderWidth: 1 },
          label: { show: true, position: 'inside', rotate: 90, color: t.muted, fontSize: 11, formatter: earlierLabel },
          data: [[{ xAxis: slots[0] }, { xAxis: slots[slots.length - 1] }]],
        } : undefined,
        markLine: inRange ? {
          silent: true, symbol: 'none', animation: false,
          lineStyle: { color: t.text, width: 2, type: 'solid' },
          label: { show: true, position: 'end', formatter: RTCB.label, color: t.text, fontSize: 11, padding: [0, 0, 4, 0] },
          data: [{ xAxis: RTCB.month }],
        } : undefined,
      }],
    };
  };
}

export interface RankChartInput { report: ReportFile; dur: Dur }

/** Percentile by year, one line per battery length; the chosen length is the strong line, with guide lines at the tier edges. */
export function rankOption({ report, dur }: RankChartInput) {
  const years = allPctYears(report);
  return (t: ChartTheme) => {
    const strong = t.highlight;
    const values = DURATIONS.flatMap((d) => years.map((y) => report.pct[String(d)]?.[String(y)])).filter((v): v is number => typeof v === 'number');
    const floor = Math.max(0, Math.floor((Math.min(...values) - 5) / 10) * 10);
    const guides = RANK_GUIDES.filter((g) => g.y > floor);
    return {
      grid: { left: 8, right: 48, top: 16, bottom: 8, containLabel: true },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis',
        formatter: (ps: { seriesName: string; value: number | null; color: string }[]) => {
          const rows = ps.filter((p) => p.value !== null && p.value !== undefined).map((p) => `<span style="color:${p.color}">●</span> ${p.seriesName}: ${p.value} percentile`);
          return rows.join('<br/>');
        },
      },
      xAxis: { type: 'category', data: years.map((y) => yearTag(y, report.through)), ...axisBase(t), boundaryGap: ['12%', '12%'] },
      yAxis: { type: 'value', min: floor, max: 100, ...axisBase(t), name: 'Percentile', nameGap: 10, axisLabel: { ...axisBase(t).axisLabel, formatter: '{value}' } },
      series: DURATIONS.map((d) => {
        const on = d === dur;
        const color = on ? strong : t.grey[on ? 0 : 1];
        return {
          id: `rank-${d}`, name: `${d} h`, type: 'line', smooth: false, symbolSize: on ? 9 : 5, z: on ? 3 : 2,
          lineStyle: { width: on ? 4 : 2, color }, itemStyle: { color },
          endLabel: { show: true, formatter: `${d} h`, color: on ? t.text : t.muted, fontSize: 12, fontWeight: on ? 600 : 400 },
          data: years.map((y) => report.pct[String(d)]?.[String(y)] ?? null),
          markLine: d === DURATIONS[0] ? {
            silent: true, symbol: 'none', animation: false, lineStyle: { color: t.axis, type: 'dashed', width: 1 },
            label: { show: true, position: 'insideStartTop', formatter: (p: { name: string }) => p.name, color: t.muted, fontSize: 11 },
            data: guides.map((g) => ({ yAxis: g.y, name: g.label })),
          } : undefined,
        };
      }),
    };
  };
}
