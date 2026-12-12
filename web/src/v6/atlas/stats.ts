// Per-node price statistics for one year: `prices/nodes/stats_<YEAR>.json` in the shared data (branch data-live). The file is optional.
// With it the Atlas adds Volatility and Negative-price share to the metric menu.
import { liveUrl, loadMeta } from '../../v7/data/live';

export interface NodeStat { mean: number; std: number; p5: number; p95: number; negShare: number; spread2h: number }
export type NodeStats = Map<string, NodeStat>;

const cache = new Map<number, Promise<NodeStats | null>>();

/** Reads the stats file; any shape that is not `{ locations: { CODE: { std, negShare, ... } } }` gives null. */
export function parseStats(raw: unknown): NodeStats | null {
  const loc = raw && typeof raw === 'object' ? (raw as { locations?: unknown }).locations : null;
  if (!loc || typeof loc !== 'object') return null;
  const out: NodeStats = new Map();
  for (const [code, v] of Object.entries(loc as Record<string, Partial<NodeStat> | null>)) {
    if (v && Number.isFinite(v.std) && Number.isFinite(v.negShare)) out.set(code, v as NodeStat);
  }
  return out.size ? out : null;
}

/** Stats for one year, or null when the build has none for it (that is normal: the two extra metrics then stay out of the menu). */
export function loadNodeStats(year: number): Promise<NodeStats | null> {
  let p = cache.get(year);
  if (!p) {
    p = loadMeta()
      .then(() => fetch(liveUrl(`prices/nodes/stats_${year}.json`)))
      .then((r) => (r.ok ? r.json() : null))
      .then(parseStats)
      .catch(() => null);
    cache.set(year, p);
  }
  return p;
}

/** Tests only. */
export const resetStatsForTests = () => cache.clear();
