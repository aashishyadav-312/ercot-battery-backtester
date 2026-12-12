// The verdict: annual cost per MW of firm compute covered, for a battery, on-site generators and waiting for the grid. The cheapest
// is named in one sentence, with the one input that would change the answer most.
import { useMemo } from 'react';
import { num, usd } from '../../data/format';
import { OPTION_LABEL, swings, verdict, type OptionKey, type VerdictInputs } from '../sizing';
import { SWING_PCT, WAIT_NOTE } from './config';
import classes from './LargeLoad.module.css';

const label = (k: OptionKey) => OPTION_LABEL[k];

export function Verdict({ inputs, waitMonths, locLabel, rf }: { inputs: VerdictInputs; waitMonths: number; locLabel: string; rf: number }) {
  const v = useMemo(() => verdict(inputs), [inputs]);
  const top = useMemo(() => swings(inputs, SWING_PCT / 100)[0], [inputs]);
  const max = Math.max(v.costs.battery, v.costs.generators, 1);
  const order: OptionKey[] = ['battery', 'generators', 'wait'];
  if (!Number.isFinite(v.gap)) return null;
  const best = v.cheapest;
  const headline =
    best === 'wait'
      ? `Waiting for the grid is the cheapest answer here: ${usd(v.costs.wait, 0)} per MW of firm compute for a ${num(waitMonths)}-month wait.`
      : `${label(best)} is the cheapest way to cover this load: ${usd(v.costs[best], 0)} per MW of firm compute a year.`;
  const second = `Next cheapest is ${label(v.next).toLowerCase()}, ${usd(v.gap, 0)} per MW more${best === 'wait' || v.next === 'wait' ? '' : ' a year'}. This uses ${locLabel}'s past prices and a ${rf}% reserve floor.`;
  const swing = top
    ? `The input that would change the answer most is ${top.label.toLowerCase()}: moving it ${SWING_PCT}% either way shifts the gap by ${usd(top.swing, 0)} per MW${top.flips ? ` and ${top.cheapestLow !== best ? label(top.cheapestLow) : label(top.cheapestHigh)} would win` : ''}.`
    : '';
  return (
    <div className={classes.verdict} data-testid="verdict" data-cheapest={best}>
      <p className={classes.headline} data-testid="verdict-headline">{headline}</p>
      <p className={classes.second} data-testid="verdict-second">{second}</p>
      <div className={classes.bars} role="list" aria-label="Cost per MW of firm compute covered">
        {order.map((k) => (
          <div key={k} className={classes.barRow} role="listitem" data-testid={`bar-${k}`} data-once={k === 'wait' || undefined}>
            <span className={classes.barName}>{k === 'wait' ? 'Wait for the grid' : label(k)}</span>
            <span className={classes.barTrack}><span className={classes.barFill} style={{ ['--w' as string]: k === 'wait' ? '100%' : `${Math.max(2, Math.round((Math.max(0, v.costs[k]) / max) * 100))}%` }} data-best={k === best || undefined} data-once={k === 'wait' || undefined} /></span>
            <span className={classes.barValue}>{usd(v.costs[k], 0)}<small>{k === 'wait' ? 'one-off total per MW, own scale' : 'per MW a year'}</small></span>
          </div>
        ))}
      </div>
      {swing && <p className={classes.second} data-testid="verdict-swing">{swing}</p>}
      <p className={classes.note}>{WAIT_NOTE}</p>
      <p className={classes.note} data-testid="verdict-bridge">A battery bridges hours, not months. If the grid is months away, generators or the grid itself carry the load; the battery rides through the peaks and the hours of curtailment.</p>
    </div>
  );
}
