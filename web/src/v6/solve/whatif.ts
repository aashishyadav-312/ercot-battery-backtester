// What-if on past prices (PLAN_V6, "What-if definitions"). Pure functions, used by the solver workers
// (spread scale, before solving) and the main thread (best days removed, after solving).
import type { DayRow } from '../../custom/runner';

export interface WhatIf {
  /** Daily spread scale: each price becomes m + s * (p - m), m the day's mean. 1 leaves prices as they are. */
  spreadScale: number;
  /** The n days with the highest perfect-foresight revenue earn zero in both strategies. */
  dropTopDays: number;
}

export const NO_WHATIF: WhatIf = Object.freeze({ spreadScale: 1, dropTopDays: 0 });

/** Bounds for the what-if inputs, as they appear in the URL: `ws` in percent, `wd` in days. */
export const WHATIF_LIMITS = {
  spreadPct: { min: 50, max: 150 },
  dropDays: { min: 0, max: 30 },
} as const;

export const isBaseWhatIf = (w: WhatIf) => w.spreadScale === 1 && w.dropTopDays === 0;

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

/**
 * Day rows with the n best perfect-foresight days earning zero in both strategies. The day count and
 * order are unchanged; cycles and energy stay as solved (only earnings change). Ties keep date order.
 */
export function dropTopDays(days: DayRow[], n: number): DayRow[] {
  const k = Math.max(0, Math.min(Math.floor(n), days.length));
  if (k === 0) return days;
  const top = new Set(
    days
      .map((d, i) => ({ r: d.revenue, i }))
      .sort((a, b) => b.r - a.r || a.i - b.i)
      .slice(0, k)
      .map((x) => x.i),
  );
  return days.map((d, i) =>
    top.has(i)
      ? {
          ...d,
          revenue: 0,
          grossRevenue: 0,
          degradationCost: 0,
          daRtRevenue: d.daRtRevenue === null ? null : 0,
          daDaRevenue: d.daDaRevenue === null ? null : 0,
        }
      : d,
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The what-if in a URL query (`ws` percent, `wd` days). Missing or unreadable values mean no change. */
export function parseWhatIf(query: string | URLSearchParams): WhatIf {
  const q = typeof query === 'string' ? new URLSearchParams(query) : query;
  const num = (key: string) => {
    const raw = q.get(key);
    const v = raw == null || raw === '' ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  };
  const ws = num('ws');
  const wd = num('wd');
  const L = WHATIF_LIMITS;
  return {
    spreadScale: ws === null ? 1 : clamp(ws, L.spreadPct.min, L.spreadPct.max) / 100,
    dropTopDays: wd === null ? 0 : Math.round(clamp(wd, L.dropDays.min, L.dropDays.max)),
  };
}

/** Query parameters for a what-if; the base what-if writes none, so plain links stay plain. */
export function whatIfQuery(w: WhatIf): Record<string, string> {
  const out: Record<string, string> = {};
  if (w.spreadScale !== 1) out.ws = String(Math.round(w.spreadScale * 100));
  if (w.dropTopDays !== 0) out.wd = String(w.dropTopDays);
  return out;
}
