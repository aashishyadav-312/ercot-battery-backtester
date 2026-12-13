// Markets > Prices (#/market): the prices themselves, for the scenario's location, year and battery length.
// Statistics are pure functions in stats.ts; this file lays them out.
import { useMemo, useState } from 'react';
import { Alert, Anchor, Group, SegmentedControl, SimpleGrid, Skeleton, Stack, Text } from '@mantine/core';
import { CardHeadingLevel } from '../../components/Card';
import { Kpi } from '../../components/Kpi';
import { PageHeader } from '../../pages/RunHeader';
import { num, pct, usd } from '../../data/format';
import { ScenarioBar } from '../scenario/ScenarioBar';
import { ScenarioLink } from '../scenario/ScenarioLink';
import { scenarioHash } from '../scenario/scenario';
import { useScenario } from '../scenario/useScenario';
import { ChartCard } from '../ui/ChartCard';
import { HEAT_WORDS, curveCsv, curveOption, heatmapCsv, heatmapOption, monthBarsOption, monthCsv, spreadCsv, spreadHistogramOption, spreadLineOption } from './charts';
import { SPREAD_BINS } from './config';
import { dailySpreads, durationCurve, heatmap, histogram, kpis, negativeHoursByMonth, type HeatMode } from './stats';
import { type GridState, type PriceGrids, useGrids } from './usePrices';

const HEAT_MODES: HeatMode[] = ['rt', 'da', 'diff'];

const waiting = (h: number) => <Skeleton h={h} radius="lg" aria-busy="true" />;

export default function PricesPage() {
  const { form, query } = useScenario();
  const year = Number(form.startDate.slice(0, 4));
  const first = useGrids(form.location, year, form.startDate, form.endDate);
  return (
    <CardHeadingLevel.Provider value={2}>
      <PricesView form={form} query={query} first={first} />
    </CardHeadingLevel.Provider>
  );
}

interface ViewProps {
  form: ReturnType<typeof useScenario>['form'];
  query: string;
  first: GridState;
}

