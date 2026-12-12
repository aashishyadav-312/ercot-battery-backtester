// Markets > Prices (#/market): the prices themselves, for the scenario's location, year and battery length.
// Statistics are pure functions in stats.ts; this file lays them out.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Anchor, Button, Group, SegmentedControl, SimpleGrid, Skeleton, Stack, Text } from '@mantine/core';
import { CardHeadingLevel } from '../../components/Card';
import { Kpi } from '../../components/Kpi';
import { PageHeader } from '../../pages/RunHeader';
import { num, pct, usd } from '../../data/format';
import { loadNodeIndex } from '../../v4/geo/load';
import { ScenarioBar } from '../scenario/ScenarioBar';
import { LocationPicker } from '../scenario/LocationPicker';
import { useCatalog } from '../scenario/catalog';
import { ScenarioLink } from '../scenario/ScenarioLink';
import { scenarioHash } from '../scenario/scenario';
import { useScenario } from '../scenario/useScenario';
import { ChartCard } from '../ui/ChartCard';
import { defaultBasisHub, readBasis, writeParam } from './basisParam';
import { HEAT_WORDS, curveCsv, curveOption, heatmapCsv, heatmapOption, monthBarsOption, monthCsv, spreadCsv, spreadHistogramOption, spreadLineOption } from './charts';
import { SPREAD_BINS } from './config';
import {
  basis, dailySpreads, durationCurve, heatmap, histogram, kpis, negativeHoursByMonth, type Grid, type HeatMode,
} from './stats';
import { useGrids, type GridState, type PriceGrids } from './usePrices';

const HEAT_MODES: HeatMode[] = ['rt', 'da', 'diff'];

/** The node's trading hub from node_index.json, or null while it loads or when the file has no entry. */
function useNodeHub(code: string): string | null {
  const [hub, setHub] = useState<{ code: string; hub: string | null } | null>(null);
  useEffect(() => {
    let live = true;
    loadNodeIndex().then((i) => live && setHub({ code, hub: i[code]?.hub ?? null })).catch(() => live && setHub({ code, hub: null }));
    return () => { live = false; };
  }, [code]);
  return hub?.code === code ? hub.hub : null;
}

const waiting = (h: number) => <Skeleton h={h} radius="lg" aria-busy="true" />;

function Failed({ title, error }: { title: string; error: string }) {
  return <Alert color="yellow" title={title} role="status">{error}</Alert>;
}

export default function PricesPage() {
  const { form, query } = useScenario();
  const catalog = useCatalog();
  const geoHub = useNodeHub(form.location);
  const year = Number(form.startDate.slice(0, 4));
  const b = readBasis(query, form.location, defaultBasisHub(form.location, catalog, geoHub));
  const first = useGrids(form.location, year, form.startDate, form.endDate);
  const second = useGrids(b, year, form.startDate, form.endDate);
  return (
    <CardHeadingLevel.Provider value={2}>
      <PricesView form={form} query={query} first={first} second={b ? second : null} b={b} />
    </CardHeadingLevel.Provider>
  );
}

interface ViewProps {
  form: ReturnType<typeof useScenario>['form'];
  query: string;
  first: GridState;
  /** Prices of the second location; null when none is set. */
  second: GridState | null;
  b: string | null;
}

export function PricesView({ form, query, first, second, b }: ViewProps) {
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
      <SecondLocation location={form.location} b={b} />
      {first.status === 'error' && <Failed title={`No prices for ${form.location} in ${year}`} error={first.error} />}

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

      {b && <BasisSection a={form.location} b={b} first={first} second={second} />}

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

function SecondLocation({ location, b }: { location: string; b: string | null }) {
  return (
    <Group gap="sm" align="flex-end" wrap="wrap" data-testid="second-location">
      <LocationPicker label="Compare with" placeholder="Search a hub, zone or node" value={b ?? ''} onChange={(code) => writeParam('b', code)} w={280} />
      {b && <Button variant="default" size="sm" onClick={() => writeParam('b', '')} style={{ minHeight: 'var(--tap)' }}>Clear comparison</Button>}
      {!b && <Text size="sm" c="dimmed" maw={420}>Pick a second location to see how far {location} sits above or below it.</Text>}
    </Group>
  );
}

function BasisSection({ a, b, first, second }: { a: string; b: string; first: GridState; second: GridState | null }) {
  const result = useMemo(
    () => (first.status === 'ready' && second?.status === 'ready' ? basis(first.grids.rt, second.grids.rt as Grid) : null),
    [first, second],
  );
  const head = `Basis: ${a} minus ${b}`;
  let body: ReactNode;
  if (second?.status === 'error') body = <Failed title={`No prices for ${b} this year`} error={second.error} />;
  else if (!result) body = waiting(420);
  else {
    body = (
      <Stack gap="lg">
        <Text size="sm" data-testid="basis-correlation">
          {result.correlation == null
            ? 'The two price series have too little in common to correlate.'
            : `Correlation of the two real-time price series: ${num(result.correlation, 2)}, over ${num(result.pairs)} matching intervals.`}
        </Text>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
          <ChartCard
            title="Basis by hour and month" subtitle={`Average ${a} price minus ${b}, by hour of day and month. Orange: ${a} was higher.`}
            option={(t) => heatmapOption(t, result.matrix, true)} csv={() => heatmapCsv(result.matrix, 'basis_usd_per_mwh')} height={420}
          />
          <ChartCard
            title="Basis by month" subtitle={`Average ${a} price minus ${b} in each month, $/MWh.`}
            note="A location that is persistently above its hub is paid for congestion; one below it is held back by it."
            option={(t) => monthBarsOption(t, result.monthly, { unit: '$/MWh', format: (v) => `${usd(v, 2)} per MWh`, signed: true })}
            csv={() => monthCsv(result.monthly, 'mean_basis_usd_per_mwh')} height={420}
          />
        </SimpleGrid>
      </Stack>
    );
  }
  return (
    <section aria-labelledby="basis-head" data-testid="basis-section">
      <Text component="h2" id="basis-head" fw={620} size="md" c="bright" m={0} mb="sm">{head}</Text>
      {body}
    </section>
  );
}
