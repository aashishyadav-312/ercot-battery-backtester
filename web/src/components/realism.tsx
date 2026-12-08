import { useMemo } from 'react';
import { SimpleGrid, Text } from '@mantine/core';
import { Card, type CsvData } from './Card';
import { Chart, axisBase, legendBase, tooltipBase, type ChartTheme } from './Chart';
import { ChartSkeleton } from './Skeletons';
import { Kpi } from './Kpi';
import type { Run } from '../data/types';
import { MONTHS, pct, usd, yearLabel } from '../data/format';
import { annualizedBadge, kw } from '../data/analytics';
import { locFull } from '../data/site';
import { TERMS } from '../copy/terms';

// ---------------------------------------------------------------- KPI row
export function RealismKpis({ run }: { run?: Run }) {
  const m = run?.metrics;
  // A run without DA fields (an older results file) shows dashes, not "undefined".
  const has = m?.da_rt_revenue_per_kw_year != null;
  const missing = 'No day-ahead result for this run.';
  const badge = has ? annualizedBadge(run) : undefined;
  const v = (x: string) => (m ? (has ? x : '–') : undefined);
  return (
    <SimpleGrid cols={{ base: 2, lg: 4 }} spacing={{ base: 'sm', sm: 'lg' }}>
      <Kpi
        label={TERMS.dayAheadPlan.label} term={['da', 'rt', 'usd_per_kw_yr']} unit="$/kW-yr" badge={badge} value={v(usd(m?.da_rt_revenue_per_kw_year, 1))}
        hint={m && (has ? `Scheduled on day-ahead prices, paid real-time prices. Lost money on ${m.da_losing_days} of ${m.da_days_matched} days.` : missing)}
      />
      <Kpi
        label={TERMS.perfectForesight.label} term={['perfect_foresight', 'usd_per_kw_yr']} unit="$/kW-yr" badge={badge} value={v(usd(m?.pf_revenue_per_kw_year_matched, 1))}
        hint="Same battery and days, scheduled with real-time prices known in advance."
      />
      <Kpi
        label="Value of foresight" term="perfect_foresight" unit="$/kW-yr" badge={badge} value={v(usd(m?.value_of_perfect_foresight_per_kw_year, 1))}
        hint="Perfect foresight minus Day-ahead plan: what knowing real-time prices in advance is worth."
      />
      <Kpi
        label="Capture rate" term="capture_rate" value={v(pct(m?.capture_rate, 0))}
        hint={m && (has ? `Day-ahead plan ÷ perfect foresight. Selling the same schedule day-ahead would have earned ${usd(m.da_da_revenue_per_kw_year, 1)}/kW-yr.` : 'Day-ahead plan ÷ perfect foresight.')}
      />
    </SimpleGrid>
  );
}

// ---------------------------------------------------------------- monthly PF vs Day-ahead plan
export function MonthlyRealismCard({ run }: { run?: Run }) {
  const data = useMemo(() => {
    if (!run?.daily.da_rt_revenue) return undefined;
    const pf = new Map<number, number>();
    const da = new Map<number, number>();
    const k = kw(run);
    run.daily.date.forEach((d, i) => {
      const v = run.daily.da_rt_revenue![i];
      if (v == null) return; // compare on matched days only
      const m = Number(d.slice(5, 7));
      pf.set(m, (pf.get(m) ?? 0) + run.daily.revenue[i] / k);
      da.set(m, (da.get(m) ?? 0) + v / k);
    });
    const months = [...pf.keys()].sort((a, b) => a - b);
    return { months, pf: months.map((m) => pf.get(m)!), da: months.map((m) => da.get(m)!) };
  }, [run]);
  const build = useMemo(() => {
    if (!data) return undefined;
    return (t: ChartTheme) => ({
      grid: { left: 48, right: 12, top: 36, bottom: 28 },
      legend: { ...legendBase(t), data: [TERMS.perfectForesight.label, TERMS.dayAheadPlan.label] },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0].dataIndex;
          const cap = data.pf[i] > 0 ? ` · capture ${pct(data.da[i] / data.pf[i], 0)}` : '';
          return `<b>${MONTHS[data.months[i] - 1]}</b><br/>Perfect foresight ${usd(data.pf[i], 2)}/kW<br/>Day-ahead plan ${usd(data.da[i], 2)}/kW${cap}`;
        },
      },
      xAxis: { type: 'category', data: data.months.map((m) => MONTHS[m - 1]), ...axisBase(t) },
      yAxis: { type: 'value', ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' }, name: '$/kW', nameGap: 8 },
      series: [
        { name: TERMS.perfectForesight.label, type: 'bar', barMaxWidth: 16, barGap: '15%', data: data.pf, itemStyle: { color: t.foresight, borderRadius: [3, 3, 0, 0] } },
        { name: TERMS.dayAheadPlan.label, type: 'bar', barMaxWidth: 16, data: data.da, itemStyle: { color: t.plan, borderRadius: [3, 3, 0, 0] } },
      ],
    });
  }, [data]);
  const csv = (): CsvData | undefined =>
    data && run && {
      filename: `monthly_pf_vs_da_${run.meta.location}_${run.meta.year}_${run.meta.duration_h}h_deg${run.meta.deg_cost_per_mwh}.csv`,
      headers: ['month', 'perfect_foresight_usd_per_kw', 'da_scheduled_usd_per_kw'],
      rows: data.months.map((m, i) => [MONTHS[m - 1], +data.pf[i].toFixed(3), +data.da[i].toFixed(3)]),
    };
  return (
    <Card
      title="Month by month: perfect foresight vs Day-ahead plan" terms={['perfect_foresight', 'da', 'capture_rate']}
      subtitle={run ? `$ per kW, net of degradation · ${locFull(run.meta.location)} · ${run.meta.duration_h}h · ${yearLabel(run.meta.year)}` : undefined}
      look="Blue is the day-ahead plan, green is perfect foresight. The gap is the price of not knowing."
      csv={csv}
    >
      {(ex) =>
        build ? <Chart build={build} height={ex ? '62vh' : 300} label="Monthly revenue, perfect foresight versus day-ahead plan" />
          : run ? <Text size="sm" c="dimmed" py="md">No day-ahead result for this run. Try reloading the page.</Text>
            : <ChartSkeleton h={300} />}
    </Card>
  );
}
