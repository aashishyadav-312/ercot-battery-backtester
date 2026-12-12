// The inputs panel of Studio (v6 Step 4): any location from the picker, the years that location has, and a slider with a number
// field for every battery input. Power stays a number field with its slider, as before.
import type { ReactNode } from 'react';
import { NumberInput, TextInput } from '@mantine/core';
import { fmtDate } from '../../data/format';
import { INPUT_STEP, presetGaps, pricesEnd, yearRange } from '../../data/studio';
import { degNote } from '../../data/notes';
import type { IndexRun } from '../../data/types';
import { FORM_DEFAULTS, LIMITS, PRECOMPUTED, type Coverage, type CustomForm } from '../../custom/params';
import { revealFocused } from '../../shell/panelScroll';
import { LocationPicker } from '../scenario/LocationPicker';
import { ScenarioLink } from '../scenario/ScenarioLink';
import { Choice, Num } from './parts';
import { isPartYear, yearsOf, type Example } from './model';
import classes from '../../pages/Studio.module.css';

/** A number field and a slider that edit one value, with the same bounds. */
function SliderField({ label, value, onChange, lim, step, prefix, suffix, hint, testId, sliderLabel }: {
  label: string; value: number; onChange: (v: number) => void; lim: { min: number; max: number }; step: number;
  prefix?: string; suffix?: string; hint?: string; testId: string; sliderLabel: string;
}) {
  return (
    <div className={classes.field}>
      <Num label={label} value={value} onChange={onChange} lim={lim} step={step} prefix={prefix} suffix={suffix} hint={hint} testId={testId} />
      <input
        type="range" className={classes.range} min={lim.min} max={lim.max} step={step} value={value}
        onChange={(e) => onChange(Number(e.currentTarget.value))} aria-label={sliderLabel} data-testid={`${testId}-slider`}
      />
    </div>
  );
}

interface Props {
  form: CustomForm;
  coverage: Coverage[];
  index: IndexRun[];
  set: (p: Partial<CustomForm>) => void;
  preset: IndexRun | null;
  examples: Example[];
  /** More blocks at the end of the panel (the what-if and my-prices cards). */
  children?: ReactNode;
}

