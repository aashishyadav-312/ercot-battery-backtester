// Saved scenarios of v6 (Step 8). Since v9 they live in the watchlist (`web/src/v9/watch/store.ts`, `runs`); what is left here is the
// automatic name of a run and the reader of the old key (`chargeline.v6.saved`), which the watchlist's one-time migration (v9/watch/migrate.ts) moves over.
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
