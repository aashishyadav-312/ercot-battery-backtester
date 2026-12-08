// Range across years (v6 Step 9): the scenario run for every year the location has prices, the lowest, middle and highest year
// costed with the same assumptions, and a band chart of cumulative cash flow. A range of past years, not a probability.
import { Group, Progress, ScrollArea, Table, Text } from '@mantine/core';
import { pct, usd } from '../../data/format';
import { ChartCard } from '../ui/ChartCard';
import { bandOption } from './charts';
import { cumulative, type RangeOutputs, type YearRange } from './sizing';
import type { Batch } from './runs';

interface Props {
  range: YearRange | null;
  outs: RangeOutputs | null;
  batch: Batch;
  durationH: number;
  revenueName: string;
}

const ROWS = ['low', 'mid', 'high'] as const;
const NAMES = { low: 'Low', mid: 'Middle', high: 'High' } as const;

export function RangeCard({ range, outs, batch, durationH, revenueName }: Props) {
  const done = batch.total > 0 && batch.done === batch.total;
  if (batch.error) return <Text size="sm" c="var(--down)">Could not solve every year: {batch.error}</Text>;
  if (!done || !range || !outs) {
    return (
      <Group gap="sm" aria-live="polite" data-testid="range-loading">
        <Text size="sm" c="dimmed">Solving {batch.done} of {batch.total} years</Text>
        <Progress value={(batch.done / Math.max(1, batch.total)) * 100} w={140} size="sm" aria-label="Years solved" />
      </Group>
    );
  }
  const flows = { low: cumulative(outs.low.cashFlows), mid: cumulative(outs.mid.cashFlows), high: cumulative(outs.high.cashFlows) };
  const partial = range.years.filter((y) => y.partial);
  return (
    <section aria-label="Range across years" data-testid="range-card">
      <ScrollArea type="auto">
        <Table verticalSpacing={6} horizontalSpacing="sm" fz="sm" miw={520} data-testid="range-table">
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">Case</Table.Th>
              <Table.Th scope="col">Past year</Table.Th>
              <Table.Th scope="col" ta="right">Revenue, $/kW-yr</Table.Th>
              <Table.Th scope="col" ta="right">NPV, $/kW</Table.Th>
              <Table.Th scope="col" ta="right">IRR</Table.Th>
              <Table.Th scope="col" ta="right">Breakeven, $/kWh</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {ROWS.map((k) => (
              <Table.Tr key={k} data-testid={`range-${k}`}>
                <Table.Th scope="row">{NAMES[k]}</Table.Th>
                <Table.Td>{range[k].label}</Table.Td>
                <Table.Td ta="right" className="tnum">{usd(range[k].revenue, 1)}</Table.Td>
                <Table.Td ta="right" className="tnum">{usd(outs[k].npv, 0)}</Table.Td>
                <Table.Td ta="right" className="tnum">{outs[k].irr == null ? 'None' : pct(outs[k].irr!, 1)}</Table.Td>
                <Table.Td ta="right" className="tnum">{outs[k].breakevenCapexPerKwh == null ? '–' : usd(outs[k].breakevenCapexPerKwh!, 0)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </ScrollArea>
      <Text size="xs" c="dimmed" mt={6} mb="md">
        {range.years.length} past {range.years.length === 1 ? 'year' : 'years'} of {revenueName.toLowerCase()} revenue at {durationH} h
        ({range.years.map((y) => y.year).join(', ')}). A range of past years, not a probability: it says nothing about how likely each one is to come back.
        {partial.length > 0 && <> {partial.map((y) => y.year).join(', ')} is a partial year, annualized by 365 divided by the days covered.</>}
      </Text>
      <ChartCard
        title="Cumulative cash flow, range of past years"
        subtitle="Running total of cash per kW, year 0 to the end of life, undiscounted. The band runs from the low year to the high year."
        note="Each case repeats one past year's revenue with your haircut, decline and fade. Not a forecast."
        option={bandOption(flows.low, flows.mid, flows.high, { low: range.low.label, mid: range.mid.label, high: range.high.label })}
        height={300}
        csv={() => flows.mid.map((_, i) => ({ year: i, low_usd_per_kw: flows.low[i], middle_usd_per_kw: flows.mid[i], high_usd_per_kw: flows.high[i] }))}
      />
    </section>
  );
}
