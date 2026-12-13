// What-if on past prices (PLAN_V6, "What-if definitions"). Pure functions, used by the solver workers (spread scale, before solving).
// v11 removed "Remove the best days" (`wd`): the range's P90 is the better stress test. `parseWhatIf` ignores `wd` in an old link.

export interface WhatIf {
  /** Daily spread scale: each price becomes m + s * (p - m), m the day's mean. 1 leaves prices as they are. */
  spreadScale: number;
}

export const NO_WHATIF: WhatIf = Object.freeze({ spreadScale: 1 });

/** Bounds for the what-if inputs, as they appear in the URL: `ws` in percent. */
export const WHATIF_LIMITS = {
  spreadPct: { min: 50, max: 150 },
} as const;

export const isBaseWhatIf = (w: WhatIf) => w.spreadScale === 1;

/**
 * One local day's prices with the spread around the day's mean scaled by `s`. Returns the input
 * array itself when s is 1, so the base run is reproduced exactly (no rounding from m + (p - m)).
 */
export function scaleDay(prices: Float64Array, s: number): Float64Array {
  if (s === 1 || prices.length === 0) return prices;
  let m = 0;
  for (let i = 0; i < prices.length; i++) m += prices[i];
  m /= prices.length;
  const out = new Float64Array(prices.length);
  for (let i = 0; i < prices.length; i++) out[i] = m + s * (prices[i] - m);
  return out;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The what-if in a URL query (`ws` percent). Missing or unreadable values mean no change. */
export function parseWhatIf(query: string | URLSearchParams): WhatIf {
  const q = typeof query === 'string' ? new URLSearchParams(query) : query;
  const num = (key: string) => {
    const raw = q.get(key);
    const v = raw == null || raw === '' ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  };
  const ws = num('ws');
  const L = WHATIF_LIMITS;
  return {
    spreadScale: ws === null ? 1 : clamp(ws, L.spreadPct.min, L.spreadPct.max) / 100,
  };
}

/** Query parameters for a what-if; the base what-if writes none, so plain links stay plain. */
export function whatIfQuery(w: WhatIf): Record<string, string> {
  const out: Record<string, string> = {};
  if (w.spreadScale !== 1) out.ws = String(Math.round(w.spreadScale * 100));
  return out;
}
