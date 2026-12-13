// Learn > Basics, section 3 (v4 Step 8): a short walk-through of site screening. Shown only with V4 on.
import type { ReactNode } from 'react';
import { Anchor, List, Paper, Stack, Text, Title } from '@mantine/core';
import { Info } from '../../components/Info';
import { V5 } from '../../config/features';

const Step = ({ n, title, children, link }: { n: number; title: string; children: ReactNode; link: ReactNode }) => (
  <Paper withBorder p={{ base: 'md', sm: 'lg' }} component="li" style={{ listStyle: 'none' }}>
    <Stack gap={6}>
      <Title order={3} fz={20}>{n}. {title}</Title>
      <Text size="md" lh="lg" maw={720}>{children}</Text>
      <Text size="sm">{link}</Text>
    </Stack>
  </Paper>
);

export function Screening({ v5 = V5 }: { v5?: boolean }) {
  return (
    <Stack gap="md">
      <List component="ol" spacing="md" listStyleType="none" m={0} p={0} data-testid="screening-steps">
        <Step n={1} title="Search a county or city" link={<Anchor href="#/nodes">Open Nodes {'→'}</Anchor>}>
          Open Nodes and type a county, a city or a latitude and longitude in the search box. Press <kbd>/</kbd> to jump to the box.
          Pick a result and the map drops a pin and lists the nearest nodes with their distances.
        </Step>
        <Step n={2} title="Read the Site Value card" link={<Anchor href="#/nodes">Pin a site on the Nodes map {'→'}</Anchor>}>
          The card gives a range in $/kW-yr across the nearest nodes, with the median marked. Switch between Energy and Full stack, which adds
          ancillary services <Info terms="ancillary_services_v4" /> and shows the effect of RTC+B <Info terms="rtcb_v4" />. The year strip shows how the range moved.
          It is a backtest, not a forecast, and a nearby node is not an interconnection point.
        </Step>
        <Step n={3} title="Size a battery for a large load" link={<Anchor href="#/battery/large-load">Open Large load {'→'}</Anchor>}>
          From the card, choose Large load, or open it in Battery. Enter the load, the firm grid supply and the hours of backup you need, and read
          how many hours a year the load would have been curtailed, the battery that covers those events and its cost, what it earns, and the
          4CP charge it avoids <Info terms="fourcp" />. SB 6 <Info terms="sb6" /> sets the backup and curtailment rules the page follows. A battery
          bridges hours, not months, and those rules are under review, so treat every rate and trigger as an input you can change.
        </Step>
        {v5 && (
          <Step n={4} title="Read the node report" link={<Anchor href="#/home">Search on Home {'→'}</Anchor>}>
            Search a place on Home, or use Open report on a Nodes map pin, and the node report opens. Read it from the top: Battery value is
            the backtest range at the nearest priced nodes, with the year strip below it. Storage nearby counts the batteries operating and
            planned around the point, from EIA data; more of them tends to mean thinner spreads. For a data center, Size a large load on the report opens Large load at that node. Limits lists what the numbers leave out. It is screening, not a forecast.
          </Step>
        )}
      </List>
    </Stack>
  );
}
