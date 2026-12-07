// Day replay, pure parts: what the page shows for one day, built from a `DayDetail` and the year run. No React, no window,
// so each rule is testable on a hand-made day.
import type { DayDetail } from '../solve';
import type { DayRow } from '../../custom/runner';
import type { Strategy } from '../../custom/params';

const central = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
/** "1:15 AM", US/Central, for a UTC ms. */
export const clock = (ms: number): string => central.format(new Date(ms));

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` of the day `step` days from `date` (calendar arithmetic, no time zone). */
export function shiftDate(date: string, step: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + step)).toISOString().slice(0, 10);
}

/** A real calendar date in `YYYY-MM-DD` form. */
export function isDate(s: string | null | undefined): s is string {
  if (!s || !DATE_RE.test(s)) return false;
  return shiftDate(s, 0) === s;
}

/** Every date from `from` to `to`, both included. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from, n = 0; d <= to && n < 800; d = shiftDate(d, 1), n++) out.push(d);
  return out;
}

/** What a day earned under a strategy; null when the strategy skipped the day. */
export const dayRevenue = (d: DayRow, strategy: Strategy): number | null => (strategy === 'da' ? d.daRtRevenue : d.revenue);

/** The `n` best days under a strategy, best first. */
export function bestDays(days: DayRow[], strategy: Strategy, n = 10): { date: string; revenue: number }[] {
  return days
    .flatMap((d) => {
      const revenue = dayRevenue(d, strategy);
      return revenue == null ? [] : [{ date: d.date, revenue }];
    })
    .sort((a, b) => b.revenue - a.revenue || (a.date < b.date ? -1 : 1))
    .slice(0, n);
}

/**
 * The day before or after `date` that can be opened. With the solved days known, the neighbour is the nearest solved day in that
 * direction (a day without prices is jumped over); without them it is the plain next date inside [first, last]. Null at the ends.
 */
export function neighborDay(date: string, dir: 1 | -1, solved: string[] | null, first: string, last: string): string | null {
  if (solved?.length) {
    const sorted = [...solved].sort();
    return (dir === 1 ? sorted.find((d) => d > date) : [...sorted].reverse().find((d) => d < date)) ?? null;
  }
  const next = shiftDate(date, dir);
  return next < first || next > last ? null : next;
}

export type DayMode = 'pf' | 'da';

/** One day as the page draws it: the same arrays for either schedule, so the chart and the readout read one shape. */
export interface DayView {
  mode: DayMode;
  t: number[];
  rt: number[];
  da: (number | null)[];
  chargeMw: number[];
  dischargeMw: number[];
  socMwh: number[];
  revenue: number[];
  /** Revenue so far, at the end of each interval. */
  cumulative: number[];
  total: number;
  stepMs: number;
}

/** The day under a schedule. Asking for the plan on a day it skipped gives the perfect-foresight schedule (`mode` says which). */
export function dayView(d: DayDetail, mode: DayMode): DayView {
  const plan = mode === 'da' ? d.plan : null;
  const src = plan ?? d.intervals;
  const revenue = src.map((x) => x.revenue);
  let run = 0;
  return {
    mode: plan ? 'da' : 'pf',
    t: d.intervals.map((i) => i.t),
    rt: d.intervals.map((i) => i.rt),
    da: d.intervals.map((i) => i.da),
    chargeMw: src.map((x) => x.chargeMw),
    dischargeMw: src.map((x) => x.dischargeMw),
    socMwh: src.map((x) => x.socMwh),
    revenue,
    cumulative: revenue.map((r) => (run += r)),
    total: plan ? (d.totals.plan ?? run) : d.totals.pf,
    stepMs: d.intervals.length > 1 ? d.intervals[1].t - d.intervals[0].t : 900_000,
  };
}

/** The three numbers beside the chart at interval `i`. */
export function readoutAt(v: DayView, i: number) {
  const k = Math.min(v.t.length - 1, Math.max(0, Math.round(i)));
  return { index: k, time: clock(v.t[k]), revenueSoFar: v.cumulative[k], socMwh: v.socMwh[k], price: v.rt[k], chargeMw: v.chargeMw[k], dischargeMw: v.dischargeMw[k] };
}

/** Where the cursor is `dtMs` later when a day plays in `playMs`; `done` when it reaches the end. */
export function advanceCursor(cursor: number, dtMs: number, count: number, playMs: number): { cursor: number; done: boolean } {
  const next = cursor + (dtMs / playMs) * count;
  return next >= count - 1 ? { cursor: count - 1, done: true } : { cursor: next, done: false };
}

export interface Window { start: number; end: number; mwh: number }

/**
 * Runs of intervals with `mw` above zero. Runs closer than `gap` intervals merge, so a battery that pauses for one interval
 * reads as one window. `end` is the UTC ms when the last interval ends. Largest energy first.
 */
export function windows(t: number[], mw: number[], stepMs: number, gap = 2): Window[] {
  const out: { s: number; e: number; mwh: number }[] = [];
  mw.forEach((v, i) => {
    if (!(v > 1e-6)) return;
    const last = out[out.length - 1];
    const mwh = (v * stepMs) / 3_600_000;
    if (last && i - last.e <= gap) {
      last.e = i;
      last.mwh += mwh;
    } else out.push({ s: i, e: i, mwh });
  });
  return out.map((w) => ({ start: t[w.s], end: t[w.e] + stepMs, mwh: w.mwh })).sort((a, b) => b.mwh - a.mwh);
}

const usd0 = (v: number) => `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const usd2 = (v: number) => `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}`;

