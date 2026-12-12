// "This week" on Home: up to three lines read from digest/latest.json (v9 Step 1), each one linking to the watchlist.
// Pure functions, written to tolerate a digest that lacks a part: a missing part is a missing line, never an error.
import { usd } from '../../data/format';

export interface WeekLine {
  key: 'movers' | 'queue' | 'fleet';
  /** Short label on the left ("Biggest mover"). */
  label: string;
  text: string;
}
export interface ThisWeek {
  /** "Dec 1 to Dec 7", or null when the digest has no week. */
  week: string | null;
  lines: WeekLine[];
}

const rec = (x: unknown): Record<string, unknown> | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const str = (x: unknown): string | null => (typeof x === 'string' && x.trim() ? x.trim() : null);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

const shortDate = (iso: unknown) => {
  const m = typeof iso === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : null;
};

/** One brief item as a phrase: a string as it is, an object as "name, 100 MW, Pecos". */
export function itemText(x: unknown): string | null {
  const s = str(x);
  if (s) return s;
  const o = rec(x);
  if (!o) return null;
  const free = str(o.text) ?? str(o.label);
  if (free) return free;
  const name = str(o.name) ?? str(o.code);
  if (!name) return null;
  const mw = num(o.mw);
  return [name, mw != null ? `${Math.round(mw)} MW` : null, str(o.county)].filter(Boolean).join(', ');
}

/** The first of the movers: the node whose 2 h daily spread moved most against the four weeks before. */
function moverLine(brief: Record<string, unknown> | null): WeekLine | null {
  const first = rec(arr(brief?.movers)[0]);
  const code = str(first?.code);
  const change = num(first?.change);
  if (!code || change == null || change === 0) return null;
  const dir = change > 0 ? 'up' : 'down';
  return { key: 'movers', label: 'Biggest mover', text: `${code}: its 2 h daily spread is ${dir} ${usd(Math.abs(change), 2)} per MWh on the four weeks before.` };
}

function listLine(key: 'queue' | 'fleet', label: string, lead: string, items: unknown[]): WeekLine | null {
  const texts = items.map(itemText).filter((t): t is string => !!t);
  if (!texts.length) return null;
  const more = texts.length > 1 ? `, and ${texts.length - 1} more` : '';
  return { key, label, text: `${lead}${texts[0]}${more}.` };
}

/** The lines of the digest, at most three, in a fixed order: movers, queue, fleet. Anything that is not the digest's shape gives no lines. */
export function thisWeek(digest: unknown): ThisWeek {
  const d = rec(digest);
  const brief = rec(d?.brief);
  const week = rec(d?.week);
  const from = shortDate(week?.from);
  const to = shortDate(week?.to);
  const fleet = brief?.fleet !== undefined ? arr(brief.fleet) : arr(rec(d?.fleetLatest)?.top);
  const lines = [
    moverLine(brief),
    listLine('queue', 'New in the queue', '', arr(brief?.queue)),
    listLine('fleet', 'Fleet leaders', 'Top earner last month: ', fleet),
  ].filter((l): l is WeekLine => !!l);
  return { week: from && to ? `${from} to ${to}` : null, lines };
}
