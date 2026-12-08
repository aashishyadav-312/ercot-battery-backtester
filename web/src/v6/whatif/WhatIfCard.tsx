// The "What if" card under the Studio inputs (v6 Step 8): two controls that stress past prices in ways a visitor can explain.
// Spread scale: each day's prices move toward or away from that day's mean. Best days removed: the n best days earn nothing.
import { WHATIF_LIMITS, isBaseWhatIf, type WhatIf } from '../solve/whatif';
import { Num } from '../studio/parts';
import classes from '../../pages/Studio.module.css';
import mine from './WhatIf.module.css';

interface Props {
  whatIf: WhatIf;
  onChange: (w: WhatIf) => void;
}

const L = WHATIF_LIMITS;

export function WhatIfCard({ whatIf, onChange }: Props) {
  const pctNow = Math.round(whatIf.spreadScale * 100);
  const active = !isBaseWhatIf(whatIf);
  const setSpread = (p: number) => onChange({ ...whatIf, spreadScale: Math.min(L.spreadPct.max, Math.max(L.spreadPct.min, Math.round(p))) / 100 });
  const setDrop = (n: number) => onChange({ ...whatIf, dropTopDays: Math.min(L.dropDays.max, Math.max(L.dropDays.min, Math.round(n))) });
  return (
    <div className={mine.block} role="group" aria-labelledby="whatif-title" data-testid="whatif-card" data-active={active || undefined}>
      <div className={classes.inputsHead}>
        <h2 id="whatif-title" className={classes.cardTitle}>What if</h2>
        {active && <button type="button" className={classes.quiet} onClick={() => onChange({ spreadScale: 1, dropTopDays: 0 })} data-testid="whatif-reset">Reset</button>}
      </div>
      <p className={classes.hint}>Stress the past prices, then see what changes. Both are what-ifs on prices that already happened, not a forecast.</p>

      <div className={classes.field}>
        <Num
          label="Daily price spreads (%)" value={pctNow} onChange={setSpread} lim={L.spreadPct} step={5} suffix="%" testId="whatif-spread"
          hint="Each day's prices are pulled toward that day's average (below 100%) or pushed away from it (above 100%). 100% is the real prices."
        />
        <input
          type="range" className={classes.range} min={L.spreadPct.min} max={L.spreadPct.max} step={5} value={pctNow}
          onChange={(e) => setSpread(Number(e.currentTarget.value))} aria-label="Daily price spreads, slider" data-testid="whatif-spread-slider"
        />
      </div>

      <div className={classes.field}>
        <Num
          label="Remove the best days" value={whatIf.dropTopDays} onChange={setDrop} lim={L.dropDays} step={1} suffix=" days" testId="whatif-drop"
          hint="The days that paid most (with perfect foresight) earn nothing, in both strategies. Spikes you could not count on never happen."
        />
        <input
          type="range" className={classes.range} min={L.dropDays.min} max={L.dropDays.max} step={1} value={whatIf.dropTopDays}
          onChange={(e) => setDrop(Number(e.currentTarget.value))} aria-label="Remove the best days, slider" data-testid="whatif-drop-slider"
        />
      </div>
    </div>
  );
}
