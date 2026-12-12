// "Data through <end of the latest month>", plus why Fleet runs behind the prices: ERCOT posts a battery's day 60 days later.
// The 45-day rule (docs/PLAN_RULES.md, rule 5) starts after that lag, so a normal month is not flagged.
import { fmtDate } from '../../data/format';
import { dataThroughView } from '../../v7/ui/dataThrough';
import classes from '../../v7/ui/DataThrough.module.css';
import { DISCLOSURE_LAG_DAYS, STALE_AFTER_DAYS } from './config';
import { monthEnd } from './model';

export function FleetThrough({ latest, now }: { latest: string; now?: Date }) {
  const end = monthEnd(latest);
  const view = dataThroughView(end, now);
  if (!view) return null;
  const stale = view.ageDays > DISCLOSURE_LAG_DAYS + STALE_AFTER_DAYS;
  return (
    <span className={classes.chip} data-testid="fleet-through" data-stale={stale || undefined}>
      <span className={classes.dot} aria-hidden="true" />
      Data through {fmtDate(end)}
      <span className={classes.note}> · ERCOT posts a battery&apos;s day {DISCLOSURE_LAG_DAYS} days later</span>
      {stale && <span className={classes.note} role="note"> · A newer month should be out. A refresh is due.</span>}
    </span>
  );
}
