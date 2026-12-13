// Market > Track record (#/market/track). For developers, lenders and acquirers who ask "how was this range calibrated, and has it held?":
// next month's range at each hub, built only from past years and published before the month begins, then scored in public after it ends.
// This is the one place the site looks ahead (docs/PLAN_RULES.md, rule 4). It also keeps "How past years compare" (PastYears.tsx), moved
// here from Market > Trends. Data: track/ on the shared data branch (v13 Step 1).
import { useState } from 'react';
import { Alert, Group, SegmentedControl, Skeleton, Stack, Text } from '@mantine/core';
import { CardHeadingLevel } from '../../components/Card';
import { durLabel } from '../../data/format';
import { PageHeader } from '../../pages/RunHeader';
import { useApp } from '../../state';
import { useScenario } from '../../v6/scenario/useScenario';
import { HitTiles } from './HitTiles';
import { NextMonth } from './NextMonth';
import { PastMonths } from './PastMonths';
import { PastYears } from './PastYears';
import { useTrack } from './hooks';
import { caution, nearestDur, rowsFor, stratOf, tally, type Strat } from './model';

export default function TrackPage() {
  const { index: runs, error } = useApp();
  const { form } = useScenario();
  const track = useTrack();
  const [pickDur, setPickDur] = useState<number | null>(null);
  const [pickStrat, setPickStrat] = useState<Strat | null>(null);
  const [pickHub, setPickHub] = useState<string | null>(null);
  const ready = track.status === 'ready' ? track : null;
  const durs = ready?.index.durations ?? [];
  const dur = pickDur ?? nearestDur(durs, form.durationH);
  const strategy = pickStrat ?? stratOf(form.strategy);
  const hub = pickHub && ready?.index.hubs.includes(pickHub) ? pickHub : ready?.index.hubs[0] ?? '';
  // The warning beside next month's range reads the months published in advance once there are any, the backtest until then.
  const liveRows = ready ? rowsFor(ready.scores, { dur, strategy }) : [];
  const warn = ready
    ? liveRows.length ? caution(tally(liveRows), 'in months published in advance') : caution(tally(rowsFor(ready.backtest, { dur, strategy })), 'in the backtest')
    : null;
  return (
    <CardHeadingLevel.Provider value={2}>
      <Stack gap="lg">
        <PageHeader title="Track record">
          <Text c="dimmed" maw={760} lh="md">
            For anyone deciding how far to trust a range: next month&rsquo;s range at each hub, built only from past years, published before the month starts and scored in public after it ends. It is not a price forecast, and every miss stays on the page.
          </Text>
        </PageHeader>

        {track.status === 'loading' && <Skeleton h={320} radius="lg" aria-busy="true" />}
        {track.status === 'missing' && (
          <Alert color="yellow" title="The track record is not published on this site yet" role="status">{track.reason}</Alert>
        )}
        {ready && (
          <>
            <Group gap="md" align="flex-end" wrap="wrap" role="group" aria-label="Battery for the track record">
              <div>
                <Text size="xs" c="dimmed" fw={560} mb={4}>Length</Text>
                <SegmentedControl aria-label="Length" size="sm" value={String(dur)} onChange={(v) => setPickDur(Number(v))} data={durs.map((d) => ({ value: String(d), label: durLabel(d) }))} />
              </div>
              <div>
                <Text size="xs" c="dimmed" fw={560} mb={4}>Strategy</Text>
                <SegmentedControl aria-label="Strategy" size="sm" value={strategy} onChange={(v) => setPickStrat(v as Strat)} data={[{ value: 'pf', label: 'Perfect foresight' }, { value: 'plan', label: 'Day-ahead plan' }]} />
              </div>
            </Group>
            {ready.next
              ? <NextMonth hubs={ready.index.hubs} next={ready.next} dur={dur} strategy={strategy} warn={warn} />
              : <Alert color="gray" title="No range is published yet" role="status">The next month&rsquo;s range appears here once it is built, before that month begins.</Alert>}
            <HitTiles backtest={ready.backtest} live={ready.scores} dur={dur} strategy={strategy} firstPublished={ready.index.published.map((p) => p.month).sort()[0] ?? null} />
            <PastMonths hubs={ready.index.hubs} hub={hub} onHub={setPickHub} backtest={ready.backtest} live={ready.scores} dur={dur} strategy={strategy} />
          </>
        )}

        <section aria-label="How past years compare" style={{ display: 'grid', gap: 'var(--mantine-spacing-sm)' }}>
          <Text fw={600} size="sm">How past years compare</Text>
          {error ? <Alert color="yellow" title="Could not load the results" role="status">{error}</Alert>
            : !runs ? <Skeleton h={320} radius="lg" aria-busy="true" />
            : <PastYears index={runs} durationH={form.durationH} degCost={form.degCost} strategy={form.strategy} />}
        </section>
      </Stack>
    </CardHeadingLevel.Provider>
  );
}
