// "A year of curtailment": one cell per day, coloured by curtailed hours, and a play button that walks the year's events. Each event
// lights its days while a battery gauge drains by the energy served and refills before the next one; an event the battery cannot
// cover flashes in the down colour. Under reduced motion there is no play button, only the slider.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, SegmentedControl } from '@mantine/core';
import { useReducedMotion } from '@mantine/hooks';
import { num, pct } from '../../data/format';
import { coverage, type Coverage } from '../sizing';
import type { Size } from '../sizing';
import { DEFAULT_SPEED, DRAIN_SHARE, PROXY_LINE, SPEEDS, STRIP_FULL_HOURS, type SpeedId } from './config';
import { buildStrip, eventTimeLabel, type YearView } from './model';
import classes from './LargeLoad.module.css';

const CELL = 14;
const GAP = 3;
const TOP = 18;

/** Fill for a day by curtailed hours: the track colour up to the amber ramp's top. */
const rampFill = (hours: number): string => {
  if (hours <= 0) return 'var(--track)';
  const k = Math.min(1, hours / STRIP_FULL_HOURS);
  return `color-mix(in srgb, var(--amber) ${Math.round(28 + k * 72)}%, var(--track))`;
};

export interface Player {
  index: number;
  playing: boolean;
  /** 'start': the gauge shows the charge as the event begins; 'end': as it ends. */
  phase: 'start' | 'end';
  speed: SpeedId;
  setSpeed: (s: SpeedId) => void;
  setIndex: (i: number) => void;
  toggle: () => void;
}

/** Steps through `count` events. `ms` is the time one event stays on screen. Stops after the last one. */
export function useEventPlayer(count: number, reduce: boolean): Player {
  const [index, setIndexState] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [phase, setPhase] = useState<'start' | 'end'>('end');
  const [speed, setSpeed] = useState<SpeedId>(DEFAULT_SPEED);
  const ms = SPEEDS.find((s) => s.id === speed)!.ms;
  const last = useRef(count - 1);
  last.current = count - 1;

  useEffect(() => { setIndexState((i) => Math.min(i, Math.max(0, count - 1))); setPlaying(false); }, [count]);

  useEffect(() => {
    if (!playing || reduce) return;
    setPhase('start');
    const drain = setTimeout(() => setPhase('end'), Math.round(ms * (1 - DRAIN_SHARE)));
    const next = setTimeout(() => {
      if (index >= last.current) setPlaying(false);
      else setIndexState(index + 1);
    }, ms);
    return () => { clearTimeout(drain); clearTimeout(next); };
  }, [playing, index, ms, reduce]);

  return {
    index, playing, phase, speed, setSpeed,
    setIndex: (i) => { setPlaying(false); setPhase('end'); setIndexState(Math.max(0, Math.min(last.current, i))); },
    toggle: () => {
      if (playing) { setPlaying(false); setPhase('end'); return; }
      if (index >= last.current) setIndexState(0);
      setPlaying(true);
    },
  };
}

export interface YearStripProps {
  view: YearView;
  size: Size;
  /** Called when play starts (for counting). */
  onPlay?: () => void;
  /** What the strip is for, one line (the proxy sentence sits under it). */
  through: string;
}

