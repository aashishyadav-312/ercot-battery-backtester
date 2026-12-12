// One-time (and repeatable) move of the v6 saved scenarios (`chargeline.v6.saved`) into the watchlist's `runs`. The Battery page's
// Saved menu keeps writing to the old key until Step 4 removes it, so this runs every time the watchlist opens: anything found under
// the old key is added (a run with the same query is kept once), then the old key is cleared so a run deleted here does not come back.
import { loadSaved, SAVED_KEY, type Saved } from '../../v6/whatif/saved';
import { MAX_RUNS, type WatchRun, type WatchState } from './store';

/** The old entries as runs, newest first. */
export const savedToRuns = (saved: Saved[]): WatchRun[] => saved.map((s) => ({ name: s.name, query: s.query, saved: s.savedAt }));

/** The state with the old runs added after the ones it has. Same state when there is nothing new. */
export function withMigratedRuns(s: WatchState, saved: Saved[]): WatchState {
  const known = new Set(s.runs.map((r) => r.query));
  const extra = savedToRuns(saved).filter((r, i, all) => !known.has(r.query) && all.findIndex((x) => x.query === r.query) === i);
  if (!extra.length) return s;
  const runs = [...s.runs, ...extra].sort((a, b) => (a.saved < b.saved ? 1 : -1)).slice(0, MAX_RUNS);
  return { ...s, runs };
}

/** Reads the old key. Never throws. */
export function readOldSaved(storage?: Pick<Storage, 'getItem'>): Saved[] {
  try { return loadSaved(storage ?? window.localStorage); } catch { return []; }
}

/** Removes the old key once its entries are in the watchlist. */
export function clearOldSaved(storage?: Pick<Storage, 'removeItem'>): void {
  try { (storage ?? window.localStorage).removeItem(SAVED_KEY); } catch { /* blocked */ }
}
