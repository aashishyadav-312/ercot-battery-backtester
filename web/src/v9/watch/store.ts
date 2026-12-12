// The watchlist (v9 Step 2): the nodes and batteries a visitor keeps an eye on, plus the runs they saved, in this browser's localStorage.
// Pure functions (testable without a window) and one small shared store, so the header star, every Watch button and the watchlist page
// agree without a provider. Every storage access is in try/catch: storage can be off (private windows, blocked cookies), and the
// watchlist then lives for the visit only.
import { useCallback, useSyncExternalStore } from 'react';
import { count } from './count';

export const WATCH_KEY = 'chargeline-watch';
export const MAX_NODES = 50;
export const MAX_ASSETS = 50;
export const MAX_RUNS = 20;
/** A node code, a hub or a battery id: letters, digits and a few symbols, so it is safe in a file path and in an address. */
export const CODE_RE = /^[A-Za-z0-9_.-]{1,64}$/;

export interface WatchRun { name: string; query: string; saved: string }
export interface WatchState { nodes: string[]; assets: string[]; runs: WatchRun[] }
export type WatchKind = 'node' | 'asset';

export const EMPTY: WatchState = { nodes: [], assets: [], runs: [] };
export const isEmpty = (s: WatchState): boolean => !s.nodes.length && !s.assets.length && !s.runs.length;

const LIMIT: Record<WatchKind, number> = { node: MAX_NODES, asset: MAX_ASSETS };
const field = (k: WatchKind): 'nodes' | 'assets' => (k === 'node' ? 'nodes' : 'assets');

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const codes = (v: unknown, max: number): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((c): c is string => typeof c === 'string' && CODE_RE.test(c)))].slice(0, max) : [];

/** Reads what is stored; anything that is not the expected shape is dropped, never thrown on. */
export function parseWatch(raw: unknown): WatchState {
  if (!isObj(raw)) return { nodes: [], assets: [], runs: [] };
  const runs = Array.isArray(raw.runs)
    ? raw.runs
        .filter((r): r is WatchRun => isObj(r) && typeof r.name === 'string' && typeof r.query === 'string' && typeof r.saved === 'string')
        .map((r) => ({ name: r.name.slice(0, 120), query: r.query.slice(0, 2000), saved: r.saved }))
        .slice(0, MAX_RUNS)
    : [];
  return { nodes: codes(raw.nodes, MAX_NODES), assets: codes(raw.assets, MAX_ASSETS), runs };
}

function storage(): Storage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}

export function loadWatch(s: Pick<Storage, 'getItem'> | undefined = storage()): WatchState {
  try {
    const raw = s?.getItem(WATCH_KEY);
    return parseWatch(raw ? JSON.parse(raw) : null);
  } catch {
    return { nodes: [], assets: [], runs: [] };
  }
}

/** Writes the list; false when storage refused it. */
export function storeWatch(state: WatchState, s: Pick<Storage, 'setItem'> | undefined = storage()): boolean {
  try {
    if (!s) return false;
    s.setItem(WATCH_KEY, JSON.stringify(parseWatch(state)));
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ pure updates (each returns a new state; same state when nothing changes)

export const has = (s: WatchState, kind: WatchKind, id: string): boolean => s[field(kind)].includes(id);

/** Adds at the front (newest first). Null when the code is not valid or the list is full. */
export function add(s: WatchState, kind: WatchKind, id: string): WatchState | null {
  if (!CODE_RE.test(id)) return null;
  if (has(s, kind, id)) return s;
  const f = field(kind);
  if (s[f].length >= LIMIT[kind]) return null;
  return { ...s, [f]: [id, ...s[f]] };
}

export function remove(s: WatchState, kind: WatchKind, id: string): WatchState {
  const f = field(kind);
  return has(s, kind, id) ? { ...s, [f]: s[f].filter((x) => x !== id) } : s;
}

/** Saved runs: the same query is kept once (it moves to the top), newest first, at most MAX_RUNS. */
export function addRun(s: WatchState, run: { name: string; query: string }, now = new Date()): WatchState {
  const entry: WatchRun = { name: run.name.trim().slice(0, 120) || 'Saved run', query: run.query, saved: now.toISOString() };
  return { ...s, runs: [entry, ...s.runs.filter((r) => r.query !== run.query)].slice(0, MAX_RUNS) };
}

export function renameRun(s: WatchState, saved: string, name: string): WatchState {
  const n = name.trim().slice(0, 120);
  return n ? { ...s, runs: s.runs.map((r) => (r.saved === saved ? { ...r, name: n } : r)) } : s;
}

export const removeRun = (s: WatchState, saved: string): WatchState => ({ ...s, runs: s.runs.filter((r) => r.saved !== saved) });

/** Merges a list that came in an address: the new codes go after the ones already here, caps respected. */
export function merge(s: WatchState, incoming: { nodes: string[]; assets: string[] }): WatchState {
  const join = (have: string[], more: string[], max: number) => [...have, ...more.filter((c) => !have.includes(c))].slice(0, max);
  return { ...s, nodes: join(s.nodes, incoming.nodes, MAX_NODES), assets: join(s.assets, incoming.assets, MAX_ASSETS) };
}

// ------------------------------------------------------------------ the shared store

let current: WatchState | null = null;
let storageOk = true;
const listeners = new Set<() => void>();

function read(): WatchState {
  current ??= loadWatch();
  return current;
}
function emit() { listeners.forEach((l) => l()); }

/** Replace the whole list and tell every Watch button, the star and the page. Returns false when storage refused (the list still lives for this visit). */
export function setWatch(next: WatchState): boolean {
  current = next;
  storageOk = storeWatch(next);
  emit();
  return storageOk;
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  // Another tab changed the list.
  const onStorage = (e: StorageEvent) => { if (e.key === WATCH_KEY || e.key === null) { current = loadWatch(); emit(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(l); window.removeEventListener('storage', onStorage); };
}

/** Tests only: forget the in-memory copy so the next read goes to storage. */
export function resetWatchForTests(): void {
  current = null;
  storageOk = true;
  emit();
}

export interface WatchApi {
  state: WatchState;
  /** False after a write that storage refused: the list is kept for this visit only. */
  persisted: boolean;
  has: (kind: WatchKind, id: string) => boolean;
  /** Adds the code, or removes it when it is already watched. Returns what happened. */
  toggle: (kind: WatchKind, id: string) => 'added' | 'removed' | 'full' | 'invalid';
  set: (next: WatchState) => boolean;
}

export function useWatch(): WatchApi {
  const state = useSyncExternalStore(subscribe, read, read);
  const toggle = useCallback((kind: WatchKind, id: string): 'added' | 'removed' | 'full' | 'invalid' => {
    const s = read();
    if (has(s, kind, id)) { setWatch(remove(s, kind, id)); count('watch-remove'); return 'removed'; }
    if (!CODE_RE.test(id)) return 'invalid';
    const next = add(s, kind, id);
    if (!next) return 'full';
    setWatch(next);
    count('watch-add');
    return 'added';
  }, []);
  return { state, persisted: storageOk, has: (k, id) => has(state, k, id), toggle, set: setWatch };
}

/** How many things are watched (nodes and batteries): the number on the header star. */
export const watchCount = (s: WatchState): number => s.nodes.length + s.assets.length;
