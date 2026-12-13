// Market > Track record (#/market/track). v13 Step 3 registered this route with a placeholder; Step 2 replaces the body with the scored
// ranges (next month's range per hub, past months, hit-rate tiles) and keeps "How past years compare" (PastYears.tsx, moved from Trends).
import { Alert, Skeleton, Stack, Text } from '@mantine/core';
import { CardHeadingLevel } from '../../components/Card';
import { PageHeader } from '../../pages/RunHeader';
import { useApp } from '../../state';
import { ScenarioBar } from '../../v6/scenario/ScenarioBar';
import { useScenario } from '../../v6/scenario/useScenario';
import { PastYears } from './PastYears';

export default function TrackPage() {
  const { index, error } = useApp();
  const { form } = useScenario();
  return (
    <CardHeadingLevel.Provider value={2}>
      <Stack gap="lg">
        <PageHeader title="Track record">
          <Text c="dimmed" maw={760} lh={1.55}>
            How battery arbitrage value changed from year to year. Next month&rsquo;s range from history, scored after the fact, is coming to this page.
          </Text>
        </PageHeader>
        <ScenarioBar />
        {error ? <Alert color="yellow" title="Could not load the results" role="status">{error}</Alert>
          : !index ? <Skeleton h={320} radius="lg" aria-busy="true" />
          : <PastYears index={index} durationH={form.durationH} degCost={form.degCost} strategy={form.strategy} />}
      </Stack>
    </CardHeadingLevel.Provider>
  );
}
