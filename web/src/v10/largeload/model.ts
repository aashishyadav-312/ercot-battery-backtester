// Pure model for the Large load page (V10 Step 3): turns the sizing maths (../sizing) and the solver's results into what the page
// shows. No React, no fetching. Every number the page prints is built here or in ../sizing from price files, the solver or config.
import { centralHour } from '../../custom/prices';
import { LARGE_LOAD, LL_COSTS, LL_FOURCP, LL_FRAME, LL_PROXY, LL_RULES } from '../config/largeload';
import {
  configCosts, coverDuration, curtailYear, mid, sizeBattery, summarizeYears,
  type CurtailYear, type CurtailSummary, type Size, type Trigger, type VerdictInputs, type PriceSeries,
} from '../sizing';
import { COVER_EPS_MWH, STRIP_WEEKS } from './config';
import type { LargeLoadParams } from './address';

// ------------------------------------------------------------------ curtailment by year

export interface YearView {
  year: number;
  curtail: CurtailYear;
  /** Last local date with a price (YYYY-MM-DD), for a year to date. */
  through: string;
}

/** One year's curtailment from a real-time series. */
export function yearView(year: number, series: PriceSeries, trigger: Trigger, lmw: number, fmw: number): YearView {
  const curtail = curtailYear(series, { trigger, lmw, fmw });
  const lastMs = series.startMs + Math.max(0, series.price.length - 1) * series.stepMs;
  return { year, curtail, through: centralHour(lastMs).date };
}

/** Event windows for the solver: each run of curtailed intervals, as [start, end) in UTC ms. */
export function windowsOf(c: CurtailYear): [number, number][] {
  const step = c.stepHours * 3_600_000;
  const out: [number, number][] = [];
  let from = -1;
  for (let i = 0; i <= c.flags.length; i++) {
    const on = i < c.flags.length && c.flags[i] === 1;
    if (on && from < 0) from = i;
    if (!on && from >= 0) {
      out.push([c.startMs + from * step, c.startMs + i * step]);
      from = -1;
    }
  }
  return out;
}

