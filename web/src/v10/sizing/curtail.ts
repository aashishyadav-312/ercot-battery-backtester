// Curtailment proxy for the Large load sizer (V10 Step 2). Pure functions, no UI or data loading.
//
// Public data does not say when ERCOT would curtail a flexible load at a node. The proxy (config: curtailmentProxy): an
// interval is curtailed when the real-time price at the node's load zone is at or above the trigger. The trigger is either a
// price in $/MWh or "the top N hours of the year" (default N = 177). An event is a run of curtailed intervals; runs
// separated by a gap of at most one hour merge into one event. Missing prices (NaN) are never curtailed.
//
// Decisions (each also in docs/v10-progress-2.md):
// - Top N hours picks exactly N hours of intervals: highest price first, ties broken by the earlier interval. A price cap
//   sets many ties; "at or above the price" would otherwise pick far more than N hours.
// - Event length is the span from the first to the last curtailed interval, gap included (the load stays off through a gap of
//   an hour or less), so the battery that covers an event must cover the span. `curtailedHours` counts only curtailed intervals.
// - Energy short is the sum over curtailed intervals only, as the plan says: (load - firm grid) x interval length.
import { LL_PROXY } from '../config/largeload';

export type Trigger = { mode: 'topHours'; hours: number } | { mode: 'price'; usdPerMwh: number };

/** The default trigger, from config (the top 177 hours of the year). */
export const DEFAULT_TRIGGER: Trigger = { mode: 'topHours', hours: LL_PROXY.defaultTopHours };

export interface PriceSeries {
  /** Start of the first interval, ms since epoch (UTC). */
  startMs: number;
  /** Interval length in ms (15 minutes for the real-time files). */
  stepMs: number;
  /** Price per interval, $/MWh. NaN is missing. */
  price: ArrayLike<number>;
}

export interface CurtailEvent {
  /** First curtailed interval and one past the last, as indexes into the series. */
  startIdx: number;
  endIdx: number;
  startMs: number;
  /** Hours from the start of the first curtailed interval to the end of the last, gaps inside included. */
  spanHours: number;
  /** Hours of curtailed intervals in the event (gaps excluded). */
  curtailedHours: number;
  /** (load - firm grid) x curtailed hours, MWh. */
  energyShortMwh: number;
}

export interface CurtailYear {
  /** One flag per interval: 1 when curtailed. */
  flags: Uint8Array;
  stepHours: number;
  startMs: number;
  /** The price at or above which an interval is curtailed ($/MWh); NaN when nothing is curtailed in top-hours mode. */
  triggerUsdPerMwh: number;
  curtailedHours: number;
  events: CurtailEvent[];
  /** Longest event span, hours (0 when there are none). */
  longestEventH: number;
  energyShortMwh: number;
}

export interface CurtailOptions {
  trigger: Trigger;
  /** Load and firm grid, MW. Energy short uses their difference, never below zero. */
  lmw: number;
  fmw: number;
  /** Merge events whose gap is at most this many hours. Default from config (1). */
  mergeGapHours?: number;
}

/** Flags for the top `hours` hours of the series, highest price first, earlier interval first on ties. */
export function topHoursFlags(price: ArrayLike<number>, stepHours: number, hours: number): { flags: Uint8Array; trigger: number } {
  const n = price.length;
  const flags = new Uint8Array(n);
  const want = Math.max(0, Math.min(n, Math.round(hours / stepHours)));
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if (Number.isFinite(price[i])) idx.push(i);
  idx.sort((a, b) => price[b] - price[a] || a - b);
  const take = Math.min(want, idx.length);
  for (let k = 0; k < take; k++) flags[idx[k]] = 1;
  return { flags, trigger: take ? price[idx[take - 1]] : NaN };
}