/**
 * One line about the day, built from its numbers: when it charges, when it discharges, what it earned and what that is per kW.
 * "With perfect foresight it charges 1:15 AM to 4:00 AM, discharges 6:00 PM to 8:15 PM and earns $4,321 ($43.21 per kW)."
 */
export function daySummary(v: DayView, powerMw: number): string {
  const lead = v.mode === 'da' ? 'Following the day-ahead plan, the battery' : 'With perfect foresight, the battery';
  const perKw = powerMw > 0 ? ` (${usd2(v.total / (powerMw * 1000))} per kW)` : '';
  const span = (w: Window) => `${clock(w.start)} to ${clock(w.end)}`;
  const list = (ws: Window[]) => ws.slice(0, 2).sort((a, b) => a.start - b.start).map(span).join(' and ');
  const charge = windows(v.t, v.chargeMw, v.stepMs);
  const discharge = windows(v.t, v.dischargeMw, v.stepMs);
  if (!charge.length && !discharge.length) return `${lead} stays idle: prices never pay for a cycle after losses and wear. It earns ${usd0(v.total)}.`;
  const parts = [charge.length ? `charges ${list(charge)}` : '', discharge.length ? `discharges ${list(discharge)}` : ''].filter(Boolean);
  return `${lead} ${parts.join(', ')} and earns ${usd0(v.total)}${perKw}.`;
}

/** Share of the colour for a day's revenue in the year strip, 0 to 1. A square root keeps ordinary days visible next to a spike. */
export function stripLevel(revenue: number | null, max: number): number {
  if (revenue == null || !(max > 0) || revenue <= 0) return 0;
  return Math.sqrt(Math.min(1, revenue / max));
}

/** Rows behind the chart, for Download CSV. */
export function dayRows(v: DayView): Record<string, string | number | null>[] {
  return v.t.map((t, i) => ({
    time_central: clock(t),
    utc: new Date(t).toISOString(),
    real_time_price: v.rt[i],
    day_ahead_price: v.da[i],
    charge_mw: v.chargeMw[i],
    discharge_mw: v.dischargeMw[i],
    state_of_charge_mwh: v.socMwh[i],
    interval_revenue: v.revenue[i],
    revenue_so_far: v.cumulative[i],
  }));
}
