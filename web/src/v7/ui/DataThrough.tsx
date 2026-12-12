// "Data through Dec 10, 2026", read from the shared data's meta.json (`through.prices`). Yellow when older than 45 days.
// `through` overrides the date (a page that knows its own data, or a test). With no date at all it renders nothing.
import { useMeta } from '../data/live';
import { dataThroughView } from './dataThrough';
import classes from './DataThrough.module.css';

export function DataThrough({ through, now, className }: { through?: string | null; now?: Date; className?: string }) {
  const meta = useMeta();
  const view = dataThroughView(through ?? meta?.through.prices, now);
  if (!view) return null;
  return (
    <span className={`${classes.chip}${className ? ` ${className}` : ''}`} data-testid="data-through" data-stale={view.stale || undefined}>
      <span className={classes.dot} aria-hidden="true" />
      {view.label}
      {view.note && <span className={classes.note} role="note"> · {view.note}</span>}
    </span>
  );
}