export function YearStrip({ view, size, onPlay, through }: YearStripProps) {
  const reduce = useReducedMotion();
  const strip = useMemo(() => buildStrip(view), [view]);
  const cover: Coverage = useMemo(
    () => coverage(view.curtail, { curtailedMw: size.curtailedMw, mw: size.mw, mwh: size.mwh }),
    [view, size.curtailedMw, size.mw, size.mwh],
  );
  const events = view.curtail.events;
  const player = useEventPlayer(events.length, !!reduce);
  const ev = events[player.index];
  const cov = cover.events[player.index];
  const shortSet = useMemo(() => new Set(cover.events.filter((e) => !e.covered).map((e) => e.index)), [cover]);
  const activeEvents = useMemo(() => new Set(player.index < events.length ? [player.index] : []), [player.index, events.length]);

  const socMwh = cov ? (player.phase === 'start' && !reduce ? cov.socStartMwh : cov.socEndMwh) : size.mwh;
  const socFrac = size.mwh > 0 ? Math.max(0, Math.min(1, socMwh / size.mwh)) : 0;
  const drainMs = Math.round(SPEEDS.find((s) => s.id === player.speed)!.ms * DRAIN_SHARE);
  const uncovered = cover.events.length - cover.events.filter((e) => e.covered).length;

  const w = strip.weeks * (CELL + GAP);
  const h = TOP + 7 * (CELL + GAP);
  if (!events.length) {
    return (
      <p className={classes.notice} data-testid="strip-none">
        No hour of {view.year} reaches the trigger, so nothing would have been curtailed. Lower the trigger to see events.
      </p>
    );
  }
  const readout = cov && ev
    ? `Event ${num(player.index + 1)} of ${num(events.length)}: ${eventTimeLabel(ev.startMs)}, ${num(ev.spanHours, 1)} h, the load needs ${num(ev.energyShortMwh)} MWh. ${
      cov.covered ? `The battery covers it and ends at ${pct(cov.socEndMwh / size.mwh)} charge.` : `The battery runs out: ${num(cov.shortMwh)} MWh of the load goes unserved.`}`
    : '';

  return (
    <div data-testid="year-strip" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className={classes.stage}>
        <div className={classes.stripWrap}>
          <svg className={classes.strip} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Every day of ${view.year}, shaded by the hours a flexible load would have been curtailed. ${num(events.length)} events.`} data-testid="strip-svg">
            {strip.months.map((m) => (
              <text key={m.label} className={classes.monthLab} x={m.col * (CELL + GAP)} y={11}>{m.label}</text>
            ))}
            {strip.cells.map((c) => {
              const isActive = c.events.some((k) => activeEvents.has(k));
              const isShort = c.events.some((k) => shortSet.has(k));
              return (
                <rect
                  key={c.date} className={classes.cell} x={c.col * (CELL + GAP)} y={TOP + c.row * (CELL + GAP)} width={CELL} height={CELL} rx={3}
                  style={{ fill: c.noData ? undefined : rampFill(c.hours) }}
                  {...(c.noData ? { 'data-nodata': '' } : {})} {...(isActive ? { 'data-active': '' } : {})} {...(isShort ? { 'data-short': '' } : {})}
                  data-date={c.date}
                >
                  <title>{`${c.date}: ${c.noData ? 'no prices yet' : `${num(c.hours, 2)} h curtailed`}`}</title>
                </rect>
              );
            })}
          </svg>
        </div>
        <div className={classes.gauge} data-testid="gauge">
          <div className={classes.batteryOuter}>
            <div className={classes.battery} role="img" aria-label={`Battery charge ${pct(socFrac)}`}>
              <div
                className={classes.fill}
                style={{ ['--soc' as string]: `${Math.round(socFrac * 100)}%`, ['--drain' as string]: `${drainMs}ms` }}
                data-short={cov && !cov.covered && player.phase === 'end' ? '' : undefined}
                data-still={reduce || !player.playing ? '' : undefined}
              />
            </div>
          </div>
          <div>
            <div className={classes.gaugeRead} data-testid="gauge-soc">{pct(socFrac)}</div>
            <div className={classes.gaugeSub}>{num(socMwh)} of {num(size.mwh)} MWh</div>
          </div>
        </div>
      </div>

      <div className={classes.legendRow} aria-hidden="true">
        <span className={classes.ramp}>Fewer hours <span className={classes.rampBox} style={{ background: rampFill(0) }} />
          <span className={classes.rampBox} style={{ background: rampFill(2) }} /><span className={classes.rampBox} style={{ background: rampFill(STRIP_FULL_HOURS) }} /> more hours a day</span>
        <span className={classes.ramp}><span className={classes.rampBox} data-kind="short" /> an event the battery cannot cover</span>
      </div>

      <div className={`${classes.player} ${classes.noPrint}`}>
        {!reduce && (
          <Button size="md" radius="xl" variant={player.playing ? 'default' : 'filled'} onClick={() => { if (!player.playing) onPlay?.(); player.toggle(); }} data-testid="strip-play" aria-pressed={player.playing}>
            {player.playing ? 'Pause' : 'Play the year'}
          </Button>
        )}
        {!reduce && (
          <SegmentedControl
            size="sm" radius="xl" aria-label="Speed" value={player.speed} onChange={(v) => player.setSpeed(v as SpeedId)}
            data={SPEEDS.map((s) => ({ value: s.id, label: s.label }))}
          />
        )}
        <input
          className={classes.scrub} type="range" min={0} max={events.length - 1} step={1} value={player.index}
          onChange={(e) => player.setIndex(Number(e.currentTarget.value))}
          aria-label="Event" aria-valuetext={ev ? `Event ${player.index + 1} of ${events.length}, ${eventTimeLabel(ev.startMs)}` : undefined} data-testid="strip-scrub"
        />
      </div>
      <p className={classes.readout} role="status" aria-live={player.playing ? 'off' : 'polite'} data-short={cov && !cov.covered ? '' : undefined} data-testid="strip-readout">{readout}</p>
      <p className={classes.covered} data-testid="strip-covered">
        {uncovered === 0
          ? `The battery covers all ${num(events.length)} events of ${view.year} when it starts each one full.`
          : `The battery covers ${num(events.length - uncovered)} of ${num(events.length)} events of ${view.year}; ${num(uncovered)} outlast it.`}
        {' '}{through}
      </p>
      <p className={classes.note}>{PROXY_LINE}</p>
    </div>
  );
}
