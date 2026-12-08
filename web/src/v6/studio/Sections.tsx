// The results of a Studio run as six sections (v6 Step 4): Summary, Months, Days, Operation, Plan vs perfect, Stack. The cards that
// existed before are reused as they are; the monthly bars, the ten-best-days table and the calendar are new.
import { Fragment, useMemo } from 'react';
import { SimpleGrid } from '@mantine/core';
import { Card, type CsvData } from '../../components/Card';
import { axisBase, tooltipBase, type ChartTheme } from '../../components/Chart';
import { CapturePricesCard, CumulativeCard, HeatmapCard, TypicalDayCard } from '../../components/cards';
import { MonthlyRealismCard, RealismKpis } from '../../components/realism';
import { DataQuality } from '../../components/DataQuality';
import { ScrollBox } from '../../components/ScrollBox';
import { MONTHS, fmtDate, pct, usd } from '../../data/format';
import { kw } from '../../data/analytics';
import { monthlyBars } from '../../data/studio';
import type { IndexRun, Run } from '../../data/types';
import { type CustomForm } from '../../custom/params';
import { StackNote, formYear, stackModeOf } from '../../v4/StackNote';
import { useStackSet } from '../../v4/useStack';
import { V4 } from '../../v4/flag';
import { TERMS } from '../../copy/terms';
import { ChartCard } from '../ui/ChartCard';
import { kpiChips } from '../whatif/delta';
import { CumulativeBoth } from '../whatif/CumulativeBoth';
import { DurationCard, OperatedCard, TotalsCard, Choice } from './parts';
import { calendarCells, dayHref, headline, type SectionId } from './model';
import classes from '../../pages/Studio.module.css';

function Section({ id, title, sub, children }: { id: SectionId; title: string; sub: string; children: React.ReactNode }) {
  return (
    <section id={`studio-${id}`} className={classes.resultSection} aria-labelledby={`studio-${id}-title`} data-testid={`section-${id}`}>
      <h2 id={`studio-${id}-title`} className={classes.h2}>{title}</h2>
      <p className={classes.sub}>{sub}</p>
      <div className={classes.sectionBody}>{children}</div>
    </section>
  );
}

/** The sentence at the top of the page, with its one figure in the accent colour. Under a what-if it says so first. */
function Headline({ run, form, whatIf }: { run: Run; form: CustomForm; whatIf: boolean }) {
  const h = headline(run, form);
  if (!h) return null;
  return (
    <p className={classes.headline} data-testid="headline">
      {whatIf && 'What-if: '}
      {h.parts.map((p, i) => (typeof p === 'string' ? <Fragment key={i}>{p}</Fragment> : <span key={i} className={classes.headlineEm}>{p.em}</span>))}
    </p>
  );
}

/* ------------------------------------------------------------------ months */

