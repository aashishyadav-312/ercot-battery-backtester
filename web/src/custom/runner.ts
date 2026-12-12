// Custom run: the browser port of model/run_year.py (perfect foresight),
// model/forecast.py (schedule on day-ahead, settle in real time) and the
// metrics in model/metrics.py. Each local operating day is solved on its own;
// the Day-ahead plan strategy runs on the same days the perfect-foresight run
// solved, so the two compare day for day, as in the precomputed results.
import type { Highs } from 'highs';
import type { Run, RunMetrics } from '../data/types';
import { floorSchedule, optimizeDay, type DayExtras, type DayResult } from './dispatch';
import {
  centralHour,
  expectedIntervals,
  filledDay,
  missingCount,
  splitDays,
  type Day,
  type PriceFile,
  type Series,
} from './prices';

export const MAX_GAP_INTERVALS = 4;
export const MAX_DA_GAP_HOURS = 1;
export const SOC0_FRAC = 0;
const RT_DT = 0.25;
const DA_DT = 1;
const PER_HOUR = 4;

export interface CustomParams {
  location: string;
  /** Inclusive local dates, YYYY-MM-DD. */
  startDate: string;
  endDate: string;
  powerMw: number;
  durationH: number;
  rte: number;
  degCost: number;
  /** State of charge at the start and end of every day, as a share of energy. Defaults to SOC0_FRAC, as in the model. */
  soc0Frac?: number;
}

export interface DayRow {
  date: string;
  revenue: number;
  grossRevenue: number;
  degradationCost: number;
  energyChargedMwh: number;
  energyDischargedMwh: number;
  cycles: number;
  usedMilp: boolean;
  intervals: number;
  /** Day-ahead plan, RT-settled revenue; null when the DA strategy skipped the day. */
  daRtRevenue: number | null;
  daDaRevenue: number | null;
  daCycles: number | null;
  /** Only with a must-serve load: MWh of it carried from storage, and MWh left uncovered. */
  servedMwh?: number;
  shortMwh?: number;
}

/** V10 reserve floor: the battery keeps this share of its energy in storage, except while it carries a load. */
export interface ReserveSpec {
  floorFrac: number;
}

/**
 * V10 must-serve load: while an interval starts inside a window the battery carries `mw` of the load from
 * storage (no grid charging; the served energy is not a sale). Windows are UTC ms, start inclusive, end exclusive.
 */
export interface MustServeSpec {
  mw: number;
  windows: [number, number][];
}

/** What a large load adds to a run. Leaving it out (or both parts out) gives today's run exactly. */
export interface DaySupport {
  reserve?: ReserveSpec;
  mustServe?: MustServeSpec;
}

/** Sent as each calendar month starts (and once at the end): `month` is being solved, `daysDone` are finished. */
export interface Progress {
  month: string;
  daysDone: number;
  daysTotal: number;
}

export interface CustomResult {
  params: CustomParams;
  days: DayRow[];
  skippedDays: string[];
  daSkippedDays: string[];
  /** Same shape as a precomputed results/*.json run, so existing components can render it. */
  run: Run;
}

/** One local operating day of one price file, ready to solve. */
export interface DaySlice {
  file: PriceFile;
  rtDay: Day;
  daDay?: Day;
}

/**
 * Optional change to a day's filled prices before it is solved (the v6 what-if). Called once with the
 * real-time prices and once with the day-ahead prices; it returns the prices to use. Leaving it out
 * solves the prices as they are.
 */
export type PriceTransform = (prices: Float64Array, market: 'rt' | 'da') => Float64Array;

/** The day's day-ahead prices (filled), when DA and RT intervals line up; null otherwise (model/forecast.py rules). */
function alignedDaPrices(s: DaySlice): Float64Array | null {
  const { file, rtDay, daDay } = s;
  if (!daDay) return null;
  const rtStart = file.rt.startMs + rtDay.start * file.rt.stepMs;
  const daStart = file.da.startMs + daDay.start * file.da.stepMs;
  if (rtDay.count !== PER_HOUR * daDay.count || rtStart !== daStart) return null;
  return filledDay(file.da, daDay);
}

