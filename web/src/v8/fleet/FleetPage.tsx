// Fleet > Overview (`#/fleet`). A placeholder: V8 Step 3 replaces this file with the ranked table, the bubble chart and the month picker.
import { Stack, Text } from '@mantine/core';
import { PageHeader } from '../../pages/RunHeader';
import { ScenarioLink } from '../../v6/scenario/ScenarioLink';

export default function FleetPage() {
  return (
    <Stack gap="lg" data-testid="fleet-placeholder">
      <PageHeader title="Fleet">
        <Text c="dimmed" maw={760} lh={1.55}>
          Every operating ERCOT battery, every month: what it earned (estimated from ERCOT&apos;s public 60-day disclosure), what its own node offered,
          and the share it captured. This page is being built.
        </Text>
      </PageHeader>
      <Text maw={760} lh={1.55}>
        In the meantime, <ScenarioLink page="atlas">the Nodes map</ScenarioLink> shows where the batteries are and what each node could earn.
      </Text>
    </Stack>
  );
}
