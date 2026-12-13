// Method page, V5 Step 6: the EIA-860M storage data (the 12CP section went with Data Center mode in V10 Step 4). Loaded lazily by pages/Method.tsx, only with V5 on.
// Every date and count is read from src/v5/config.json or the batteries file.
import { useEffect, useState } from 'react';
import { Anchor, Text } from '@mantine/core';
import { Section } from '../../components/Section';
import type { BatteriesFile } from '../nearby';
import { loadBatteries } from '../site/loadBatteries';
import { releaseLabel } from '../site/report';
import config from '../config.json';

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;

export default function V5Method() {
  const [batteries, setBatteries] = useState<BatteriesFile | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    loadBatteries().then((b) => live && setBatteries(b));
    return () => { live = false; };
  }, []);
  const planned = batteries?.units.filter((u) => u.status === 'planned').length ?? 0;
  const operating = batteries ? batteries.units.length - planned : 0;

  return (
    <>
      <Section title="Storage nearby (EIA-860M)">
        <Text size="sm">
          The node report counts the battery storage that operates, and is planned, near a point. The list comes from the EIA-860M monthly
          generator inventory: battery units in Texas inside ERCOT, one entry per plant. More storage nearby tends to narrow the price spreads a
          new battery can earn, so the count is a screening signal, not a forecast of prices.
        </Text>
        {batteries ? (
          <>
            <Text size="sm">{batteries.scope}</Text>
            <Text size="sm">
              This build uses the {releaseLabel(batteries.release)} release (as of {batteries.asOf}): {operating} operating and {planned} planned
              entries. <Anchor size="sm" href={batteries.sourceUrl} {...ext}>EIA-860M workbook</Anchor>.
            </Text>
          </>
        ) : batteries === null ? <Text size="sm" c="dimmed">The storage file did not load, so the node report hides its Storage nearby section.</Text> : null}
        <Text size="sm">
          The report counts every unit within {config.nearbyBatteries.defaultRadiusKm} km, by straight-line distance.
          {config.nearbyBatteries.assumption ? ' That radius is a screening choice, not a market rule.' : ''}
        </Text>
        <Text size="sm">
          Planned units may never be built. EIA does not say which will be, so the planned figure is an upper bound on what is coming.
          Planned entries have no energy (MWh) figure in EIA-860M.
        </Text>
      </Section>
    </>
  );
}
