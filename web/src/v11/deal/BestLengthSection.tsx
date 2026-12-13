// Best length (moved here from Economics, v11 Step 2). The same place run at seven battery lengths on the solver pool, each costed with
// the Deal form. It starts only when asked: it solves seven runs, and the Deal numbers above do not need them.
import { useMemo, useState } from 'react';
import { Button } from '@mantine/core';
import { initialForm } from '../../data/studio';
import { locFull } from '../../data/site';
import { parseForm, toParams } from '../../custom/params';
import { TERMS } from '../../copy/terms';
import { useApp } from '../../state';
import { useHashQuery } from '../../v6/scenario/useScenario';
import { parseWhatIf } from '../../v6/solve/whatif';
import { BestLength } from '../../v6/sizing/BestLength';
import { SIZING_DURATIONS } from '../../v6/sizing/config';
import { SOLVE_POWER_MW, useCoverage, useRuns } from '../../v6/sizing/runs';
import { bestLength, lengthRows } from '../../v6/sizing/sizing';
import { whatIfNote } from '../../v6/sizing/text';
import type { Assumptions } from '../../data/economics';
import { DURATIONS, EVENTS, type Dur } from './config';
import type { DealParams } from './address';
import classes from './Deal.module.css';

function count(path: string): void {
  try { (window as unknown as { goatcounter?: { count: (o: object) => void } }).goatcounter?.count({ path, title: path, event: true }); } catch { /* blocked */ }
}

function Run({ p, set, assumptions }: { p: DealParams; set: (patch: Partial<DealParams>) => void; assumptions: Assumptions }) {
  const { index } = useApp();
  const query = useHashQuery();
  const coverage = useCoverage();
  const ready = !!coverage && !!index;
  // The place is the address's `loc`; the year comes from the run list, as on Battery > Run.
  const scenario = useMemo(() => (ready ? initialForm(query, coverage!, index!) : parseForm(query, [])), [query, coverage, index, ready]);
  const whatIf = useMemo(() => parseWhatIf(query), [query]);
  const list = useMemo(() => (ready ? SIZING_DURATIONS.map((d) => toParams({ ...scenario, location: p.loc, powerMw: SOLVE_POWER_MW, durationH: d })) : null), [ready, scenario, p.loc]);
  const batch = useRuns(list, whatIf);
  const rows = useMemo(() => lengthRows(SIZING_DURATIONS.map((d, i) => ({ durationH: d, revenue: batch.results[i] })), assumptions), [batch.results, assumptions]);
  const best = bestLength(rows);
  const name = TERMS.perfectForesight.label;
  return (
    <BestLength
      rows={rows} best={best} batch={batch} currentDurationH={p.rd}
      canUse={(d) => (DURATIONS as readonly number[]).includes(d)}
      onUse={(d) => set({ rd: d as Dur })}
      costPerKwh={p.ck} powerCostPerKw={p.pk} onCost={(v) => set({ ck: v })} onPower={(v) => set({ pk: v })}
      revenueName={name} scenario={`${locFull(p.loc)}, ${name.toLowerCase()}`} whatIfNote={whatIfNote(whatIf) ?? undefined}
    />
  );
}

export function BestLengthSection({ p, set, assumptions }: { p: DealParams; set: (patch: Partial<DealParams>) => void; assumptions: Assumptions }) {
  const [on, setOn] = useState(false);
  return (
    <section className={classes.card} aria-label="Best length" data-testid="deal-best">
      {on ? <Run p={p} set={set} assumptions={assumptions} /> : (
        <>
          <div className={classes.sectionHead}>
            <h2 className={classes.h2}>Best length</h2>
            <p className={classes.sub}>
              Which battery length earns the most for its cost? This solves the place at seven lengths on your own machine using one past year with perfect foresight, a ceiling and not a range, then costs each with the inputs above. It takes a moment, so it starts when you ask.
            </p>
          </div>
          <div className={classes.noPrint}>
            <Button variant="default" radius="xl" size="md" onClick={() => { count(EVENTS.bestLength); setOn(true); }} data-testid="deal-best-run">Solve the seven lengths</Button>
          </div>
        </>
      )}
    </section>
  );
}
