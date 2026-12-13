// The inputs: node, battery length, where the revenue comes from, the battery's cost and life, and (folded) the financing terms.
// Every default and bound comes from config. A field whose default is a placeholder or a pick wears an "assumption" chip.
import { useEffect, useState, type ReactNode } from 'react';
import { NumberInput } from '@mantine/core';
import { LocationPicker } from '../../v6/scenario/LocationPicker';
import { Info } from '../../components/Info';
import { FIN_FIELDS } from '../config/finance';
import { BOUNDS, clampField, type DealParams } from './address';
import { DURATIONS, MY_REVENUE, SIZING, SIZING_LABEL, SOURCES, SOURCE_LABEL } from './config';
import classes from './Deal.module.css';

type NumKey = Exclude<{ [K in keyof DealParams]: DealParams[K] extends number ? K : never }[keyof DealParams], 'rd'>;

interface NumProps {
  id: string; label: string; value: number; onCommit: (v: number) => void; min: number; max: number; step?: number;
  suffix?: string; prefix?: string; note?: ReactNode; assumption?: boolean; term?: string; decimals?: number;
}

/** A number box that lets the visitor type freely and commits a valid value. */
export function Num({ id, label, value, onCommit, min, max, step, suffix, prefix, note, assumption, term, decimals = 2 }: NumProps) {
  const [text, setText] = useState<string | number>(value);
  useEffect(() => { setText(value); }, [value]);
  return (
    <div className={classes.field}>
      <span className={classes.fieldLabel} id={`deal-${id}-l`}>
        {label}{term && <Info terms={term} size={14} />}{assumption && <span className={classes.chip}>assumption</span>}
      </span>
      <NumberInput
        aria-labelledby={`deal-${id}-l`} size="sm" value={text} min={min} max={max} step={step} decimalScale={decimals}
        suffix={suffix} prefix={prefix} thousandSeparator="," allowNegative={false} clampBehavior="strict" data-testid={`deal-${id}`}
        onChange={(v) => { setText(v); if (typeof v === 'number' && Number.isFinite(v)) onCommit(Math.min(max, Math.max(min, v))); }}
        onBlur={() => setText(value)}
      />
      {note && <p className={classes.fieldNote}>{note}</p>}
    </div>
  );
}

interface Props { p: DealParams; set: (patch: Partial<DealParams>) => void; reportYears: number | null; myStart: number }