export function Inputs({ form, coverage, index, set, preset, examples, children }: Props) {
  const years = yearsOf(form.location, coverage);
  const year = Number(form.startDate.slice(0, 4));
  const cov = coverage.find((c) => c.location === form.location && c.year === year);
  const gaps = presetGaps(form, index);
  const end = pricesEnd(form, coverage);
  const range = yearRange(form.location, year, index, coverage);
  return (
    <section className={classes.inputs} aria-labelledby="battery-title" onFocus={revealFocused}>
      <div className={classes.inputsHead}>
        <h2 id="battery-title" className={classes.cardTitle}>Battery</h2>
        <button type="button" className={classes.quiet} onClick={() => set({ ...FORM_DEFAULTS, ...yearRange(FORM_DEFAULTS.location, Number(FORM_DEFAULTS.startDate.slice(0, 4)), index, coverage) })}>
          Reset
        </button>
      </div>

      <div className={classes.field} role="group" aria-label="Try one">
        <span className={classes.label}>Try one</span>
        <div className={classes.choices}>
          {examples.map((e) => (
            <button key={e.id} type="button" className={`${classes.choice} ${classes.exampleChip}`} onClick={() => set(e.patch)} data-testid={`example-${e.id}`}>{e.label}</button>
          ))}
        </div>
      </div>

      <div className={classes.field}>
        <LocationPicker value={form.location} onChange={(location) => set({ location })} />
        <p className={classes.hint}>
          Any hub, load zone or node with prices. <ScenarioLink page="atlas" data-testid="pick-on-map">Pick on the map</ScenarioLink>
        </p>
      </div>

      <div className={classes.field}>
        <span className={classes.label}>Year</span>
        <Choice
          label="Year" name="year" value={year} onPick={(y) => { const r = yearRange(form.location, y, index, coverage); if (r) set(r); }}
          options={years.map((y) => ({ value: y, label: isPartYear(form.location, y, coverage) ? `${y} YTD` : String(y) }))}
        />
        {cov && isPartYear(form.location, year, coverage) && (
          <p className={classes.hint} data-testid="year-note">
            {year} is year to date: prices for {form.location} run to {fmtDate(cov.last)}. A part year is scaled to 365 days.
          </p>
        )}
      </div>

      <div className={classes.dates}>
        <TextInput
          label="From" type="date" value={form.startDate} min={cov?.first} max={cov?.last} classNames={{ label: classes.label }}
          onChange={(e) => e.currentTarget.value && set({ startDate: e.currentTarget.value })} data-testid="from"
        />
        <TextInput
          label="To" type="date" value={form.endDate} min={cov?.first} max={cov?.last} classNames={{ label: classes.label }}
          onChange={(e) => e.currentTarget.value && set({ endDate: e.currentTarget.value })} data-testid="to"
        />
      </div>
      {range && end && range.endDate < end && (
        <p className={classes.hint}>
          Prices run to {fmtDate(end)}; the precomputed run ends {fmtDate(range.endDate)}. Set the end date later to solve the extra days
          in your browser.
        </p>
      )}

      <div className={classes.field}>
        <NumberInput
          label="Power (MW)" description="Scales dollar totals. Revenue per kW does not depend on power, so changing it never needs a new run."
          value={form.powerMw} onChange={(v) => typeof v === 'number' && set({ powerMw: v })} min={LIMITS.powerMw.min} max={LIMITS.powerMw.max}
          step={INPUT_STEP.powerMw} allowNegative={false} clampBehavior="blur" inputMode="decimal"
          classNames={{ label: classes.label, description: classes.hint }} data-testid="power"
        />
        <input
          type="range" className={classes.range} min={LIMITS.powerMw.min} max={LIMITS.powerMw.max} step={INPUT_STEP.powerMw}
          value={form.powerMw} onChange={(e) => set({ powerMw: Number(e.currentTarget.value) })} aria-label="Power (MW), slider"
        />
      </div>

      <div className={classes.field}>
        <Choice
          label="Duration presets" name="dur" value={form.durationH} onPick={(durationH) => set({ durationH })}
          options={PRECOMPUTED.durations.map((h) => ({ value: h, label: `${h} hour${h === 1 ? '' : 's'}` }))}
        />
        <SliderField
          label="Hours of storage" value={form.durationH} onChange={(durationH) => set({ durationH })} lim={LIMITS.durationH}
          step={INPUT_STEP.durationH} suffix=" h" testId="duration" sliderLabel="Hours of storage, slider"
        />
      </div>

      <div className={classes.field}>
        <Choice
          label="Degradation cost presets" name="deg" value={form.degCost} onPick={(degCost) => set({ degCost })}
          options={PRECOMPUTED.degs.map((d) => ({ value: d, label: `$${d}/MWh` }))}
        />
        <p className={classes.hint} data-testid="deg-note">{degNote(PRECOMPUTED.degs)} Any value works here; costs without a preset are solved in your browser.</p>
        <SliderField
          label="Cost per MWh discharged" value={form.degCost} onChange={(degCost) => set({ degCost })} lim={LIMITS.degCost}
          step={INPUT_STEP.degCost} prefix="$" testId="deg" sliderLabel="Degradation cost, slider"
        />
      </div>

      <SliderField
        label="Round-trip efficiency (%)" value={form.rtePct} onChange={(rtePct) => set({ rtePct })} lim={LIMITS.rtePct} step={INPUT_STEP.rtePct}
        suffix="%" hint="Share of the energy bought that comes back out. Losses are split evenly between charge and discharge."
        testId="rte" sliderLabel="Round-trip efficiency, slider"
      />
      <SliderField
        label="Start charge (% of energy)" value={form.socPct} onChange={(socPct) => set({ socPct })} lim={LIMITS.socPct} step={INPUT_STEP.socPct}
        suffix="%" hint="Each day starts and ends at this charge, so no energy carries from one day to the next."
        testId="soc" sliderLabel="Start charge, slider"
      />

      <div className={classes.match} data-preset={!!preset || undefined} data-testid="preset-note">
        {preset ? (
          <p>These inputs match a precomputed run, so the result shows at once.</p>
        ) : (
          <>
            <p>Not precomputed, so Chargeline solves these inputs in your browser as you change them:</p>
            <ul>{gaps.map((g) => <li key={g}>{g}</li>)}</ul>
          </>
        )}
      </div>
      {children}
    </section>
  );
}
