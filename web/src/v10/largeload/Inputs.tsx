// The inputs: node, year, load and firm grid, backup, the share of events to cover, the curtailment trigger, the reserve floor,
// ancillary services, and the two numbers the verdict needs about waiting. Every default and bound comes from config.
import { useEffect, useState } from 'react';
import { NativeSelect, NumberInput, SegmentedControl, Slider, Switch } from '@mantine/core';
import { LocationPicker } from '../../v6/scenario/LocationPicker';
import { LL_FIELDS } from '../config/largeload';
import { fieldBounds, type LargeLoadParams } from './address';
import { RESERVE_FLOORS } from './config';
import classes from './LargeLoad.module.css';

interface Props {
  p: LargeLoadParams;
  set: (patch: Partial<LargeLoadParams>) => void;
  /** Years the chosen node can be run for (the earnings use one). */
  years: number[];
  year: number | null;
}

type Key = 'lmw' | 'fmw' | 'bh' | 'bs' | 'cov' | 'vom' | 'wait';

/** A number box that lets the visitor type freely and commits a valid value. */
function Num({ id, label, note, value, onCommit, suffix, scale = 1 }: {
  id: Key; label: string; note?: string; value: number; onCommit: (v: number) => void; suffix?: string; scale?: number;
}) {
  const b = fieldBounds(id);
  const [text, setText] = useState<string | number>(value * scale);
  useEffect(() => { setText(Math.round(value * scale * 1000) / 1000); }, [value, scale]);
  return (
    <div className={classes.field}>
      <NumberInput
        label={label} size="sm" value={text} min={b.min * scale} max={b.max * scale} step={(LL_FIELDS[id] as { step?: number }).step ? (LL_FIELDS[id] as { step: number }).step * scale : undefined}
        suffix={suffix} thousandSeparator="," allowNegative={false} clampBehavior="strict" data-testid={`ll-${id}`}
        onChange={(v) => {
          setText(v);
          if (typeof v === 'number' && Number.isFinite(v)) onCommit(Math.min(b.max, Math.max(b.min, v / scale)));
        }}
        onBlur={() => setText(Math.round(value * scale * 1000) / 1000)}
      />
      {note && <p className={classes.fieldNote}>{note}</p>}
    </div>
  );
}

export function Inputs({ p, set, years, year }: Props) {
  const lmwB = fieldBounds('lmw');
  const trigMode = p.trig.mode;
  return (
    <div className={classes.fields} data-testid="ll-inputs">
      <div className={`${classes.field} ${classes.wide}`} style={{ maxWidth: 360 }}>
        <LocationPicker value={p.loc} label="Node, hub or load zone" onChange={(c) => set({ loc: c })} />
      </div>

      <div className={classes.field}>
        <Num id="lmw" label={LL_FIELDS.lmw.label} value={p.lmw} onCommit={(v) => set({ lmw: v })} />
        <Slider
          aria-label="Load (MW)" min={lmwB.min} max={Math.min(lmwB.max, 1000)} step={LL_FIELDS.lmw.step} value={Math.min(p.lmw, Math.min(lmwB.max, 1000))}
          onChange={(v) => set({ lmw: v })} label={null} size="sm"
        />
      </div>
      <div className={classes.field}>
        <Num id="fmw" label={LL_FIELDS.fmw.label} note={LL_FIELDS.fmw.note} value={p.fmw} onCommit={(v) => set({ fmw: Math.min(v, p.lmw) })} />
        <Slider aria-label="Firm grid (MW)" min={0} max={p.lmw} step={LL_FIELDS.fmw.step} value={Math.min(p.fmw, p.lmw)} onChange={(v) => set({ fmw: v })} label={null} size="sm" />
      </div>
      <Num id="bh" label={LL_FIELDS.bh.label} note="Zero means backup is not required." value={p.bh} onCommit={(v) => set({ bh: v })} />
      <Num id="bs" label="Backup share of load (%)" note={LL_FIELDS.bs.note} value={p.bs} scale={100} onCommit={(v) => set({ bs: v })} />
      <Num id="cov" label="Share of events to cover (%)" value={p.cov} scale={100} onCommit={(v) => set({ cov: v })} />

      <div className={classes.field}>
        <span className={classes.fieldLabel} id="ll-trig-label">Curtailment trigger</span>
        <SegmentedControl
          size="sm" radius="xl" aria-labelledby="ll-trig-label" value={trigMode}
          data={[{ value: 'topHours', label: 'Top hours' }, { value: 'price', label: 'Price' }]}
          onChange={(v) => set({ trig: v === 'topHours' ? { mode: 'topHours', hours: LL_FIELDS.trig.defaultTopHours } : { mode: 'price', usdPerMwh: LL_FIELDS.trig.minUsdPerMwh * 6 } })}
        />
        {p.trig.mode === 'topHours' ? (
          <NumberInput
            aria-label="Top hours of the year" size="sm" value={p.trig.hours} min={LL_FIELDS.trig.minTopHours} max={LL_FIELDS.trig.maxTopHours} suffix=" hours" clampBehavior="strict" allowNegative={false}
            data-testid="ll-trig-hours" onChange={(v) => typeof v === 'number' && set({ trig: { mode: 'topHours', hours: v } })}
          />
        ) : (
          <NumberInput
            aria-label="Real-time price trigger" size="sm" value={p.trig.usdPerMwh} min={LL_FIELDS.trig.minUsdPerMwh} max={LL_FIELDS.trig.maxUsdPerMwh} prefix="$" suffix="/MWh" clampBehavior="strict" allowNegative={false}
            thousandSeparator="," data-testid="ll-trig-price" onChange={(v) => typeof v === 'number' && set({ trig: { mode: 'price', usdPerMwh: v } })}
          />
        )}
      </div>

      <div className={classes.field}>
        <NativeSelect
          label="Year" size="sm" value={year ?? ''} data-testid="ll-year"
          data={years.map((y) => ({ value: String(y), label: String(y) }))}
          onChange={(e) => set({ year: Number(e.currentTarget.value) })}
        />
        <p className={classes.fieldNote}>The year the animation and the earnings use.</p>
      </div>

      <div className={`${classes.field} ${classes.wide}`}>
        <span className={classes.fieldLabel} id="ll-rf-label">Reserve floor: the charge the battery never trades away</span>
        <div className={classes.pills} role="group" aria-labelledby="ll-rf-label">
          {RESERVE_FLOORS.map((rf) => (
            <button key={rf} type="button" className={classes.pill} aria-pressed={p.rf === rf} onClick={() => set({ rf })} data-testid={`ll-rf-${rf}`}>{rf}%</button>
          ))}
        </div>
        <p className={classes.fieldNote}>The earnings chart shows every floor; this one feeds the verdict.</p>
      </div>

      <div className={classes.field}>
        <Switch
          label="Ancillary services allowed" checked={p.as} onChange={(e) => set({ as: e.currentTarget.checked })} data-testid="ll-as"
          description="Assumption, off by default: a co-located site is barred from paid ancillary services."
        />
      </div>
      <Num id="vom" label={LL_FIELDS.vom.label} note="No public source. Enter your own." value={p.vom} onCommit={(v) => set({ vom: v })} />
      <Num id="wait" label={LL_FIELDS.wait.label} value={p.wait} onCommit={(v) => set({ wait: v })} />
    </div>
  );
}