/** The Day-ahead plan day, or null when DA and RT intervals don't line up (model/forecast.py rules). */
function daScheduleDay(highs: Highs, s: DaySlice, p: CustomParams, rtPrices: Float64Array, transform?: PriceTransform, support?: DaySupport) {
  const { file, daDay } = s;
  if (!daDay) return null;
  if (missingCount(file.da, daDay) > MAX_DA_GAP_HOURS) return null;
  const filled = alignedDaPrices(s);
  if (!filled) return null;
  const daPrices = transform ? transform(filled, 'da') : filled;
  const energy = p.powerMw * p.durationH;
  // The hourly plan knows nothing of events, so it keeps the floor all day.
  const extras: DayExtras = support?.reserve ? { socMinMwh: support.reserve.floorFrac * energy } : {};
  const da = optimizeDay(highs, daPrices, DA_DT, p.powerMw, energy, p.rte, p.degCost, p.soc0Frac ?? SOC0_FRAC, extras);
  let gross = 0;
  let discharged = 0;
  for (let i = 0; i < rtPrices.length; i++) {
    const h = Math.floor(i / PER_HOUR);
    const net = da.discharge[h] - da.charge[h];
    gross += rtPrices[i] * net;
    if (net > 0) discharged += net;
  }
  gross *= RT_DT;
  discharged *= RT_DT;
  return { revenueAtRt: gross - p.degCost * discharged, revenueAtDa: da.revenue, cycles: da.cycles, schedule: da, daPrices };
}

/** Optional inputs for one day's real-time solve, or undefined when the support asks for nothing. */
export function dayExtras(support: DaySupport | undefined, p: CustomParams, startMs: number, stepMs: number, n: number): DayExtras | undefined {
  if (!support || (!support.reserve && !support.mustServe)) return undefined;
  const energy = p.powerMw * p.durationH;
  let serving: Float64Array | undefined;
  const ms = support.mustServe;
  if (ms) {
    const end = startMs + n * stepMs;
    const hit = ms.windows.filter(([a, b]) => a < end && b > startMs);
    if (hit.length) {
      serving = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = startMs + i * stepMs;
        if (hit.some(([a, b]) => t >= a && t < b)) serving[i] = Math.min(ms.mw, p.powerMw);
      }
    }
  }
  const extras: DayExtras = {};
  if (serving) extras.mustServeMw = serving;
  if (support.reserve) {
    const floor = support.reserve.floorFrac * energy;
    extras.socMinMwh = serving ? floorSchedule(floor, serving, p.powerMw, p.rte, stepMs / 3_600_000) : floor;
  }
  return extras;
}

/** Every local day in [from, to] across the files (in any order), in date order. */
export function daySlices(files: PriceFile[], from: string, to: string): DaySlice[] {
  const slices: DaySlice[] = [];
  for (const file of [...files].sort((a, b) => a.header.year - b.header.year)) {
    const daDays = new Map(splitDays(file.da).map((d) => [d.date, d]));
    for (const rtDay of splitDays(file.rt)) {
      if (rtDay.date >= from && rtDay.date <= to) slices.push({ file, rtDay, daDay: daDays.get(rtDay.date) });
    }
  }
  return slices;
}

/** Everything solving one day produces: the summary row plus the schedules behind it. */
export interface SolvedDay {
  row: DayRow;
  /** Real-time prices the day was solved on (filled, and transformed when a transform was given). */
  rtPrices: Float64Array;
  /** UTC ms of the first real-time interval. */
  rtStartMs: number;
  /** Perfect-foresight schedule, one entry per real-time interval. */
  pf: DayResult;
  /** Day-ahead plan (hourly schedule) and the hourly prices it was planned on; null when the plan skipped the day. */
  plan: { schedule: DayResult; daPrices: Float64Array } | null;
}

