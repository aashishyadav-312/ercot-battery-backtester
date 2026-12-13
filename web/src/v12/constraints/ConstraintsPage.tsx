// Market > Constraints (#/market/constraints). Step 5 of v12 made the route and moved the basis section here from Prices; Step 4
// builds the constraints view (month picker, table, map) above it and keeps <BasisPanel /> as the basis part of this page.
import { Stack, Text } from '@mantine/core';
import { CardHeadingLevel } from '../../components/Card';
import { PageHeader } from '../../pages/RunHeader';
import { ScenarioBar } from '../../v6/scenario/ScenarioBar';
import { BasisPanel } from '../../v6/markets/BasisPanel';

export default function ConstraintsPage() {
  return (
    <CardHeadingLevel.Provider value={2}>
      <Stack gap="lg">
        <PageHeader title="Constraints">
          <Text c="dimmed" maw={760} lh={1.55}>
            How far a location&apos;s real-time price sat above or below another&apos;s, by hour and month. Past prices from ERCOT, not a forecast.
          </Text>
        </PageHeader>
        <ScenarioBar />
        <BasisPanel />
      </Stack>
    </CardHeadingLevel.Provider>
  );
}
