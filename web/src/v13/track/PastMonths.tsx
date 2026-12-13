// Past months at one hub: each bar is the range built before the month, the dot is what the battery earned. Months appear one at a time on
// first view (all at once with reduced motion); misses are a triangle in the miss colour. Backtest months are pale and dashed.
import { Button, Group, NativeSelect, Text } from '@mantine/core';
import { durLabel } from '../../data/format';
import { locName } from '../../data/site';
import { ChartCard } from '../../v6/ui/ChartCard';
import { pastMonthsCsv, pastMonthsOption, toPoints } from './charts';
import { useReveal } from './hooks';
import { monthSeries, type ScoreRow, type Strat } from './model';

interface Props { hubs: string[]; hub: string; onHub: (h: string) => void; backtest: ScoreRow[]; live: ScoreRow[]; dur: number; strategy: Strat }

export function PastMonths({ hubs, hub, onHub, backtest, live, dur, strategy }: Props) {
  const points = toPoints(monthSeries(backtest, live, { hub, dur, strategy }));
  const { shown, replay, playing } = useReveal(points.length);
  const hasBacktest = points.some((p) => !p.live);
  return (
    <ChartCard
      title="Every past month"
      subtitle={`Each bar is the range for that month at ${locName(hub)}, built before it began. The dot is what a ${durLabel(dur)} battery actually earned. $/kW for the month.`}
      note={
        <>
          Triangles are misses: the result fell outside P90 to P10.
          {hasBacktest ? ' Pale dashed bars are the backtest: ranges rebuilt after the fact using only earlier months, not published in advance.' : ''}
          {' '}A dashed line marks RTC+B going live.
        </>
      }
      option={(t) => pastMonthsOption(t, points, shown)}
      csv={() => pastMonthsCsv(hub, dur, strategy, points)}
      height={340}
      label={`Range and actual result for each past month at ${locName(hub)}`}
      controls={
        <Group gap="sm" align="flex-end" wrap="wrap">
          <NativeSelect label="Hub" size="sm" value={hub} data={hubs.map((h) => ({ value: h, label: locName(h) }))} onChange={(e) => onHub(e.currentTarget.value)} style={{ minWidth: 160 }} />
          <Button variant="default" size="sm" onClick={replay} disabled={playing || points.length === 0} aria-label="Replay the months one at a time">Replay</Button>
          {points.length === 0 && <Text size="sm" c="dimmed">No scored months at this hub, length and strategy.</Text>}
        </Group>
      }
    />
  );
}
