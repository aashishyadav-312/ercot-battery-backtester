// Text for the watchlist rows. Pure, so the wording is testable.
import { MONTHS } from '../../data/format';
import { buildHash } from '../../shell/route';
import { parseCompare } from '../../v6/scenario/scenario';
import { latestYear } from '../../v7/config/latestYear';

export type Dir = 'up' | 'down' | 'flat' | 'none';
export const dirOf = (v: number | null, eps = 0.005): Dir => (v === null ? 'none' : v > eps ? 'up' : v < -eps ? 'down' : 'flat');

/** "+12%", "−8%", "0%" for a fraction (0.12 is +12%). */
export function signedPct(frac: number | null): string {
  if (frac === null) return '–';
  const p = Math.round(frac * 100);
  return p === 0 ? '0%' : `${p > 0 ? '+' : '−'}${Math.abs(p).toLocaleString('en-US')}%`;
}

/** "Up 4 points", "Down 1.5 points", "No change". Percentile points on the 0 to 100 scale. */
export function pointsText(moved: number | null): string {
  if (moved === null) return 'No change on file';
  if (Math.abs(moved) < 0.05) return 'No change';
  const n = Math.abs(moved);
  const s = n.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return `${moved > 0 ? 'Up' : 'Down'} ${s} ${n === 1 ? 'point' : 'points'}`;
}

const parse = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return { y, m, d }; };

/** "Dec 1 to Dec 7" (same year) or "Dec 29, 2025 to Jan 4, 2026". */
export function weekText(week: { from: string; to: string } | null): string | null {
  if (!week) return null;
  const a = parse(week.from), b = parse(week.to);
  const part = (x: typeof a, year: boolean) => `${MONTHS[x.m - 1]} ${x.d}${year ? `, ${x.y}` : ''}`;
  return a.y === b.y ? `${part(a, false)} to ${part(b, false)}` : `${part(a, true)} to ${part(b, true)}`;
}

/** "Dec 10" or "Dec 10, 2025" (with the year when it is not the current one in the data). */
export function shortDate(iso: string | null, withYear = false): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const x = parse(iso);
  return `${MONTHS[x.m - 1]} ${x.d}${withYear ? `, ${x.y}` : ''}`;
}

/** The most nodes the compare action takes: the first is the main run, the others the comparison (MAX_COMPARE is 3 others; the plan says up to three nodes). */
export const MAX_PICK = 3;

/** `#/battery?...&cmp=B:year:2,C:year:2` for the picked nodes: the first fills the Battery page, the rest are its comparison. 2 h, last year on file. */
export function compareHash(picked: string[], year = latestYear(), durationH = 2): string | null {
  if (picked.length < 2) return null;
  const [main, ...rest] = picked.slice(0, MAX_PICK);
  const base = buildHash('studio', { location: main, duration: durationH, year, deg: 10 });
  const cmp = rest.map((c) => `${c}:${year}:${durationH}`).join(',');
  return parseCompare(cmp).length ? `${base}&cmp=${cmp}` : base;
}

/** "Dec 12, 2026" from an ISO instant, in UTC. */
export function savedDate(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}
