// Basis: how far one location's real-time price sat above or below another's (`b` in the address). It lived at the bottom of
// Markets > Prices until v12; Market > Constraints now holds it, beside the constraints that explain it.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Button, Group, SimpleGrid, Skeleton, Stack, Text } from '@mantine/core';
import { num, usd } from '../../data/format';
import { loadNodeIndex } from '../../v4/geo/load';
import { LocationPicker } from '../scenario/LocationPicker';
import { useCatalog } from '../scenario/catalog';
import { useScenario } from '../scenario/useScenario';
import { ChartCard } from '../ui/ChartCard';
import { defaultBasisHub, readBasis, writeParam } from './basisParam';
import { heatmapCsv, heatmapOption, monthBarsOption, monthCsv } from './charts';
import { basis, type Grid } from './stats';
import { useGrids, type GridState } from './usePrices';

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

/** The second-location picker and, once one is set, the basis charts. Reads the scenario (location, year) and `b` from the address. */
export function BasisPanel() {
  const { form, query } = useScenario();
  const catalog = useCatalog();
  const geoHub = useNodeHub(form.location);
  const year = Number(form.startDate.slice(0, 4));
  const b = readBasis(query, form.location, defaultBasisHub(form.location, catalog, geoHub));
  const first = useGrids(form.location, year, form.startDate, form.endDate);
  const second = useGrids(b, year, form.startDate, form.endDate);
  return (
    <Stack gap="lg">
      <SecondLocation location={form.location} b={b} />
      {b && <BasisSection a={form.location} b={b} first={first} second={b ? second : null} />}
    </Stack>
  );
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
