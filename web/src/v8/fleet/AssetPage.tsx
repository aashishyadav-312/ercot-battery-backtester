// Fleet > Asset (`#/fleet/asset?id=...`). A placeholder: V8 Step 4 replaces this file with one battery's months, rank and days.
import { Stack, Text } from '@mantine/core';
import { PageHeader } from '../../pages/RunHeader';
import { ScenarioLink } from '../../v6/scenario/ScenarioLink';

export default function AssetPage() {
  const id = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('id');
  return (
    <Stack gap="lg" data-testid="asset-placeholder">
      <PageHeader title={id ?? 'Battery'}>
        <Text c="dimmed" maw={760} lh={1.55}>One battery&apos;s estimated monthly revenue against what its node offered, its rank over time, and its days. This page is being built.</Text>
      </PageHeader>
      <Text maw={760} lh={1.55}><ScenarioLink page="fleet">Back to the Fleet</ScenarioLink></Text>
    </Stack>
  );
}