export function PricesView({ form, query, first }: ViewProps) {
  const [mode, setMode] = useState<HeatMode>('rt');
  const [clipped, setClipped] = useState(false);
  const grids = first.status === 'ready' ? first.grids : null;
  const stats = useMemo(() => (grids ? computeStats(grids, form.durationH) : null), [grids, form.durationH]);
  const heat = useMemo(() => (grids ? heatmap(grids.rt, grids.da, mode) : null), [grids, mode]);
  const year = Number(form.startDate.slice(0, 4));
  const where = `${form.location}, ${year}`;
  const nHours = `${form.durationH}-hour`;
  const bestDay = stats?.spreads.reduce<{ date: string; spread: number } | null>((m, d) => (!m || d.spread > m.spread ? d : m), null);

  return (
    <Stack gap="lg">
      <PageHeader title="Prices">
        <Text c="dimmed" maw={760} lh={1.55}>
          What the prices at this location looked like, and how much room they left for a {nHours} battery. Past prices from ERCOT, not a forecast.
        </Text>
      </PageHeader>
      <ScenarioBar />
      {first.status === 'error' && <Alert color="yellow" title={`No prices for ${form.location} in ${year}`} role="status">{first.error}</Alert>}

      <SimpleGrid cols={{ base: 2, md: 3 }} spacing={{ base: 'sm', sm: 'lg' }} data-testid="price-kpis">
        <Kpi label="Mean price" unit="$/MWh" value={stats ? usd(stats.k.mean, 2) : undefined} hint={stats && `Average of ${num(stats.k.intervals)} real-time intervals, ${where}.`} />
        <Kpi label="Median price" unit="$/MWh" value={stats ? usd(stats.k.median, 2) : undefined} hint="Half the intervals priced below this." />
        <Kpi label="5th percentile" unit="$/MWh" value={stats ? usd(stats.k.p5, 2) : undefined} hint="One interval in twenty priced below this." />
        <Kpi label="95th percentile" unit="$/MWh" value={stats ? usd(stats.k.p95, 2) : undefined} hint="One interval in twenty priced above this." />
        <Kpi label="Below $0" value={stats ? pct(stats.k.negShare, 1) : undefined} hint="Share of real-time intervals with a negative price." />
        <Kpi label="Daily spread" unit="$/MWh" value={stats ? usd(stats.k.meanSpread, 0) : undefined} hint={stats && `Mean over ${num(stats.k.days)} days, for a ${nHours} battery.`} />
      </SimpleGrid>

      {heat && grids ? (
        <ChartCard
          title="Price by hour and month"
          subtitle={HEAT_WORDS[mode].lede}
          note="Local time (US Central). Averages smooth out the spikes, which decide a battery's best days."
          option={(t) => heatmapOption(t, heat, mode === 'diff')}
          csv={() => heatmapCsv(heat, mode === 'diff' ? 'real_time_minus_day_ahead_usd_per_mwh' : `${mode === 'rt' ? 'real_time' : 'day_ahead'}_usd_per_mwh`)}
          height={420}
          controls={<SegmentedControl aria-label="Heatmap series" size="sm" value={mode} onChange={(v) => setMode(v as HeatMode)} data={HEAT_MODES.map((m) => ({ value: m, label: HEAT_WORDS[m].title }))} />}
        />
      ) : first.status === 'loading' ? waiting(420) : null}

      {stats && grids ? (
        <ChartCard
          title="Price duration curve"
          subtitle="Every 15-minute price this year, sorted from highest to lowest."
          note={
            <>
              {stats.curve.above.map((a) => `${pct(a.share, 2)} of intervals were above ${usd(a.level, 0)}`).join(', ')}.
              {clipped ? ' The axis stops at the 99th percentile; the highest prices are cut off.' : ' The full range shows the spikes.'}
            </>
          }
          option={(t) => curveOption(t, stats.curve, clipped)}
          csv={() => curveCsv(stats.curve)}
          controls={<SegmentedControl aria-label="Duration curve range" size="sm" value={clipped ? 'clip' : 'full'} onChange={(v) => setClipped(v === 'clip')} data={[{ value: 'full', label: 'Full range' }, { value: 'clip', label: 'Clipped at 99th percentile' }]} />}
        />
      ) : first.status === 'loading' ? waiting(360) : null}

      {stats ? (
        <section aria-labelledby="spread-head">
          <Text component="h2" id="spread-head" fw={620} size="md" c="bright" m={0}>Daily spread for a {nHours} battery</Text>
          <Text size="sm" c="dimmed" mt={2} mb="sm" maw={760} lh={1.5} data-testid="spread-explainer">
            Each day, the mean of the {nHours === '1-hour' ? 'highest hour' : `highest ${form.durationH} hours`} of prices minus the mean of the lowest. This is the most a {nHours} battery could capture that day before losses.
          </Text>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
            <ChartCard title="Daily spread through the year" subtitle="One point a day, $/MWh." option={(t) => spreadLineOption(t, stats.spreads)} csv={() => spreadCsv(stats.spreads)} height={300} />
            <ChartCard title="How often each spread happened" subtitle="Number of days in each spread range." option={(t) => spreadHistogramOption(t, stats.hist)} csv={() => spreadCsv(stats.spreads)} height={300} />
          </SimpleGrid>
        </section>
      ) : first.status === 'loading' ? waiting(300) : null}

      {grids ? (
        <ChartCard
          title="Hours below $0"
          subtitle="Hours with a negative real-time price, by month."
          note="Negative prices pay a battery to charge. They are common where wind and solar are strong and demand is low."
          option={(t) => monthBarsOption(t, stats!.negative, { unit: 'hours', format: (v) => `${num(v, 1)} hours` })}
          csv={() => monthCsv(stats!.negative, 'hours_below_zero')}
          height={260}
        />
      ) : first.status === 'loading' ? waiting(260) : null}

      <Group gap="md" wrap="wrap" aria-label="Basis">
        <Anchor href={scenarioHash('constraints', query)} data-testid="basis-link">Compare {form.location} with another location (basis)</Anchor>
      </Group>

      <Group gap="md" wrap="wrap" aria-label="Related pages">
        <Anchor component={ScenarioLink} page="studio">Open the year in Battery</Anchor>
        {bestDay && <Anchor href={`${scenarioHash('day', query)}&date=${bestDay.date}`} data-testid="best-day-link">Replay the widest-spread day ({bestDay.date})</Anchor>}
      </Group>
    </Stack>
  );
}

/** The numbers each section needs, worked out once for a price file. */
function computeStats(g: PriceGrids, durationH: number) {
  const spreads = dailySpreads(g.rt, durationH);
  return {
    k: kpis(g.rt, durationH),
    curve: durationCurve(g.rt),
    spreads,
    hist: histogram(spreads.map((d) => d.spread), SPREAD_BINS),
    negative: negativeHoursByMonth(g.rt),
  };
}
