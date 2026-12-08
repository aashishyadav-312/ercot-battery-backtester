// Saved scenarios (v6 Step 8): the current address query under an automatic name, in localStorage. Every access is in try/catch,
// because storage can be off (private windows, blocked cookies). At most SAVED_MAX are kept; saving a 21st drops the oldest.
import { locName } from '../../data/site';
import { OWN_CODE, OWN_LABEL } from '../prices/own';

export const SAVED_KEY = 'chargeline.v6.saved';
export const SAVED_MAX = 20;

export interface Saved {
  id: string;
  name: string;
  /** The scenario query, as it was in the address. */
  query: string;
  savedAt: string;
}

export function loadSaved(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): Saved[] {
  try {
    const raw = storage?.getItem(SAVED_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list)
      ? list.filter((s): s is Saved => !!s && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.query === 'string').slice(0, SAVED_MAX)
      : [];
  } catch {
    return [];
  }
}

function safeStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** "HB_WEST · 2025 · 2 h", plus "· what-if" when a what-if is on. Built from the query itself, so it never drifts from what is saved. */
export function autoName(query: string): string {
  const q = new URLSearchParams(query);
  const loc = q.get('loc') ?? 'HB_HOUSTON';
  const year = (q.get('from') ?? q.get('year') ?? '').slice(0, 4);
  const dur = q.get('dur');
  const parts = [loc === OWN_CODE ? OWN_LABEL : locName(loc), year, dur ? `${dur} h` : ''].filter(Boolean);
  const what = [q.get('ws') ? `spreads ${q.get('ws')}%` : '', q.get('wd') ? `${q.get('wd')} best days out` : ''].filter(Boolean).join(', ');
  return parts.join(' · ') + (what ? ` · ${what}` : '');
}

/** The list after saving: newest first, the same query is saved once (it moves to the top), at most SAVED_MAX. */
export function addSaved(list: Saved[], query: string, now = new Date()): Saved[] {
  const entry: Saved = { id: `${now.getTime()}-${Math.floor(Math.random() * 1e6)}`, name: autoName(query), query, savedAt: now.toISOString() };
  return [entry, ...list.filter((s) => s.query !== query)].slice(0, SAVED_MAX);
}

export const removeSaved = (list: Saved[], id: string): Saved[] => list.filter((s) => s.id !== id);

/** Write the list; false when storage refused it. */
export function storeSaved(list: Saved[], storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, SAVED_MAX)));
    return true;
  } catch {
    return false;
  }
}
