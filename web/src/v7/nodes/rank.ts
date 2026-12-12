// How a node ranks against the other nodes of the same year and battery length.
// Definitions are the ones in docs/PLAN_V7.md ("Definitions"): the report page and the Python files use them too.

/**
 * Percentile of each node by perfect-foresight revenue: `100 * (nodes with revenue <= this node's) / (all nodes)`.
 * The best node is 100. Callers pass resource nodes only (hubs and load zones are not ranked).
 */
export function percentiles(nodes: readonly { code: string; rev: number }[]): Map<string, number> {
  const n = nodes.length;
  const sorted = nodes.map((x) => x.rev).sort((a, b) => a - b);
  const out = new Map<string, number>();
  for (const x of nodes) {
    // number of values <= x.rev (upper bound by binary search)
    let lo = 0, hi = n;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] <= x.rev) lo = mid + 1; else hi = mid; }
    out.set(x.code, (100 * lo) / n);
  }
  return out;
}

/** "Top X%" for a percentile: `100 - percentile`, rounded up to a whole number, at least 1. */
export const topPercent = (percentile: number): number => Math.max(1, Math.ceil(100 - percentile - 1e-9));

/** A node is in the top quarter when it is "Top 25%" or better. */
export const TOP_QUARTER = 25;
export const inTopQuarter = (percentile: number): boolean => topPercent(percentile) <= TOP_QUARTER;

/** "Top 7%". */
export const topLabel = (percentile: number | null | undefined): string => (percentile == null ? '–' : `Top ${topPercent(percentile)}%`);
