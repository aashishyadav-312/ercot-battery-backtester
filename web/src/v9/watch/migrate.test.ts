// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { SAVED_KEY } from '../../v6/whatif/saved';
import { clearOldSaved, readOldSaved, savedToRuns, withMigratedRuns } from './migrate';
import { MAX_RUNS } from './store';

const old = (n: number, base = 0) => Array.from({ length: n }, (_, i) => ({ id: `${i}`, name: `HB_WEST · 2025 · ${i} h`, query: `loc=HB_WEST&dur=${base + i + 1}`, savedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, base + i)).toISOString() }));

describe('migration of the v6 saved scenarios', () => {
  it('turns saved entries into runs', () => {
    expect(savedToRuns(old(1))[0]).toEqual({ name: 'HB_WEST · 2025 · 0 h', query: 'loc=HB_WEST&dur=1', saved: '2026-01-01T00:00:00.000Z' });
  });
  it('adds only queries it does not have, newest first, within the cap', () => {
    const have = { nodes: [], assets: [], runs: [{ name: 'mine', query: 'loc=HB_WEST&dur=2', saved: '2026-06-01T00:00:00.000Z' }] };
    const next = withMigratedRuns(have, old(3));
    expect(next.runs.map((r) => r.query)).toEqual(['loc=HB_WEST&dur=2', 'loc=HB_WEST&dur=3', 'loc=HB_WEST&dur=1']);
    expect(next.runs[0].name).toBe('mine');
    expect(withMigratedRuns({ nodes: [], assets: [], runs: [] }, old(MAX_RUNS + 5)).runs).toHaveLength(MAX_RUNS);
  });
  it('returns the same state when there is nothing new', () => {
    const have = withMigratedRuns({ nodes: ['A'], assets: [], runs: [] }, old(2));
    expect(withMigratedRuns(have, old(2))).toBe(have);
    expect(withMigratedRuns(have, [])).toBe(have);
  });
  it('reads and clears the old key in the browser store', () => {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(old(2)));
    expect(readOldSaved()).toHaveLength(2);
    clearOldSaved();
    expect(window.localStorage.getItem(SAVED_KEY)).toBeNull();
    expect(readOldSaved()).toEqual([]);
  });
});
