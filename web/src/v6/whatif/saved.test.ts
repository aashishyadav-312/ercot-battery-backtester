import { beforeEach, describe, expect, it } from 'vitest';
import { SAVED_KEY, SAVED_MAX, addSaved, autoName, loadSaved, removeSaved, storeSaved, type Saved } from './saved';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};
const q = (i: number) => `loc=HB_WEST&year=2025&from=2025-01-01&dur=${i}`;

describe('saved scenarios', () => {
  let list: Saved[];
  beforeEach(() => { list = []; });

  it('names a scenario from its own query', () => {
    expect(autoName('loc=HB_WEST&year=2025&from=2025-01-01&dur=2')).toContain('2025 · 2 h');
    expect(autoName('loc=HB_WEST&from=2025-01-01&dur=2&ws=70&wd=5')).toContain('spreads 70%, 5 best days out');
    expect(autoName('loc=MY_PRICES&from=2025-01-01&dur=1')).toContain('My prices');
  });

  it('caps the list at 20, newest first, dropping the oldest', () => {
    for (let i = 1; i <= SAVED_MAX + 5; i++) list = addSaved(list, q(i), new Date(2026, 0, i));
    expect(list).toHaveLength(SAVED_MAX);
    expect(list[0].query).toBe(q(SAVED_MAX + 5));
    expect(list.at(-1)!.query).toBe(q(6));
  });

  it('saves the same query once, moved to the top', () => {
    list = addSaved(addSaved(addSaved(list, q(1)), q(2)), q(1));
    expect(list.map((s) => s.query)).toEqual([q(1), q(2)]);
  });

  it('deletes one', () => {
    list = addSaved(addSaved(list, q(1)), q(2));
    expect(removeSaved(list, list[0].id).map((s) => s.query)).toEqual([q(1)]);
  });

  it('round-trips through storage, ignores damage, and survives storage that throws', () => {
    const mem = memory();
    list = addSaved(list, q(1));
    expect(storeSaved(list, mem)).toBe(true);
    expect(loadSaved(mem)).toEqual(list);
    mem.m.set(SAVED_KEY, '{not json');
    expect(loadSaved(mem)).toEqual([]);
    mem.m.set(SAVED_KEY, JSON.stringify([{ id: 1 }, list[0]]));
    expect(loadSaved(mem)).toEqual([list[0]]);
    expect(storeSaved(list, { setItem: () => { throw new Error('full'); } })).toBe(false);
    expect(loadSaved({ getItem: () => { throw new Error('blocked'); } })).toEqual([]);
  });
});
