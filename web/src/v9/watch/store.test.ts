import { describe, expect, it } from 'vitest';
import { MAX_ASSETS, MAX_NODES, MAX_RUNS, WATCH_KEY, add, addRun, has, isEmpty, loadWatch, merge, parseWatch, remove, removeRun, renameRun, storeWatch, watchCount } from './store';

const mem = (initial?: string) => {
  const data = new Map<string, string>(initial === undefined ? [] : [[WATCH_KEY, initial]]);
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};
const empty = { nodes: [], assets: [], runs: [] };

describe('parseWatch', () => {
  it('keeps valid codes once each, drops junk and caps the lists', () => {
    const many = Array.from({ length: 80 }, (_, i) => `N${i}`);
    const s = parseWatch({ nodes: ['A_RN', 'A_RN', 'bad code', 5, ...many], assets: ['X1', '../etc'], runs: [{ name: 'a', query: 'loc=HB_WEST', saved: '2026-12-12T00:00:00Z' }, { name: 3 }] });
    expect(s.nodes).toHaveLength(MAX_NODES);
    expect(s.nodes.slice(0, 2)).toEqual(['A_RN', 'N0']);
    expect(s.assets).toEqual(['X1']);
    expect(s.runs).toHaveLength(1);
  });
  it('gives an empty list for anything that is not an object', () => {
    for (const v of [null, 'x', 4, [], undefined]) expect(parseWatch(v)).toEqual(empty);
  });
});

describe('storage', () => {
  it('round-trips through a store', () => {
    const m = mem();
    expect(storeWatch({ nodes: ['A_RN'], assets: ['X1'], runs: [] }, m)).toBe(true);
    expect(loadWatch(m)).toEqual({ nodes: ['A_RN'], assets: ['X1'], runs: [] });
  });
  it('survives a store that throws or holds bad JSON', () => {
    const boom = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); } };
    expect(loadWatch(boom)).toEqual(empty);
    expect(storeWatch({ nodes: ['A'], assets: [], runs: [] }, boom)).toBe(false);
    expect(storeWatch({ nodes: ['A'], assets: [], runs: [] }, undefined)).toBe(false);
    expect(loadWatch(mem('{not json'))).toEqual(empty);
  });
});

describe('updates', () => {
  it('adds newest first, once, and refuses a bad code or a full list', () => {
    let s = add(empty, 'node', 'A_RN')!;
    s = add(s, 'node', 'B_RN')!;
    expect(s.nodes).toEqual(['B_RN', 'A_RN']);
    expect(add(s, 'node', 'A_RN')).toBe(s);
    expect(add(s, 'node', 'no spaces')).toBeNull();
    const full = { ...empty, nodes: Array.from({ length: MAX_NODES }, (_, i) => `N${i}`), assets: Array.from({ length: MAX_ASSETS }, (_, i) => `A${i}`) };
    expect(add(full, 'node', 'NEW')).toBeNull();
    expect(add(full, 'asset', 'NEW')).toBeNull();
    expect(add(full, 'node', 'N3')).toBe(full);
  });
  it('removes and reports has', () => {
    const s = add(empty, 'asset', 'X1')!;
    expect(has(s, 'asset', 'X1')).toBe(true);
    expect(has(s, 'node', 'X1')).toBe(false);
    expect(remove(s, 'asset', 'X1').assets).toEqual([]);
    expect(remove(s, 'node', 'X1')).toBe(s);
  });
  it('counts nodes and batteries together and knows when it is empty', () => {
    expect(isEmpty(empty)).toBe(true);
    expect(watchCount({ nodes: ['A', 'B'], assets: ['X'], runs: [] })).toBe(3);
    expect(isEmpty({ ...empty, runs: [{ name: 'a', query: 'q', saved: 's' }] })).toBe(false);
  });
  it('keeps one run per query, newest first, at most MAX_RUNS; renames and removes', () => {
    let s = empty as ReturnType<typeof parseWatch>;
    for (let i = 0; i < MAX_RUNS + 3; i++) s = addRun(s, { name: `r${i}`, query: `loc=${i}` }, new Date(2026, 0, 1, 0, 0, i));
    expect(s.runs).toHaveLength(MAX_RUNS);
    expect(s.runs[0].name).toBe(`r${MAX_RUNS + 2}`);
    s = addRun(s, { name: 'again', query: 'loc=5' }, new Date(2026, 5, 1));
    expect(s.runs.filter((r) => r.query === 'loc=5')).toHaveLength(1);
    expect(s.runs[0].name).toBe('again');
    const id = s.runs[0].saved;
    expect(renameRun(s, id, '  New name ').runs[0].name).toBe('New name');
    expect(renameRun(s, id, '   ')).toBe(s);
    expect(removeRun(s, id).runs.some((r) => r.query === 'loc=5')).toBe(false);
  });
  it('merges new codes after the ones already there, within the caps', () => {
    const s = merge({ nodes: ['A'], assets: [], runs: [] }, { nodes: ['A', 'B'], assets: ['X'] });
    expect(s.nodes).toEqual(['A', 'B']);
    expect(s.assets).toEqual(['X']);
    const big = merge(empty, { nodes: Array.from({ length: 70 }, (_, i) => `N${i}`), assets: [] });
    expect(big.nodes).toHaveLength(MAX_NODES);
  });
});