export function Inputs({ p, set, reportYears, myStart }: Props) {
  /** A field bound to one numeric parameter, with its bounds from the address module. */
  const f = (k: NumKey, label: string, extra: Partial<NumProps> = {}) => (
    <Num
      id={k} label={label} value={p[k]} min={BOUNDS[k].min} max={BOUNDS[k].max}
      onCommit={(v) => set({ [k]: clampField(k, v) } as Partial<DealParams>)} {...extra}
    />
  );
  const F = FIN_FIELDS;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }} data-testid="deal-inputs">
      <div className={classes.fields}>
        <div className={`${classes.field} ${classes.wide}`} style={{ maxWidth: 360 }}>
          <LocationPicker value={p.loc} label="Node, hub or load zone" onChange={(c) => set({ loc: c })} />
        </div>
        <div className={classes.field}>
          <span className={classes.fieldLabel} id="deal-rd-l">Battery length</span>
          <div className={classes.pills} role="group" aria-labelledby="deal-rd-l">
            {DURATIONS.map((d) => (
              <button key={d} type="button" className={classes.pill} aria-pressed={p.rd === d} onClick={() => set({ rd: d })} data-testid={`deal-rd-${d}`}>{d} h</button>
            ))}
          </div>
        </div>
        <div className={classes.field}>
          <span className={classes.fieldLabel} id="deal-src-l">Merchant revenue</span>
          <div className={classes.pills} role="group" aria-labelledby="deal-src-l">
            {SOURCES.map((s) => (
              <button key={s} type="button" className={classes.pill} aria-pressed={p.src === s} onClick={() => set({ src: s })} data-testid={`deal-src-${s}`}>{SOURCE_LABEL[s]}</button>
            ))}
          </div>
          <p className={classes.fieldNote}>
            {p.src === 'range' ? `Resampled past years at this node${reportYears ? `, from ${reportYears} years of prices` : ''}.` : 'One yearly figure of your own, used for all three cases.'}
          </p>
        </div>
        {p.src === 'my' && (
          <Num
            id="rv" label="Your yearly revenue" value={p.rv ?? myStart} min={MY_REVENUE.min} max={MY_REVENUE.max} step={MY_REVENUE.step} prefix="$" suffix="/kW-yr"
            onCommit={(v) => set({ rv: v })} note="Year one, before the yearly decline and fade below."
          />
        )}
      </div>

      <div className={classes.fields}>
        {f('ck', 'Energy cost, installed', { prefix: '$', suffix: '/kWh', step: 10, assumption: true, term: 'installed_cost', decimals: 0 })}
        {f('pk', 'Power cost', { prefix: '$', suffix: '/kW', step: 25, assumption: true, term: 'installed_cost', decimals: 0 })}
        {f('om', 'Fixed O&M', { prefix: '$', suffix: '/kW-yr', assumption: true, term: 'fixed_om', decimals: 0 })}
        {f('life', 'Project life', { suffix: ' years', term: 'project_life', decimals: 0 })}
      </div>

      <details className={classes.more}>
        <summary>Financing terms</summary>
        <div className={classes.moreBody}>
          <div className={classes.fields}>
            {f('hc', 'Lender haircut on merchant P50', { suffix: '%', step: F.haircutPct.step, assumption: true, term: 'lender_haircut', decimals: 1 })}
            {f('dt', 'Coverage, tolled', { suffix: 'x', step: F.dscrTolled.step, term: 'dscr' })}
            {f('d5', 'Coverage, merchant P50', { suffix: 'x', step: F.dscrP50.step, assumption: true, term: 'dscr' })}
            {f('d9', 'Coverage, merchant P90', { suffix: 'x', step: F.dscrP90.step, assumption: true, term: 'dscr' })}
            {f('tn', 'Debt tenor', { suffix: ' years', step: F.tenor.step, assumption: true, decimals: 0 })}
            {f('br', 'Base rate (SOFR)', { suffix: '%', step: F.baseRatePct.step, assumption: true })}
            {f('st', 'Margin, tolled', { suffix: ' bps', step: F.spreadTolledBps.step, assumption: true, decimals: 0 })}
            {f('sm', 'Margin, merchant', { suffix: ' bps', step: F.spreadMerchantBps.step, assumption: true, decimals: 0 })}
            {f('itc', 'Investment tax credit', { suffix: '%', step: F.itcPct.step, assumption: true, term: 'itc', decimals: 1, note: 'Your input; no tax law is built in.' })}
            {f('dr', 'Equity discount rate', { suffix: '%', step: F.discountPct.step, assumption: true, term: 'discount_rate', decimals: 1 })}
            <div className={classes.field}>
              <span className={classes.fieldLabel} id="deal-sz-l">Merchant debt sized on<span className={classes.chip}>assumption</span></span>
              <div className={classes.pills} role="group" aria-labelledby="deal-sz-l">
                {SIZING.map((s) => (
                  <button key={s} type="button" className={classes.pill} aria-pressed={p.sz === s} onClick={() => set({ sz: s })} data-testid={`deal-sz-${s}`}>{SIZING_LABEL[s]}</button>
                ))}
              </div>
              <p className={classes.fieldNote}>Both tests: the loan is the smaller of the two, P50 after the haircut and the P90 cap.</p>
            </div>
          </div>
        </div>
      </details>

      <details className={classes.more}>
        <summary>Battery wear and revenue decline</summary>
        <div className={classes.moreBody}>
          <div className={classes.fields}>
            {f('fd', 'Capacity fade', { suffix: '%/yr', step: BOUNDS.fd.max / 40, assumption: true, term: 'augmentation', decimals: 1, note: 'Revenue falls in proportion; augmentation restores it.' })}
            {f('dc', 'Annual revenue decline', { suffix: '%/yr', step: 1, assumption: true, term: 'revenue_decline', decimals: 1 })}
            {f('ac', 'Augmentation cost', { prefix: '$', suffix: '/kWh', step: 5, assumption: true, term: 'augmentation', decimals: 0 })}
            {f('ay', 'Augmentation year', { step: 1, term: 'augmentation', decimals: 0, note: 'Zero means none.' })}
          </div>
        </div>
      </details>
    </div>
  );
}
