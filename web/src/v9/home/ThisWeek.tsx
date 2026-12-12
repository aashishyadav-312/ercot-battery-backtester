// "This week" on Home (v9 Step 4): three lines from the Monday digest, each opening the watchlist. Shows nothing until the digest exists.
import { useMemo } from 'react';
import { useLive } from '../../v7/data/live';
import { thisWeek } from './thisWeek';
import classes from './ThisWeek.module.css';

export function ThisWeek() {
  const digest = useLive<unknown>('digest/latest.json');
  const week = useMemo(() => thisWeek(digest.data), [digest.data]);
  if (!week.lines.length) return null;
  return (
    <section className={classes.wrap} aria-labelledby="this-week" data-testid="this-week"><div className={classes.card}>
      <div className={classes.head}>
        <div>
          <p className={classes.label}>This week</p>
          <h2 id="this-week" className={classes.title}>What changed in ERCOT storage</h2>
        </div>
        {week.week && <p className={classes.sub}>{week.week}</p>}
      </div>
      <ul className={classes.list}>
        {week.lines.map((l) => (
          <li key={l.key}>
            <a className={classes.row} href="#/watch" data-testid={`week-${l.key}`}>
              <span className={classes.rowLabel}>{l.label}</span>
              <span className={classes.rowText}>{l.text}</span>
              <span className={classes.go} aria-hidden="true">›</span>
            </a>
          </li>
        ))}
      </ul>
      <a className={classes.more} href="#/watch">Watch your own nodes and batteries <span aria-hidden="true">→</span></a>
    </div></section>
  );
}