/** Solve one day, both strategies, exactly as runCustom does. Null when the day has too many missing real-time prices. */
export function solveDay(highs: Highs, s: DaySlice, p: CustomParams, transform?: PriceTransform, support?: DaySupport): SolvedDay | null {
  const { file, rtDay } = s;
  const energy = p.powerMw * p.durationH;
  const rt: Series = file.rt;
  const missing = expectedIntervals(rtDay.date, rt.stepMs) - (rtDay.count - missingCount(rt, rtDay));
  const filled = missing > MAX_GAP_INTERVALS ? null : filledDay(rt, rtDay);
  if (!filled) return null;
  const prices = transform ? transform(filled, 'rt') : filled;
  const rtStartMs = rt.startMs + rtDay.start * rt.stepMs;
  const extras = dayExtras(support, p, rtStartMs, rt.stepMs, prices.length);
  const r = optimizeDay(highs, prices, RT_DT, p.powerMw, energy, p.rte, p.degCost, p.soc0Frac ?? SOC0_FRAC, extras);
  const da = daScheduleDay(highs, s, p, prices, transform, support);
  return {
    row: {
      date: rtDay.date,
      revenue: r.revenue,
      grossRevenue: r.grossRevenue,
      degradationCost: r.degradationCost,
      energyChargedMwh: r.energyChargedMwh,
      energyDischargedMwh: r.energyDischargedMwh,
      cycles: r.cycles,
      usedMilp: r.usedMilp,
      intervals: prices.length,
      daRtRevenue: da?.revenueAtRt ?? null,
      daDaRevenue: da?.revenueAtDa ?? null,
      daCycles: da?.cycles ?? null,
      ...(r.servedMwh !== undefined ? { servedMwh: r.servedMwh, shortMwh: r.shortMwh } : {}),
    },
    rtPrices: prices,
    rtStartMs,
    pf: r,
    plan: da ? { schedule: da.schedule, daPrices: da.daPrices } : null,
  };
}

/**
 * The solved days of one stretch of a run, plus the interval-level sums the summary needs. Plain data
 * (no Maps or functions), so it can cross from a Web Worker. Several chunks combine with summarizeRun.
 */
export interface RunChunk {
  days: DayRow[];
  skippedDays: string[];
  daSkippedDays: string[];
  /** Sums over solved intervals: MW charged, MW discharged, price x MW charged, price x MW discharged. */
  chargeMw: number;
  dischargeMw: number;
  buy: number;
  sell: number;
  /** Hour x month net dispatch: [month (1-12), sum of (discharge - charge) by local hour, interval count by hour]. */
  heat: [number, number[], number[]][];
}

/**
 * Solve every day of the run in [from, to] (default: the whole run). Calls onProgress as each calendar
 * month starts and once at the end, as runCustom does.
 */
export function solveDays(
  highs: Highs,
  files: PriceFile[],
  p: CustomParams,
  opts: { from?: string; to?: string; transform?: PriceTransform; support?: DaySupport; onProgress?: (x: Progress) => void } = {},
): RunChunk {
  const from = opts.from && opts.from > p.startDate ? opts.from : p.startDate;
  const to = opts.to && opts.to < p.endDate ? opts.to : p.endDate;
  const { onProgress, transform, support } = opts;
  const slices = daySlices(files, from, to);

  const days: DayRow[] = [];
  const skippedDays: string[] = [];
  const daSkippedDays: string[] = [];
  // Interval-level sums for spread and the hour x month heatmap.
  let chargeMw = 0, dischargeMw = 0, buy = 0, sell = 0; // prettier-ignore
  const heat = new Map<number, { sum: number[]; n: number[] }>();

  slices.forEach((s, k) => {
    const { file, rtDay } = s;
    const month = rtDay.date.slice(0, 7);
    if (onProgress && (k === 0 || slices[k - 1].rtDay.date.slice(0, 7) !== month)) {
      onProgress({ month, daysDone: k, daysTotal: slices.length });
    }
    const solved = solveDay(highs, s, p, transform, support);
    if (!solved) {
      skippedDays.push(rtDay.date);
      return;
    }
    const { pf: r, rtPrices: prices, rtStartMs } = solved;
    for (let i = 0; i < prices.length; i++) {
      const c = r.charge[i];
      const d = r.discharge[i];
      chargeMw += c;
      dischargeMw += d;
      buy += prices[i] * c;
      sell += prices[i] * d;
      const local = centralHour(rtStartMs + i * file.rt.stepMs);
      let cell = heat.get(local.month);
      if (!cell) heat.set(local.month, (cell = { sum: new Array<number>(24).fill(0), n: new Array<number>(24).fill(0) }));
      cell.sum[local.hour] += d - c;
      cell.n[local.hour] += 1;
    }
    if (solved.row.daRtRevenue === null) daSkippedDays.push(rtDay.date);
    days.push(solved.row);
  });
  onProgress?.({ month: slices[slices.length - 1]?.rtDay.date.slice(0, 7) ?? '', daysDone: slices.length, daysTotal: slices.length });
  return { days, skippedDays, daSkippedDays, chargeMw, dischargeMw, buy, sell, heat: [...heat].map(([m, c]) => [m, c.sum, c.n]) };
}

