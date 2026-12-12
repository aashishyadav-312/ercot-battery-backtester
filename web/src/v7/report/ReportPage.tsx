// Placeholder (v7 Step 3). Step 5 replaces this file with the node report, wired to `#/nodes/report?loc=CODE&rd=2&rs=0`.
// Nothing else needs to change: App.tsx already loads it for the Report view of the Nodes tab.
import { Stack, Text } from '@mantine/core';
import { PageHeader } from '../../pages/RunHeader';
import { RangeCard } from '../range/RangeCard';
import { useApp } from '../../state';

export default function ReportPage() {
  const { sel } = useApp();
  return (
    <Stack gap="lg" maw={880}>
      <PageHeader title="Node report">
        <Text size="lg" c="dimmed" maw={680} lh={1.5}>The report for one node is on its way.</Text>
      </PageHeader>
      <RangeCard code={sel.location} dur={2} />
    </Stack>
  );
}
