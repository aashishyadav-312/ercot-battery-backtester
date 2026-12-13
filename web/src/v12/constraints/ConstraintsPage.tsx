// Market > Constraints (#/market/constraints). v12 Step 5 made the route and moved the basis section here; Step 4 builds the constraints
// view above it. The basis panel stays: node-to-hub basis sits next to the constraints that explain it.
import { Stack, Text } from '@mantine/core';
import { CardHeadingLevel } from '../../components/Card';
import { PageHeader } from '../../pages/RunHeader';
import { ScenarioBar } from '../../v6/scenario/ScenarioBar';
import { useScenario } from '../../v6/scenario/useScenario';
import { BasisPanel } from '../../v6/markets/BasisPanel';
import { ConstraintsView } from './ConstraintsView';
import { LocationDrives } from './LocationDrives';
import classes from './Constraints.module.css';

export default function ConstraintsPage() {
  const { form } = useScenario();
  const year = Number(form.startDate.slice(0, 4));
  return (
    <CardHeadingLevel.Provider value={2}>
      <Stack gap="lg">
        <PageHeader title="Constraints">
          <Text c="dimmed" maw={760} lh="md">
            Which transmission constraints bound each month, how hard, and which nodes&apos; prices moved with them. For developers judging whether a node&apos;s premium will last, and analysts who want the reference. Past data from ERCOT, not a forecast.
          </Text>
        </PageHeader>
        <ScenarioBar />
        <ConstraintsView year={year} />
        <section className={classes.stack} aria-label="Basis" data-testid="basis-section">
          <LocationDrives code={form.location} />
          <BasisPanel />
        </section>
      </Stack>
    </CardHeadingLevel.Provider>
  );
}
