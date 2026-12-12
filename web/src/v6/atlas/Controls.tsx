// The Atlas controls that are new in v6: year and duration pills, the metric menu, month play, layer switches, the minimum-revenue
// slider and the compare tray. Each is a small controlled component; Atlas.tsx owns the state.
import { useEffect, useRef, useState } from 'react';
import { MONTHS, num, usd } from '../../data/format';
import { TERMS } from '../../copy/terms';
import type { CompareEntry } from '../scenario/scenario';
import { MAX_COMPARE } from '../scenario/scenario';
import { yearPill, type AtlasFile, yearsFor, durationsOf } from './years';
import { metricDef, type AtlasMetric, type MetricDef } from './metrics';
import type { LayerState } from './layers';
import classes from './Atlas6.module.css';

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function YearPills({ files, year, durationH, onPick, busy }: {
  files: AtlasFile[]; year: number; durationH: number; onPick: (f: AtlasFile) => void; busy: boolean;
}) {
  const years = yearsFor(files, durationH);
  const durs = durationsOf(files);
  const pick = (y: number, d: number) => {
    const f = files.find((x) => x.year === y && x.durationH === d) ?? files.find((x) => x.durationH === d && x.year === Math.max(...yearsFor(files, d)));
    if (f) onPick(f);
  };
  return (
    <div className={classes.row}>
      <div className={classes.pills} role="group" aria-label="Year">
        {years.map((y) => (
          <button key={y} type="button" className={classes.pill} aria-pressed={y === year} onClick={() => pick(y, durationH)}>{yearPill(y)}</button>
        ))}
      </div>
      {durs.length > 1 && (
        <div className={classes.pills} role="group" aria-label="Battery duration">
          {durs.map((d) => (
            <button key={d} type="button" className={classes.pill} aria-pressed={d === durationH} onClick={() => pick(year, d)}>{d}-hour</button>
          ))}
        </div>
      )}
      <span className={classes.status} role="status">{busy ? 'Loading…' : ''}</span>
    </div>
  );
}

export function MetricMenu({ metrics, value, onChange }: { metrics: MetricDef[]; value: AtlasMetric; onChange: (m: AtlasMetric) => void }) {
  return (
    <label className={classes.field}>
      <span className={classes.fieldLabel}>Map metric</span>
      <select className={classes.select} value={value} onChange={(e) => onChange(e.currentTarget.value as AtlasMetric)} data-testid="metric-menu">
        {metrics.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
    </label>
  );
}

/**
 * Month play: a slider from "Full year" (0) to December (12) and a play button. Dots take their size and colour from that month's
 * revenue. Only Revenue has months in the node file; for the other metrics the slider is off and says so.
 * With reduced motion there is no play button, only the slider.
 */
export function MonthPlay({ metric, month, onChange }: { metric: AtlasMetric; month: number | null; onChange: (m: number | null) => void }) {
  const has = !!metricDef(metric).monthly;
  const [playing, setPlaying] = useState(false);
  const reduce = reducedMotion();
  const at = useRef<number | null>(month);
  at.current = month;
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      const next = at.current == null ? 0 : at.current + 1;
      if (next > 11) { setPlaying(false); return; }
      at.current = next;
      onChange(next);
    }, 900);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  useEffect(() => { if (!has) setPlaying(false); }, [has]);
  const v = month == null ? 0 : month + 1;
  return (
    <div className={classes.month} data-testid="month-play">
      <span className={classes.fieldLabel} id="month-label">Month</span>
      {!reduce && (
        <button
          type="button" className={classes.play} disabled={!has} aria-pressed={playing}
          onClick={() => { if (!playing && (month == null || month >= 11)) onChange(0); setPlaying((p) => !p); }}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
      )}
      <input
        type="range" min={0} max={12} step={1} value={v} disabled={!has} aria-labelledby="month-label" className={classes.slider}
        aria-valuetext={month == null ? 'Full year' : MONTHS[month]}
        onChange={(e) => { setPlaying(false); const n = Number(e.currentTarget.value); onChange(n === 0 ? null : n - 1); }}
      />
      <output className={classes.monthName}>{!has ? 'Full year' : month == null ? 'Full year' : MONTHS[month]}</output>
      {!has && <p className={classes.hint}>Months are in the file for Revenue only.</p>}
    </div>
  );
}

export function LayerSwitches({ layers, onChange, ready }: { layers: LayerState; onChange: (l: LayerState) => void; ready: boolean }) {
  return (
    <fieldset className={classes.layers}>
      <legend className={classes.fieldLabel}>Layers</legend>
      <label className={classes.check}>
        <input type="checkbox" role="switch" checked={layers.operating} disabled={!ready} onChange={(e) => onChange({ ...layers, operating: e.currentTarget.checked })} />
        Operating batteries
      </label>
      <label className={classes.check}>
        <input type="checkbox" role="switch" checked={layers.planned} disabled={!ready} onChange={(e) => onChange({ ...layers, planned: e.currentTarget.checked })} />
        Planned batteries
      </label>
      <label className={classes.check}>
        <input type="checkbox" role="switch" checked={layers.queue} disabled={!ready} onChange={(e) => onChange({ ...layers, queue: e.currentTarget.checked })} />
        ERCOT queue
      </label>
    </fieldset>
  );
}

/** Keeps nodes whose perfect-foresight revenue is at least the slider value; the rest are dimmed on the map and left out of the list and table. */
export function MinRevenue({ max, value, onChange, shown, total }: { max: number; value: number; onChange: (v: number) => void; shown: number; total: number }) {
  const top = Math.max(1, Math.ceil(max));
  return (
    <label className={classes.field}>
      <span className={classes.fieldLabel}>Minimum revenue</span>
      <input
        type="range" min={0} max={top} step={1} value={Math.min(value, top)} className={classes.slider} data-testid="min-revenue"
        aria-valuetext={`${usd(value, 0)} per kW-yr`}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
      <span className={classes.hint}>{value > 0 ? `${usd(value, 0)} ${TERMS.revenueUnit.label} or more: ${num(shown)} of ${num(total)} nodes` : `Off: all ${num(total)} nodes`}</span>
    </label>
  );
}

/** Up to three nodes kept for comparison. The button opens Studio with `cmp` filled in. */
export function CompareTray({ pins, onRemove, href }: { pins: CompareEntry[]; onRemove: (code: string) => void; href: string }) {
  if (!pins.length) return null;
  return (
    <section className={classes.tray} aria-label="Compare tray" data-testid="compare-tray">
      <p className={classes.trayTitle}>Compare {pins.length} of {MAX_COMPARE}</p>
      <ul className={classes.trayList}>
        {pins.map((p) => (
          <li key={`${p.location}:${p.year}:${p.durationH}`}>
            <span className={classes.mono}>{p.location}</span>
            <span className={classes.hint}>{yearPill(p.year)} · {p.durationH}-hour</span>
            <button type="button" className={classes.linkBtn} aria-label={`Remove ${p.location} from compare`} onClick={() => onRemove(p.location)}>Remove</button>
          </li>
        ))}
      </ul>
      <a className={classes.go} href={href} data-testid="compare-open">Compare in Battery</a>
    </section>
  );
}
