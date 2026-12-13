// "Next month's range": for each hub, the range published before the month began (P90 downside to P10 upside, P50 marked), the date it was
// published with a link to that file's history on the data branch, and the method in three lines. It is the one place the site looks ahead,
// so it says what it is: a range from past years, scored after the month ends (see the tiles and the past months below).
import { Alert, Anchor, List, Text } from '@mantine/core';
import { fmtDate, durLabel } from '../../data/format';
import { ChartCard } from '../../v6/ui/ChartCard';
import { nextMonthCsv, nextMonthOption } from './charts';
import { monthLabel, rangesFor, type PublishedMonth, type PublishedRef, type Strat } from './model';

interface Props {
  hubs: string[];
  next: { ref: PublishedRef; month: PublishedMonth };
  dur: number;
  strategy: Strat;
  /** What the record says about this method at this length and strategy (model.caution), printed beside the range. */
  warn?: { title: string; body: string } | null;
}

export function NextMonth({ hubs, next, dur, strategy, warn }: Props) {
  const { ref, month } = next;
  const rows = rangesFor(month, hubs, dur, strategy);
  const strategyName = strategy === 'pf' ? 'perfect foresight' : 'day-ahead plan';
  return (
    <>
      <ChartCard
        title={`Range for ${monthLabel(month.month)}`}
        subtitle={`What a ${durLabel(dur)} battery could earn at each hub in the month, in $/kW, from P90 (downside) to P10 (upside), with ${strategyName} and the P50 marked.`}
        note={
          <>
            Published {fmtDate(month.published || ref.published)}, before the month began, and never changed. <Anchor href={ref.url} target="_blank" rel="noopener noreferrer" size="xs">See the file&rsquo;s commit history</Anchor>.
            {month.units ? ` Units: ${month.units}.` : ''}
          </>
        }
        option={(t) => nextMonthOption(t, rows)}
        csv={() => nextMonthCsv(month.month, rows, dur, strategy)}
        height={Math.max(220, 64 + rows.length * 44)}
        label={`Range for ${monthLabel(month.month)} at ${rows.length} hubs, P90 downside to P10 upside`}
      />
      {warn && <Alert color="yellow" variant="light" title={warn.title} role="note" data-testid="track-caution">{warn.body}</Alert>}
      {month.methodLines.length > 0 && (
        <section aria-label="How the range is made">
          <Text fw={600} size="sm" mb={6}>How the range is made</Text>
          <List type="ordered" size="sm" spacing={4} c="dimmed" maw={760}>
            {month.methodLines.map((l) => <List.Item key={l}>{l}</List.Item>)}
          </List>
        </section>
      )}
    </>
  );
}
