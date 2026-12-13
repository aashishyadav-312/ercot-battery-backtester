// The hit-rate tiles: how often the actual month landed inside P90 to P10, below P90 and above P10, for the chosen length and strategy
// across the five hubs. Months published in advance and the backtest are never mixed: each gets its own row of tiles.
import { SimpleGrid, Text } from '@mantine/core';
import { Kpi } from '../../components/Kpi';
import { durLabel, num, pct } from '../../data/format';
import { TARGET_HIT_RATE } from './config';
import { monthLabel, monthsIn, reading, rowsFor, tally, type ScoreRow, type Strat } from './model';

function Group({ title, rows, all }: { title: string; rows: ScoreRow[]; all: ScoreRow[] }) {
  const t = tally(rows);
  const everything = tally(all);
  if (!t) return null;
  const months = monthsIn(rows);
  return (
    <section aria-label={title} data-testid="hit-tiles">
      <Text fw={600} size="sm" mb={8}>{title}</Text>
      <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
        <Kpi label="Inside the range" value={pct(t.hitRate)} hint={`Target about ${pct(TARGET_HIT_RATE)}. The range is P90 (downside) to P10 (upside).`} />
        <Kpi label="Below P90" value={pct(t.belowRate)} hint="Earned less than the downside case." />
        <Kpi label="Above P10" value={pct(t.aboveRate)} hint="Earned more than the upside case." />
        <Kpi label="Months scored" value={num(months.length)} hint={`${monthLabel(months[0])} to ${monthLabel(months[months.length - 1])}, ${num(t.n)} hub results.`} />
      </SimpleGrid>
      <Text size="sm" c="dimmed" mt={10} maw={760} lh="md">
        {reading(t)}{everything ? ` Across all lengths and both strategies: ${pct(everything.hitRate)} inside.` : ''}
      </Text>
    </section>
  );
}

interface Props { backtest: ScoreRow[]; live: ScoreRow[]; dur: number; strategy: Strat; firstPublished: string | null }

export function HitTiles({ backtest, live, dur, strategy, firstPublished }: Props) {
  const f = { dur, strategy };
  return (
    <div style={{ display: 'grid', gap: 'var(--mantine-spacing-lg)' }}>
      {live.length > 0 ? (
        <Group title={`Published in advance, ${durLabel(dur)}`} rows={rowsFor(live, f)} all={live} />
      ) : (
        <Text size="sm" c="dimmed" maw={760} lh="md" data-testid="none-scored">
          No published month has been scored yet.{firstPublished ? ` The first, ${monthLabel(firstPublished)}, is scored once the month is over and its prices are complete.` : ''}
        </Text>
      )}
      <Group title={`Backtest of the method, ${durLabel(dur)}: not published in advance`} rows={rowsFor(backtest, f)} all={backtest} />
    </div>
  );
}
