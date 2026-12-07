// Addresses the node card builds. The scenario in the address (battery size, efficiency, strategy, what-if) is kept; the node,
// the year and the duration of the Atlas file are put in.
import { MAX_COMPARE, compareQuery, hashQuery, parseCompare, scenarioHash, type CompareEntry } from '../scenario/scenario';
import type { Page } from '../../shell/route';

/** The scenario query in the address now, with this node, year and duration set (and `cmp` when given). */
function withNode(hash: string, code: string, year: number, durationH: number, extra: Record<string, string | null> = {}): string {
  const q = new URLSearchParams(hashQuery(hash));
  q.set('loc', code);
  q.set('year', String(year));
  q.set('dur', String(durationH));
  for (const k of ['from', 'to', 'date', 'b', 'lat', 'lon', 'mode', 'basis']) q.delete(k); // other pages' parameters and the site card's
  for (const [k, v] of Object.entries(extra)) { if (v == null) q.delete(k); else q.set(k, v); }
  return q.toString();
}

/** Where a node can be opened. `year` is the year the node has a price file for (see `priceYear`). */
export function nodeLink(page: 'studio' | 'day' | 'prices', hash: string, code: string, year: number, durationH: number): string {
  return scenarioHash(page as Page, withNode(hash, code, year, durationH));
}

/** The year to open a node at: the Atlas year when the node has a price file for it, else its latest year; null when it has none. */
export function priceYear(years: readonly number[] | undefined, atlasYear: number): number | null {
  if (!years?.length) return null;
  return years.includes(atlasYear) ? atlasYear : Math.max(...years);
}

/** Studio with the pinned nodes in `cmp`. The main scenario keeps the place in the address. */
export function compareLink(hash: string, pins: CompareEntry[]): string {
  const q = new URLSearchParams(hashQuery(hash));
  for (const k of ['lat', 'lon', 'mode', 'basis', 'cmp']) q.delete(k);
  q.set('cmp', compareQuery(pins));
  return scenarioHash('studio', q.toString());
}

// ------------------------------------------------------------ compare tray

/** Adds a pin unless it is already there or the tray is full (three). Returns the same list when nothing changes. */
export function addPin(pins: CompareEntry[], pin: CompareEntry): CompareEntry[] {
  if (pins.length >= MAX_COMPARE || pins.some((p) => p.location === pin.location && p.year === pin.year && p.durationH === pin.durationH)) return pins;
  return [...pins, pin];
}
export const removePin = (pins: CompareEntry[], code: string): CompareEntry[] => pins.filter((p) => p.location !== code);

/** The tray starts from `cmp` in the address, so a link back from Studio shows the same pins. */
export const pinsFromHash = (hash: string): CompareEntry[] => parseCompare(new URLSearchParams(hashQuery(hash)).get('cmp'));

/** The hash with `cmp` set to the pins, or removed when there are none. Every other parameter stays. */
export function withCmp(hash: string, pins: CompareEntry[]): string {
  const i = hash.indexOf('?');
  const path = i < 0 ? hash || '#/atlas' : hash.slice(0, i);
  const q = new URLSearchParams(i < 0 ? '' : hash.slice(i + 1));
  if (pins.length) q.set('cmp', compareQuery(pins)); else q.delete('cmp');
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
