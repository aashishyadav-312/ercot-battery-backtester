import { useMemo, useState } from 'react';
import { num, pct, yearLabel } from '../../data/format';
import type { HomeModel } from '../../data/home';
import type { IndexRun } from '../../data/types';
import { TERMS } from '../../copy/terms';
import base from '../../pages/Home.module.css';
import { hubRanking, rankingDurations, rankingYears, type RankStrategy } from './model';
import classes from './Home6.module.css';

/**
 * The hub table with three switches: year, battery length and plan (perfect foresight or day-ahead). Clicking a row opens Studio at
 * that hub with the same year, length and plan. The first view is the page's own scenario.
 */
export function HubRanking({ m, index }: { m: HomeModel; index: IndexRun[] }) {
  const years = useMemo(() => rankingYears(index, m.durationH, m.deg), [index, m.durationH, m.deg]);
  const [year, setYear] = useState(m.year);
  const [dur, setDur] = useState(m.durationH);
  const [plan, setPlan] = useState<RankStrategy>('pf');
  const durations = useMemo(() => rankingDurations(index, year, m.deg), [index, year, m.deg]);
  // A year with no run at the chosen length falls back to the page's length.
  const shownDur = durations.includes(dur) ? dur : durations.includes(m.durationH) ? m.durationH : durations[0] ?? dur;
  const rows = useMemo(() => hubRanking(index, year, shownDur, m.deg, plan, Math.round(m.rte * 100)), [index, year, shownDur, m.deg, m.rte, plan]);
  const max = Math.max(1e-9, ...rows.map((r) => (Number.isFinite(r.value) ? r.value : 0)));
  const partial = index.some((r) => r.year === year && r.annualized);
  const planWord = plan === 'pf' ? TERMS.perfectForesight.label : TERMS.dayAheadPlan.label;

  return (
    <article className={base.card} data-testid="ranking">
      <h3 className={base.cardTitle}>Hub revenue, ranked</h3>
      <p className={base.meta} data-testid="ranking-meta">{yearLabel(year)} · {shownDur}-hour battery · ${m.deg}/MWh degradation · {planWord} · {TERMS.revenueUnit.label}</p>
      <p className={base.look}>Click a hub to open it in Battery. {TERMS.captureRate.label} is how much of the perfect-foresight revenue a day-ahead plan keeps.</p>
      <div className={classes.pills}>
        <div role="group" aria-label="Year" className={classes.pillGroup}>
          {years.map((y) => <button key={y} type="button" className={classes.pill} aria-pressed={y === year} onClick={() => setYear(y)}>{yearLabel(y)}</button>)}
        </div>
        <div role="group" aria-label="Battery length" className={classes.pillGroup}>
          {durations.map((h) => <button key={h} type="button" className={classes.pill} aria-pressed={h === shownDur} onClick={() => setDur(h)}>{h} h</button>)}
        </div>
        <div role="group" aria-label="Plan" className={classes.pillGroup}>
          <button type="button" className={classes.pill} aria-pressed={plan === 'pf'} onClick={() => setPlan('pf')}>Perfect foresight</button>
          <button type="button" className={classes.pill} aria-pressed={plan === 'da'} onClick={() => setPlan('da')}>Day-ahead plan</button>
        </div>
      </div>
      <div className={base.tableBox} tabIndex={0} role="region" aria-label="Hub revenue table, scrolls sideways when it does not fit">
        <table className={base.table}>
          <thead>
            <tr><th scope="col">{TERMS.hub.label}</th><th scope="col" className={base.num}>{planWord}</th><th scope="col" className={base.num}>{TERMS.captureRate.label}</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.code} className={classes.clickRow} data-first={i === 0 || undefined} data-testid={`hub-${r.code}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) window.location.hash = r.href; }}>
                <th scope="row" className={base.mono}><a className={classes.rowLink} href={r.href}>{r.code}</a></th>
                <td className={base.num}>
                  <span className={base.pfCell}>
                    <span className={base.miniTrack} aria-hidden="true"><span className={base.miniFill} style={{ width: `${(Number.isFinite(r.value) ? r.value / max : 0) * 100}%` }} /></span>
                    {num(Number.isFinite(r.value) ? r.value : null, 1)}
                  </span>
                </td>
                <td className={base.num} data-kept>{pct(r.kept)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={base.small}>
        Ranked by {planWord.toLowerCase()} revenue. {TERMS.captureRate.definition} Detailed hub runs.
        {partial && <> {yearLabel(year)} covers part of the year; its revenue is scaled up to 365 days.</>}
      </p>
    </article>
  );
}
