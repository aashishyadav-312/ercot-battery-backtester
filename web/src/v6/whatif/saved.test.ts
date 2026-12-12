import { describe, expect, it } from 'vitest';
import { SAVED_KEY, SAVED_MAX, autoName, loadSaved } from './saved';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, m };
};
const one = { id: 'a', name: 'n', query: 'loc=HB_WEST', savedAt: '2026-01-01T00:00:00Z' };

describe('what is left of the v6 saved scenarios (v9 moved them to the watchlist)', () => {
  it('names a run from its own query', () => {
    expect(autoName('loc=HB_WEST&year=2025&from=2025-01-01&dur=2')).toContain('2025 · 2 h');
    expect(autoName('loc=HB_WEST&from=2025-01-01&dur=2&ws=70&wd=5')).toContain('spreads 70%, 5 best days out');
    expect(autoName('loc=MY_PRICES&from=2025-01-01&dur=1')).toContain('My prices');
  });

  it('reads the old key, ignores damage and survives storage that throws', () => {
    const mem = memory();
    mem.m.set(SAVED_KEY, JSON.stringify([{ id: 1 }, one]));
    expect(loadSaved(mem)).toEqual([one]);
    mem.m.set(SAVED_KEY, '{not json');
    expect(loadSaved(mem)).toEqual([]);
    mem.m.set(SAVED_KEY, JSON.stringify(Array.from({ length: SAVED_MAX + 3 }, () => one)));
    expect(loadSaved(mem)).toHaveLength(SAVED_MAX);
    expect(loadSaved({ getItem: () => { throw new Error('blocked'); } })).toEqual([]);
  });
});
