// The watchlist's address: `#/watch?n=CODE1,CODE2&a=ID1`. Opening it merges the codes into the visitor's own list (asking first when
// they already have one). Pure functions, so the rules are testable.
import { CODE_RE, MAX_ASSETS, MAX_NODES, type WatchState } from './store';

export interface Incoming { nodes: string[]; assets: string[] }

const list = (v: string | null, max: number): string[] =>
  [...new Set((v ?? '').split(',').map((c) => c.trim()).filter((c) => CODE_RE.test(c)))].slice(0, max);

/** The codes in an address query (`n` for nodes, `a` for batteries). Invalid codes are dropped. */
export function parseIncoming(query: string): Incoming {
  const q = new URLSearchParams(query);
  return { nodes: list(q.get('n'), MAX_NODES), assets: list(q.get('a'), MAX_ASSETS) };
}

/** Hash that holds a watchlist. `#/watch` when it is empty. */
export function watchHash(s: Pick<WatchState, 'nodes' | 'assets'>): string {
  const q = new URLSearchParams();
  if (s.nodes.length) q.set('n', s.nodes.join(','));
  if (s.assets.length) q.set('a', s.assets.join(','));
  const text = q.toString().replace(/%2C/g, ',');
  return `#/watch${text ? `?${text}` : ''}`;
}

/** What an address adds that the visitor does not already watch. */
export function newCodes(have: Pick<WatchState, 'nodes' | 'assets'>, incoming: Incoming): Incoming {
  return { nodes: incoming.nodes.filter((c) => !have.nodes.includes(c)), assets: incoming.assets.filter((c) => !have.assets.includes(c)) };
}

export const hasIncoming = (i: Incoming): boolean => i.nodes.length > 0 || i.assets.length > 0;
