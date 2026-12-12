// The bubble chart: each battery is a bubble (x what its node offered, y energy capture, size MW, colour load zone). The play button
// steps the whole page month by month since RTC+B and the bubbles glide to their new places. Under reduced motion there is no
// play button, only the month slider, and the bubbles jump.
import { useCallback, useMemo } from 'react';
import { Button, Slider, Text } from '@mantine/core';
import { useReducedMotion } from '@mantine/hooks';
import type { ChartTheme } from '../../components/Chart';
import { ChartCard } from '../../v6/ui/ChartCard';
import { bubbleOption } from './charts';
import { assetHash, bubbleFrame, bubbleModel, monthLabel, durationH, energyPerKw, ancillaryPerKw } from './model';
import { usePlayer } from './hooks';
import type { FleetMonth } from './types';
import classes from './Fleet.module.css';

interface Props {
  /** Months that have a file, oldest first. */
  months: readonly string[];
  files: ReadonlyMap<string, FleetMonth>;
  month: string;
  onMonth: (m: string) => void;
}

export function BubbleCard({ months, files, month, onMonth }: Props) {
  const reduce = useReducedMotion();
  const model = useMemo(() => bubbleModel(months, files), [months, files]);
  const frame = useMemo(() => bubbleFrame(model, files.get(month)), [model, files, month]);
  const option = useCallback((t: ChartTheme) => bubbleOption(t, model, frame), [model, frame]);
  const { playing, play, pause } = usePlayer(months, month, onMonth);
  const index = Math.max(0, months.indexOf(month));

  const controls = (
    <div className={classes.play}>
      {!reduce && (
        <Button className={classes.playBtn} variant={playing ? 'default' : 'filled'} onClick={playing ? pause : play} aria-pressed={playing} data-testid="fleet-play">
          {playing ? 'Pause' : 'Play'}
        </Button>
      )}
      <div className={classes.slider}>
        <Slider
          min={0} max={Math.max(1, months.length - 1)} step={1} value={index} label={(i) => monthLabel(months[i] ?? month)}
          onChange={(i) => { pause(); onMonth(months[i]); }} aria-label="Month" thumbLabel="Month"
          marks={months.map((_, i) => ({ value: i }))}
        />
      </div>
      <Text className={classes.monthBig} aria-live="polite" data-testid="fleet-month-label">{monthLabel(month)}</Text>
    </div>
  );

  return (
    <ChartCard
      title="Fleet by capture and opportunity"
      subtitle="One bubble per battery. Further right means its node offered more; higher means the battery captured more of it. Bubble size is MW."
      note="Energy capture is estimated and leaves out ancillary services. Bubbles above 100% usually mean a node mismatch or a part month. The few batteries past the right or top edge are drawn on it; hover for the real figure. Click a bubble to open that battery."
      option={option}
      height={440}
      controls={controls}
      label={`Bubble chart of ${months.length} months of batteries, showing ${monthLabel(month)}.`}
      csv={() => (files.get(month)?.assets ?? []).map((a) => ({
        month, resource: a.id, name: a.name, owner: a.owner, node: a.node, load_zone: a.zone, mw: a.mw, duration_h: durationH(a),
        opportunity_usd_per_kw_month: a.opportunity == null ? null : Math.round(a.opportunity * 1000) / 1000,
        energy_capture_percent: a.capture == null ? null : Math.round(a.capture * 1000) / 10,
        estimated_energy_usd_per_kw_month: energyPerKw(a), estimated_ancillary_usd_per_kw_month: ancillaryPerKw(a), estimated_total_usd_per_kw_month: a.perKw,
      }))}
      onClick={(p) => {
        const a = (p.data as { asset?: { id: string } | null } | undefined)?.asset;
        if (a) window.location.hash = assetHash(a.id);
      }}
    />
  );
}
