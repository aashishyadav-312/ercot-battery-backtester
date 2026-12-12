// The scenario in addresses. The scenario is the existing `CustomForm` (custom/params.ts) plus the what-if (`ws`, `wd`) and the
// compare list (`cmp`). This file turns whatever query is in the address into the full, normalised scenario query that tab and
// view links carry, so moving between Studio, Day and Markets keeps the battery and the place. Old links that carry only
// `loc`, `dur`, `year` and `deg` still parse: the rest fills in from the defaults.
import { formQuery, parseForm } from '../../custom/params';
import { parseWhatIf, whatIfQuery } from '../solve/whatif';
import { pathOf, type Page } from '../../shell/route';

/** Most scenarios that `cmp` can hold besides the main one. */
export const MAX_COMPARE = 3;

export interface CompareEntry { location: string; year: number; durationH: number }

/** `cmp=HB_WEST:2025:2,KEECHI_U1:2025:4`: up to three other scenarios. Entries that do not read are dropped. */
export function parseCompare(raw: string | null | undefined): CompareEntry[] {
  if (!raw) return [];
  const out: CompareEntry[] = [];
  for (const part of raw.split(',')) {
    const [location, y, d] = part.split(':');
    const year = Number(y);
    const durationH = Number(d);
    if (!location || !/^[A-Za-z0-9_.-]+$/.test(location) || !Number.isInteger(year) || year < 2000 || year > 2100 || !(durationH > 0) || durationH > 24) continue;
    out.push({ location, year, durationH });
    if (out.length === MAX_COMPARE) break;
  }
  return out;
}
export const compareQuery = (list: CompareEntry[]): string => list.slice(0, MAX_COMPARE).map((c) => `${c.location}:${c.year}:${c.durationH}`).join(',');

/** The full scenario query for whatever query is in the address: every `CustomForm` field, plus `ws`, `wd` and `cmp` when set. */
export function scenarioQuery(query: string): string {
  const q = new URLSearchParams(query);
  // No price coverage is passed, so a location that is not one of the built-in ten is kept (the picker offers every node).
  const form = parseForm(query, []);
  const out = new URLSearchParams(formQuery(form));
  for (const [k, v] of Object.entries(whatIfQuery(parseWhatIf(q)))) out.set(k, v);
  const cmp = compareQuery(parseCompare(q.get('cmp')));
  if (cmp) out.set('cmp', cmp);
  return out.toString();
}

/** `#/battery/day?<scenario>` for a page, from the query now in the address. */
export function scenarioHash(page: Page, query: string): string {
  return `#/${pathOf(page)}?${scenarioQuery(query)}`;
}

/** The query part of an address hash, without the "?". */
export function hashQuery(hash: string): string {
  const i = hash.indexOf('?');
  return i < 0 ? '' : hash.slice(i + 1);
}