function MonthsCard({ run, base }: { run: Run; base?: Run }) {
  const pf = useMemo(() => monthlyBars(run, 'pf'), [run]);
  const da = useMemo(() => monthlyBars(run, 'da'), [run]);
  const bpf = useMemo(() => (base ? monthlyBars(base, 'pf') : null), [base]);
  const bda = useMemo(() => (base ? monthlyBars(base, 'da') : null), [base]);
  const tag = base ? 'What-if, ' : '';
  const months = pf.map((b) => b.month);
  const option = (t: ChartTheme) => ({
    grid: { left: 48, right: 12, top: 40, bottom: 28 },
    legend: { top: 0, left: 0, icon: 'circle', itemWidth: 8, itemHeight: 8, itemGap: 16, textStyle: { color: t.muted, fontSize: 11 } },
    tooltip: {
      ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (ps: { seriesName: string; value: number | null; dataIndex: number }[]) =>
        `<b>${MONTHS[months[ps[0].dataIndex] - 1]}</b>` + ps.map((p) => `<br/>${p.seriesName}: ${p.value == null ? 'no days' : `${usd(p.value, 2)} per kW`}`).join(''),
    },
    xAxis: { type: 'category', data: months.map((m) => MONTHS[m - 1].slice(0, 3)), ...axisBase(t) },
    yAxis: { type: 'value', ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' }, name: '$/kW', nameGap: 14 },
    series: [
      { name: tag + TERMS.perfectForesight.label, type: 'bar', barMaxWidth: 22, itemStyle: { color: t.foresight, borderRadius: [4, 4, 0, 0] }, data: pf.map((b) => b.value) },
      { name: tag + TERMS.dayAheadPlan.label, type: 'bar', barMaxWidth: 22, itemStyle: { color: t.plan, borderRadius: [4, 4, 0, 0] }, data: da.map((b) => b.value) },
      // The base run, as dashed lines over the what-if bars.
      ...(bpf && bda ? [
        { name: `Base, ${TERMS.perfectForesight.label}`, type: 'line', symbol: 'circle', symbolSize: 7, lineStyle: { type: 'dashed', width: 2, color: t.text }, itemStyle: { color: t.text }, data: bpf.map((b) => b.value), z: 5 },
        { name: `Base, ${TERMS.dayAheadPlan.label}`, type: 'line', symbol: 'diamond', symbolSize: 7, lineStyle: { type: 'dashed', width: 2, color: t.muted }, itemStyle: { color: t.muted }, data: bda.map((b) => b.value), z: 5 },
      ] : []),
    ],
  });
  return (
    <ChartCard
      title="Revenue by month" subtitle="$ per kW of power capacity in each month, net of degradation cost. Perfect foresight next to the day-ahead plan."
      note="Months the day-ahead plan skipped count as zero." option={option} height={300}
      csv={() => pf.map((b, i) => ({
        month: MONTHS[b.month - 1], perfect_foresight_usd_per_kw: b.value, day_ahead_plan_usd_per_kw: da[i]?.value ?? null,
        ...(bpf && bda ? { base_perfect_foresight_usd_per_kw: bpf[i]?.value ?? null, base_day_ahead_plan_usd_per_kw: bda[i]?.value ?? null } : {}),
      }))}
    />
  );
}

/* ------------------------------------------------------------------ days */

function TopDaysTable({ run, form, query }: { run: Run; form: CustomForm; query: string }) {
  const rows = useMemo(() => {
    const idx = new Map(run.daily.date.map((d, i) => [d, i]));
    const total = run.daily.revenue.reduce((a, b) => a + b, 0);
    return run.metrics.top10_days.map((date, n) => {
      const r = run.daily.revenue[idx.get(date)!];
      return { n: n + 1, date, perKw: r / kw(run), share: r / total, cycles: run.daily.cycles[idx.get(date)!] };
    });
  }, [run]);
  const csv = (): CsvData => ({
    filename: 'ten-best-days.csv', headers: ['rank', 'date', 'usd_per_kw', 'share_of_total', 'cycles'],
    rows: rows.map((r) => [r.n, r.date, +r.perKw.toFixed(3), +r.share.toFixed(4), r.cycles]),
  });
  return (
    <Card title="Ten best days" terms="top10_day_share" subtitle="Share is of the total for the period covered. Open a day to see the battery work through it." csv={csv}>
      {() => (
        <ScrollBox label="Best days table, scrolls sideways when it does not fit">
          <table className={classes.table} data-testid="top-days">
            <thead>
              <tr><th scope="col">#</th><th scope="col">Date</th><th scope="col" className={classes.num}>$/kW</th><th scope="col" className={classes.num}>Share</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.date}>
                  <td className={classes.num}>{r.n}</td>
                  <th scope="row"><a href={dayHref(form, query, r.date)} data-testid={`top-day-${r.date}`}>{fmtDate(r.date)}</a></th>
                  <td className={classes.num}>{usd(r.perKw, 2)}</td>
                  <td className={classes.num}>{pct(r.share, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>
      )}
    </Card>
  );
}

function CalendarCard({ run, form, query }: { run: Run; form: CustomForm; query: string }) {
  const cells = useMemo(() => calendarCells(run), [run]);
  const weeks = cells.length ? Math.max(...cells.map((c) => c.week)) + 1 : 0;
  const peak = Math.max(0, ...cells.map((c) => c.value));
  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const option = (t: ChartTheme) => ({
    grid: { left: 40, right: 12, top: 8, bottom: 56 },
    tooltip: {
      ...tooltipBase(t),
      formatter: (p: { data: { date: string; value: [number, number, number] } }) => `<b>${fmtDate(p.data.date)}</b><br/>${usd(p.data.value[2], 2)} per kW<br/><span style="opacity:.7">Click to open the day</span>`,
    },
    xAxis: { type: 'category', data: Array.from({ length: weeks }, (_, i) => String(i + 1)), ...axisBase(t), splitLine: { show: false }, axisLabel: { show: false }, name: 'Weeks, left to right', nameLocation: 'middle', nameGap: 12 },
    yAxis: { type: 'category', data: weekdays, inverse: true, ...axisBase(t), splitLine: { show: false } },
    visualMap: {
      min: 0, max: peak || 1, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 12, itemHeight: 160,
      text: [`${usd(peak, 2)}/kW`, '$0'], textStyle: { color: t.muted, fontSize: 11 }, inRange: { color: [t.grid, t.blue] },
    },
    series: [{
      type: 'heatmap', itemStyle: { borderColor: t.surface, borderWidth: 2, borderRadius: 2 },
      data: cells.map((c) => ({ date: c.date, value: [c.week, c.weekday, c.value] })),
      emphasis: { itemStyle: { borderColor: t.text } },
    }],
  });
  return (
    <ChartCard
      title="Revenue by day" subtitle="One square per day: weeks across, weekdays down, darker for a day that paid more. Click a day to open it."
      option={option} height={260}
      onClick={(p) => {
        const date = (p.data as { date?: string } | undefined)?.date;
        if (date) window.location.hash = dayHref(form, query, date);
      }}
      csv={() => cells.map((c) => ({ date: c.date, weekday: weekdays[c.weekday], usd_per_kw: +c.value.toFixed(4) }))}
    />
  );
}

/* ------------------------------------------------------------------ stack */

function StackSection({ form, whatIf, onStrategy }: { form: CustomForm; whatIf: boolean; onStrategy: (s: 'pf' | 'da') => void }) {
  const year = formYear(form);
  const mode = stackModeOf(form.strategy);
  const { set, loading } = useStackSet(form.durationH, year ? [year] : [], V4);
  const row = year && set ? set[mode].get(year)?.nodes[form.location] : undefined;
  return (
    <>
      <div className={classes.cardHead}>
        <Choice
          label="Strategy" name="strat" value={form.strategy} onPick={onStrategy}
          options={[{ value: 'pf', label: TERMS.perfectForesight.label }, { value: 'da', label: TERMS.dayAheadPlan.label }]}
        />
      </div>
      {whatIf && <p className={classes.small} data-testid="stack-whatif">The stack is precomputed on the real prices. The what-if does not change it.</p>}
      {loading ? <p className={classes.small}>Loading the revenue stack…</p>
        : row ? <StackNote form={form} />
        : <p className={classes.small} data-testid="stack-none">The revenue stack is precomputed for hubs and for all nodes in the years on file, not for this location and year.</p>}
    </>
  );
}

/* ------------------------------------------------------------------ all sections */

export function Results({ run, base, whatIf = false, form, index, query, onDuration, onStrategy }: {
  run: Run; /** The base run, while a what-if is on and both have finished. */ base?: Run;
  /** True while a what-if is on (the base run may still be on its way). */ whatIf?: boolean;
  form: CustomForm; index: IndexRun[]; query: string; onDuration: (h: number) => void; onStrategy: (s: 'pf' | 'da') => void;
}) {
  const chips = useMemo(() => kpiChips(run, base), [run, base]);
  return (
    <>
      <Section id="summary" title="Summary" sub="What this battery would have earned, and how it operated.">
        <Headline run={run} form={form} whatIf={whatIf} />
        <TotalsCard run={run} powerMw={form.powerMw} chips={chips} />
        <OperatedCard run={run} chips={chips} />
        <DurationCard index={index} form={form} onPick={onDuration} whatIf={whatIf} />
        <DataQuality run={run} />
        <p className={classes.small}>
          Price-taking battery, energy arbitrage only: no ancillary services, and forecast error only in the day-ahead strategy.
          Revenue is net of the degradation cost. A study of the past, not a forecast.
        </p>
      </Section>
      <Section id="months" title="Months" sub="Which months paid, and how much of it a day-ahead plan kept.">
        <MonthsCard run={run} base={base} />
      </Section>
      <Section id="days" title="Days" sub="The running total, the days that carried it, and every day of the period.">
        {base ? <CumulativeBoth run={run} base={base} /> : <CumulativeCard run={run} />}
        <TopDaysTable run={run} form={form} query={query} />
        <CalendarCard run={run} form={form} query={query} />
      </Section>
      <Section id="operation" title="Operation" sub="When the battery charges and discharges, and the prices it pays and receives.">
        <HeatmapCard run={run} />
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          <TypicalDayCard run={run} />
          <CapturePricesCard run={run} />
        </SimpleGrid>
      </Section>
      <Section id="plan" title="Plan vs perfect" sub="A plan made the day before on day-ahead prices, against knowing real-time prices in advance.">
        <RealismKpis run={run} />
        <MonthlyRealismCard run={run} />
      </Section>
      <Section id="stack" title="Stack" sub="Energy plus ancillary services, from the precomputed stack files.">
        <StackSection form={form} whatIf={whatIf} onStrategy={onStrategy} />
      </Section>
    </>
  );
}