export interface Strip {
  cells: StripCell[];
  weeks: number;
  /** Month starts as week-column positions, for the labels above the strip. */
  months: { label: string; col: number }[];
}
export interface StripCell {
  date: string;
  col: number;
  row: number;
  /** Curtailed hours that day. */
  hours: number;
  /** The price file does not reach this day (a year to date). */
  noData: boolean;
  /** Index into the year's events of the events that touch this day. */
  events: number[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const MONTH_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Local date, YYYY-MM-DD, of a UTC ms. */
export const localDate = (ms: number): string => centralHour(ms).date;

/** One cell per day of the year (weeks across, Sunday on top), coloured by curtailed hours. */
export function buildStrip(v: YearView): Strip {
  const c = v.curtail;
  const hours = new Map<string, number>();
  const evs = new Map<string, number[]>();
  const stepMs = c.stepHours * 3_600_000;
  for (let i = 0; i < c.flags.length; i++) {
    if (!c.flags[i]) continue;
    const d = localDate(c.startMs + i * stepMs);
    hours.set(d, (hours.get(d) ?? 0) + c.stepHours);
  }
  c.events.forEach((e, k) => {
    const first = localDate(e.startMs);
    const last = localDate(e.startMs + e.spanHours * 3_600_000 - 1);
    for (let t = Date.parse(`${first}T12:00:00Z`); t <= Date.parse(`${last}T12:00:00Z`); t += 86_400_000) {
      const d = new Date(t).toISOString().slice(0, 10);
      const l = evs.get(d) ?? [];
      l.push(k);
      evs.set(d, l);
    }
  });
  const jan1 = new Date(Date.UTC(v.year, 0, 1));
  const lead = jan1.getUTCDay();
  const cells: StripCell[] = [];
  const months: Strip['months'] = [];
  for (let d = 0; d < 366; d++) {
    const dt = new Date(Date.UTC(v.year, 0, 1 + d));
    if (dt.getUTCFullYear() !== v.year) break;
    const date = `${v.year}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
    const col = Math.floor((d + lead) / 7);
    const row = (d + lead) % 7;
    if (dt.getUTCDate() === 1) months.push({ label: MONTH_LABEL[dt.getUTCMonth()], col });
    cells.push({ date, col, row, hours: hours.get(date) ?? 0, noData: date > v.through, events: evs.get(date) ?? [] });
  }
  return { cells, weeks: Math.min(STRIP_WEEKS, Math.max(...cells.map((x) => x.col)) + 1), months };
}

/** "Jul 14, 5:30 pm" in Central time. */
export function eventTimeLabel(ms: number): string {
  const h = centralHour(ms);
  const mins = Math.round(((ms % 3_600_000) + 3_600_000) % 3_600_000 / 60_000);
  const hh = h.hour % 12 === 0 ? 12 : h.hour % 12;
  const [, mo, da] = h.date.split('-').map(Number);
  return `${MONTH_LABEL[mo - 1]} ${da}, ${hh}${mins ? `:${pad(mins)}` : ''} ${h.hour < 12 ? 'am' : 'pm'}`;
}

// ------------------------------------------------------------------ size

export interface Sized {
  years: YearView[];
  summary: CurtailSummary;
  coverH: number;
  size: Size;
}

export function sizeFor(years: YearView[], p: Pick<LargeLoadParams, 'lmw' | 'fmw' | 'bh' | 'bs' | 'cov'>): Sized | null {
  if (!years.length) return null;
  const summary = summarizeYears(years.map((y) => y.curtail));
  const coverH = coverDuration(summary.spans, p.cov);
  const size = sizeBattery({ lmw: p.lmw, fmw: p.fmw, bh: p.bh, bs: p.bs, coverH });
  return { years, summary, coverH, size };
}

// ------------------------------------------------------------------ earnings by reserve floor

export interface FloorResult {
  /** Reserve floor, percent of the battery's energy. */
  rf: number;
  /** Energy earnings, $ a year (annualised for a year to date). */
  energyUsd: number;
  /** Ancillary services, $ a year; 0 unless allowed and a stack exists for this node. */
  ancillaryUsd: number;
  /** 4CP charges avoided, $ a year. */
  fourCpUsd: number;
  /** Curtailed energy the battery served and could not serve, MWh (the days of the year solved). */
  servedMwh: number;
  shortMwh: number;
}

export const floorTotal = (f: FloorResult): number => f.energyUsd + f.ancillaryUsd + f.fourCpUsd;
/** Share of the curtailed energy the battery served from storage at this floor (1 when nothing was curtailed). */
export const servedShare = (f: FloorResult): number => (f.servedMwh + f.shortMwh > COVER_EPS_MWH ? f.servedMwh / (f.servedMwh + f.shortMwh) : 1);

/** Earnings as a share of the yearly capital charge; a hair above or below zero reads as zero. */
export const shareOfCapital = (total: number, capital: number): number => {
  const x = capital > 0 ? total / capital : 0;
  return Math.abs(x) < 0.005 ? 0 : x;
};

// ------------------------------------------------------------------ verdict

export interface VerdictArgs {
  p: Pick<LargeLoadParams, 'lmw' | 'fmw' | 'vom' | 'wait'>;
  size: Size;
  summary: CurtailSummary;
  earningsUsdYr: number;
  fourCpUsdYr: number;
}

/** Inputs for `verdict()` and `swings()`: config mid costs, the sized battery, the chosen floor's earnings. */
export function verdictInputs(a: VerdictArgs): VerdictInputs {
  return {
    lmw: a.p.lmw,
    fmw: a.p.fmw,
    batteryMw: a.size.mw,
    batteryMwh: a.size.mwh,
    ...configCosts('mid'),
    earningsUsdYr: a.earningsUsdYr,
    fourCpUsdYr: a.fourCpUsdYr,
    genEnergyMwh: a.summary.energyShortMwh.mean,
    vomUsdPerMwMonth: a.p.vom,
    waitMonths: a.p.wait,
  };
}

// ------------------------------------------------------------------ the frame sentence

/**
 * What a battery earned as a share of its installed cost: the Modo fleet average (config) over the installed cost per kW at the
 * sized battery's length, as a range over the cost range. Never typed in the UI.
 */
export function earnShareRange(hoursAtFullPower: number): { low: number; high: number } | null {
  const perKwYr = LL_FRAME.fleetRevenue.valueUsdPerKwMonth * 12;
  if (!(hoursAtFullPower > 0)) return null;
  const costLow = hoursAtFullPower * LL_COSTS.battery.lowUsdPerKwh;
  const costHigh = hoursAtFullPower * LL_COSTS.battery.highUsdPerKwh;
  return { low: perKwYr / costHigh, high: perKwYr / costLow };
}

/** The honest-frame sentence with {earnShare} filled from `earnShareRange`. Without a battery length it leaves the share out. */
export function frameText(hoursAtFullPower: number): string {
  const t = LL_FRAME.honest.text;
  const r = earnShareRange(hoursAtFullPower);
  const share = r ? `${(r.low * 100).toFixed(1)}% to ${(r.high * 100).toFixed(1)}%` : 'a small share';
  return t.replace('{earnShare}', share);
}

// ------------------------------------------------------------------ rules box

export interface RuleRow { key: string; title: string; text: string; citation?: string; sources: string[]; asOf: string; assumption: boolean }

const TITLES: Record<string, string> = {
  sb6Threshold: 'SB 6: what counts as a large load', sb6Backup: 'SB 6: backup generation', ercotCurtailment: 'ERCOT can order curtailment',
  pclr: 'Provisional Controllable Load Resource', colocation: 'Co-located sites and paid services',
  battery: 'Battery installed cost', generator: 'On-site generators', gasPrice: 'Gas price', fourCp: '4CP transmission rate', curtailmentProxy: 'Curtailment proxy',
  fleetRevenue: 'Fleet revenue in the sentence at the top', inputs: 'Input defaults, including the value of earlier power',
};

/** Every rule with its source and date, for the collapsed rules box. */
export function ruleRows(): RuleRow[] {
  return Object.entries(LL_RULES).map(([key, r]) => {
    const o = r as Record<string, unknown>;
    const sources = (Array.isArray(o.sources) ? o.sources : typeof o.source === 'string' ? [o.source] : []) as string[];
    return {
      key,
      title: TITLES[key] ?? key,
      text: String(o.text ?? ''),
      citation: typeof o.citation === 'string' ? o.citation : undefined,
      sources,
      asOf: String(o.asOf ?? ''),
      assumption: o.assumption === true,
    };
  });
}

/** The numbers the page leans on that are not rules: costs, gas, the 4CP rate, the proxy, the fleet revenue and the input defaults. */
export function assumptionRows(): RuleRow[] {
  const row = (key: string, o: Record<string, unknown>): RuleRow => ({
    key,
    title: TITLES[key] ?? key,
    text: String(o.text ?? ''),
    sources: (Array.isArray(o.sources) ? o.sources : typeof o.source === 'string' ? [o.source] : []) as string[],
    asOf: String(o.asOf ?? ''),
    assumption: o.assumption === true,
  });
  return [
    row('battery', LL_COSTS.battery),
    row('generator', LL_COSTS.generator),
    row('gasPrice', LL_COSTS.gasPrice),
    row('fourCp', LL_FOURCP),
    row('curtailmentProxy', LL_PROXY),
    row('fleetRevenue', LL_FRAME.fleetRevenue),
    row('inputs', LARGE_LOAD.inputs),
  ];
}

export { mid };
