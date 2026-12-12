// "Data through <date>": the one line every data page shows. Pure helpers so the 45-day rule is testable.
import { fmtDate } from '../../data/format';

/** Data older than this many days gets a yellow note (docs/PLAN_RULES.md, rule 5). */
export const STALE_DAYS = 45;

const DAY = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface DataThroughView {
  /** "Data through Dec 10, 2026". */
  label: string;
  /** Whole days between the date and `now`. */
  ageDays: number;
  stale: boolean;
  /** Set when stale: "Prices stop 52 days ago. A refresh is due." */
  note: string | null;
}

/** Null for a missing or malformed date, so a page shows nothing rather than a wrong date. */
export function dataThroughView(date: string | null | undefined, now: Date = new Date()): DataThroughView | null {
  if (!date || !DATE.test(date)) return null;
  const t = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  const ageDays = Math.max(0, Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - t) / DAY));
  const stale = ageDays > STALE_DAYS;
  return {
    label: `Data through ${fmtDate(date)}`,
    ageDays,
    stale,
    note: stale ? `The newest prices are ${ageDays} days old. A refresh is due.` : null,
  };
}