/** One year (or any window) of curtailment under the proxy. */
export function curtailYear(series: PriceSeries, opts: CurtailOptions): CurtailYear {
  const { price, startMs, stepMs } = series;
  const n = price.length;
  const stepHours = stepMs / 3_600_000;
  let flags: Uint8Array;
  let trigger: number;
  if (opts.trigger.mode === 'topHours') {
    ({ flags, trigger } = topHoursFlags(price, stepHours, opts.trigger.hours));
  } else {
    trigger = opts.trigger.usdPerMwh;
    flags = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (price[i] >= trigger) flags[i] = 1; // NaN compares false: missing is never curtailed
  }

  const shortMw = Math.max(0, opts.lmw - opts.fmw);
  const maxGap = Math.round((opts.mergeGapHours ?? LL_PROXY.mergeGapHours) / stepHours);
  const events: CurtailEvent[] = [];
  let curtailed = 0;
  let cur: { start: number; last: number; count: number } | null = null;
  const close = () => {
    if (!cur) return;
    events.push({
      startIdx: cur.start,
      endIdx: cur.last + 1,
      startMs: startMs + cur.start * stepMs,
      spanHours: (cur.last + 1 - cur.start) * stepHours,
      curtailedHours: cur.count * stepHours,
      energyShortMwh: shortMw * cur.count * stepHours,
    });
    cur = null;
  };
  for (let i = 0; i < n; i++) {
    if (!flags[i]) continue;
    curtailed++;
    if (cur && i - cur.last - 1 <= maxGap) {
      cur.last = i;
      cur.count++;
    } else {
      close();
      cur = { start: i, last: i, count: 1 };
    }
  }
  close();

  return {
    flags,
    stepHours,
    startMs,
    triggerUsdPerMwh: trigger,
    curtailedHours: curtailed * stepHours,
    events,
    longestEventH: events.reduce((m, e) => Math.max(m, e.spanHours), 0),
    energyShortMwh: shortMw * curtailed * stepHours,
  };
}

/** The load the battery must serve from storage in each interval: load minus firm grid when curtailed, else 0 (Step 1 `mustServeMw`). */
export function mustServeMw(year: CurtailYear, lmw: number, fmw: number): Float64Array {
  const mw = Math.max(0, lmw - fmw);
  const out = new Float64Array(year.flags.length);
  for (let i = 0; i < out.length; i++) out[i] = year.flags[i] ? mw : 0;
  return out;
}

export interface CurtailSummary {
  years: number;
  /** Curtailed hours a year across the years on file: lowest, mean, highest. */
  hours: { min: number; mean: number; max: number };
  events: { min: number; mean: number; max: number };
  longestEventH: number;
  energyShortMwh: { min: number; mean: number; max: number };
  /** Every event span in hours, ascending, over all years. Feeds `coverDuration`. */
  spans: number[];
}

const spread = (xs: number[]) => ({
  min: Math.min(...xs),
  mean: xs.reduce((a, b) => a + b, 0) / xs.length,
  max: Math.max(...xs),
});

/** Range across years for the tiles, and the pooled event spans for sizing. Throws on an empty list. */
export function summarizeYears(years: CurtailYear[]): CurtailSummary {
  if (!years.length) throw new Error('summarizeYears needs at least one year');
  const spans = years.flatMap((y) => y.events.map((e) => e.spanHours)).sort((a, b) => a - b);
  return {
    years: years.length,
    hours: spread(years.map((y) => y.curtailedHours)),
    events: spread(years.map((y) => y.events.length)),
    longestEventH: Math.max(...years.map((y) => y.longestEventH)),
    energyShortMwh: spread(years.map((y) => y.energyShortMwh)),
    spans,
  };
}

/**
 * Event duration (hours) that covers `cov` of events: the smallest span such that at least that share of events is no longer
 * (nearest rank on the ascending spans). 0 when there are no events.
 */
export function coverDuration(spans: number[], cov: number): number {
  if (!spans.length) return 0;
  const sorted = [...spans].sort((a, b) => a - b);
  const share = Math.min(1, Math.max(0, cov));
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil(share * sorted.length - 1e-9)));
  return sorted[rank - 1];
}