function dayCount(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;
}

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Run both strategies over [startDate, endDate] using one price file per year
 * (in any order). Calls onProgress as each calendar month starts and once at the end.
 */
export function runCustom(
  highs: Highs,
  files: PriceFile[],
  p: CustomParams,
  onProgress?: (x: Progress) => void,
): CustomResult {
  return summarizeRun(p, [solveDays(highs, files, p, { onProgress })]);
}

/**
 * The result of a run from its chunks, given in date order: the same metrics runCustom reports.
 * `adjustDays`, when given, may change the day rows (not their count or order) before the metrics are
 * computed; the interval-level figures (average prices, heatmap) are left as solved.
 */
export function summarizeRun(p: CustomParams, chunks: RunChunk[], adjustDays?: (days: DayRow[]) => DayRow[]): CustomResult {
  const energy = p.powerMw * p.durationH;
  let days: DayRow[] = [];
  const skippedDays: string[] = [];
  const daSkippedDays: string[] = [];
  let chargeMw = 0, dischargeMw = 0, buy = 0, sell = 0; // prettier-ignore
  const heat = new Map<number, { sum: number[]; n: number[] }>();
  for (const c of chunks) {
    days.push(...c.days);
    skippedDays.push(...c.skippedDays);
    daSkippedDays.push(...c.daSkippedDays);
    chargeMw += c.chargeMw;
    dischargeMw += c.dischargeMw;
    buy += c.buy;
    sell += c.sell;
    for (const [m, sum, n] of c.heat) {
      const cell = heat.get(m);
      if (!cell) heat.set(m, { sum: [...sum], n: [...n] });
      else for (let h = 0; h < 24; h++) {
        cell.sum[h] += sum[h];
        cell.n[h] += n[h];
      }
    }
  }
  if (!days.length) throw new Error('no complete days in the selected range');
  if (adjustDays) days = adjustDays(days);

  // Annualization follows model/metrics.py: a full calendar year is not scaled;
  // anything shorter (or a range that isn't one calendar year) scales by 365 / days covered.
  const first = days[0].date;
  const last = days[days.length - 1].date;
  const covered = dayCount(p.startDate, last);
  const year = Number(p.startDate.slice(0, 4));
  const calendarYear = p.startDate === `${year}-01-01` && p.endDate === `${year}-12-31`;
  const annualized = !(calendarYear && covered === dayCount(p.startDate, p.endDate));
  const scale = annualized ? 365 / covered : 1;
  const kw = p.powerMw * 1000;
  const singleYear = p.startDate.slice(0, 4) === last.slice(0, 4);

  const total = days.reduce((a, d) => a + d.revenue, 0);
  const ranked = [...days].sort((a, b) => b.revenue - a.revenue).slice(0, 10);
  const top10 = ranked.reduce((a, d) => a + d.revenue, 0);
  const monthly: Record<string, number> = {};
  for (const d of days) {
    const key = singleYear ? String(Number(d.date.slice(5, 7))) : d.date.slice(0, 7);
    monthly[key] = (monthly[key] ?? 0) + d.revenue / kw;
  }
  // Rows for every month from January, as the charts index them by month number
  // (a range starting mid-year gets zero rows before it; a full year is unchanged).
  const months = Array.from({ length: Math.max(...heat.keys()) }, (_, i) => i + 1);

  const matched = days.filter((d) => d.daRtRevenue !== null);
  const pfMatched = matched.reduce((a, d) => a + d.revenue, 0);
  const daRt = matched.reduce((a, d) => a + d.daRtRevenue!, 0);
  const daDa = matched.reduce((a, d) => a + d.daDaRevenue!, 0);

  const buyPrice = buy / chargeMw;
  const sellPrice = sell / dischargeMw;
  const metrics: RunMetrics = {
    revenue_per_kw_year: round((total / kw) * scale, 2),
    revenue_per_kw_period: round(total / kw, 2),
    annualized,
    days_covered: covered,
    total_revenue: Math.round(total),
    top10_day_share: total > 0 ? round(top10 / total, 4) : null,
    top10_days: ranked.map((d) => d.date),
    cycles_per_year: round(days.reduce((a, d) => a + d.cycles, 0) * scale, 1),
    avg_charge_price: round(buyPrice, 2),
    avg_discharge_price: round(sellPrice, 2),
    avg_spread_captured: round(sellPrice - buyPrice, 2),
    milp_days: days.filter((d) => d.usedMilp).length,
    monthly_revenue_per_kw: Object.fromEntries(Object.entries(monthly).map(([k, v]) => [k, round(v, 3)])),
    heatmap_net_mw: {
      months,
      hours: Array.from({ length: 24 }, (_, h) => h),
      values: months.map((m) => {
        const c = heat.get(m);
        return Array.from({ length: 24 }, (_, h) => (c?.n[h] ? round(c.sum[h] / c.n[h], 1) : 0));
      }),
    },
    da_rt_revenue_per_kw_year: round((daRt / kw) * scale, 2),
    da_rt_revenue_per_kw_period: round(daRt / kw, 2),
    da_da_revenue_per_kw_year: round((daDa / kw) * scale, 2),
    pf_revenue_per_kw_year_matched: round((pfMatched / kw) * scale, 2),
    value_of_perfect_foresight_per_kw_year: round(((pfMatched - daRt) / kw) * scale, 2),
    capture_rate: pfMatched > 0 ? round(daRt / pfMatched, 4) : null,
    da_days_matched: matched.length,
    da_losing_days: matched.filter((d) => d.daRtRevenue! < 0).length,
    da_cycles_per_year: round(matched.reduce((a, d) => a + d.daCycles!, 0) * scale, 1),
  };

  const run: Run = {
    meta: {
      location: p.location,
      year,
      market: 'RT15',
      power_mw: p.powerMw,
      duration_h: p.durationH,
      energy_mwh: energy,
      rte: p.rte,
      deg_cost_per_mwh: p.degCost,
      method: 'perfect-foresight energy arbitrage, solved one operating day at a time (in your browser, HiGHS WebAssembly)',
      price_series: 'ERCOT real-time 15-min settlement point price',
      efficiency_split: 'sqrt(rte) on charge and on discharge',
      soc_start_end_frac: p.soc0Frac ?? SOC0_FRAC,
      degradation: 'cost per MWh discharged',
      excludes: ['ancillary services', 'forecast error', 'transmission/interconnection costs', 'capacity fade'],
      first_day: first,
      last_day: last,
      days_solved: days.length,
      skipped_days: skippedDays,
    },
    metrics,
    daily: {
      date: days.map((d) => d.date),
      revenue: days.map((d) => round(d.revenue, 2)),
      cycles: days.map((d) => round(d.cycles, 3)),
      da_rt_revenue: days.map((d) => (d.daRtRevenue === null ? null : round(d.daRtRevenue, 2))),
    },
  };
  return { params: p, days, skippedDays, daSkippedDays, run };
}
