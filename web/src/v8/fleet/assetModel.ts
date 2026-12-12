// Fleet > Asset, pure parts: what one battery's page says, built from its file. No React, no window, so each rule is testable.
import { FORM_DEFAULTS, formQuery } from '../../custom/params';
import { MONTHS } from '../../data/format';
import { shiftDate } from '../../v6/day/dayModel';
import { outputMonths, type AssetDay, type AssetFile, type AssetMonth, type FleetIndex, type OutputFile } from './assetData';

/** The RTE and wear the opportunity is solved with (docs/PLAN_V8.md, "Opportunity and capture"), so the replay's optimal day matches it. */
export const OPPORTUNITY_RTE_PCT = 85;
export const OPPORTUNITY_WEAR = 0;

/** "Jul 2026" for `2026-07`. */
export const monthLabel = (m: string): string => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
/** "Jul" or "Jul '26" when the year differs from the first month shown. */
export const monthShort = (m: string): string => `${MONTHS[Number(m.slice(5, 7)) - 1]} '${m.slice(2, 4)}`;

/** Days in a `YYYY-MM` month. */
export const daysIn = (m: string): number => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();

/** Duration used for the optimal schedule: MWh / MW rounded to 0.25 h, within the Day replay's limits. Null energy gives the 2 h default and says so. */
export function assetDuration(a: Pick<AssetFile, 'mw' | 'mwh' | 'duration' | 'durSource'>): { durationH: number; assumed: boolean } {
  // The file's own length is what the opportunity was solved for; prefer it, so the replay's optimal day matches the scorecard.
  if (a.duration != null && a.duration > 0) return { durationH: Math.min(8, Math.max(0.5, a.duration)), assumed: a.durSource === 'assumed' };
  if (!(a.mw > 0) || a.mwh == null || !(a.mwh > 0)) return { durationH: 2, assumed: true };
  return { durationH: Math.min(8, Math.max(0.5, Math.round((a.mwh / a.mw) * 4) / 4)), assumed: false };
}

/**
 * `#/battery/day?...&asset=ID` for one day of one battery: its node, its size and length, the opportunity's RTE and wear, perfect
 * foresight. Null when the battery has no node (there are no prices to solve against).
 */
export function assetDayHash(a: Pick<AssetFile, 'id' | 'node' | 'mw' | 'mwh' | 'duration' | 'durSource'>, date: string): string | null {
  if (!a.node || !(a.mw > 0)) return null;
  const year = Number(date.slice(0, 4));
  const q = new URLSearchParams(formQuery({
    ...FORM_DEFAULTS, location: a.node, powerMw: Math.min(2000, Math.max(1, a.mw)), durationH: assetDuration(a).durationH,
    rtePct: OPPORTUNITY_RTE_PCT, degCost: OPPORTUNITY_WEAR, socPct: 0, startDate: `${year}-01-01`, endDate: `${year}-12-31`, strategy: 'pf',
  }));
  q.set('date', date);
  q.set('asset', a.id);
  return `#/battery/day?${q}`;
}

// ------------------------------------------------------------------ monthly view

const per = (v: number | null, mw: number): number | null => (v === null || !(mw > 0) ? null : v / (mw * 1000));

export interface MonthRow {
  month: string;
  /** $/kW-month. */
  energy: number | null;
  as: number | null;
  total: number | null;
  opportunity: number | null;
  capture: number | null;
  rank: number | null;
  rankPrev: number | null;
  /** Share of the month's days with data, 0 to 1; null when the file does not say. */
  coverage: number | null;
}

/**
 * Months for the charts, ascending. Per-kW energy and AS come from the dollar fields over MW x 1,000, so the bars add up to `perKw`
 * even if the file's own `perKw` is missing.
 */
export function monthRows(a: AssetFile): MonthRow[] {
  return a.months.map((m: AssetMonth) => {
    // The file's energy and AS dollars cover the days with data; perKw and opportunity are scaled to the full month. Scale the bars the
    // same way, so they add up to perKw.
    const scale = m.daysCovered !== null && m.daysInMonth !== null && m.daysCovered > 0 && m.daysCovered < m.daysInMonth ? m.daysInMonth / m.daysCovered : 1;
    const energy = per(m.energy, a.mw);
    const as = per(m.as, a.mw);
    return {
      month: m.month, energy: energy === null ? null : energy * scale, as: as === null ? null : as * scale,
      total: m.perKw ?? (energy !== null || as !== null ? ((energy ?? 0) + (as ?? 0)) * scale : per(m.total, a.mw) === null ? null : per(m.total, a.mw)! * scale),
      opportunity: m.opportunity, capture: m.capture, rank: m.rank, rankPrev: m.rankPrev,
      coverage: m.daysCovered !== null && m.daysInMonth ? Math.min(1, m.daysCovered / m.daysInMonth) : null,
    };
  });
}

/**
 * Every part month in one sentence (a battery with five part months used to get five near-identical sentences); null when all are whole.
 * A day is missing either because ERCOT has not posted it or because the battery was not running, so the sentence names neither.
 */
export function coverageSummary(rows: MonthRow[]): string | null {
  const part = rows.filter((r) => r.coverage !== null && r.coverage < 1);
  if (!part.length) return null;
  const list = part.map((r) => `${monthLabel(r.month)} (${Math.round((r.coverage as number) * 100)}%)`).join(', ');
  return `Some months have data for only part of their days: ${list}. Their per-kW figures are scaled up to a full month from the days with data.`;
}

export interface Headline {
  month: string;
  perKw: number | null;
  capture: number | null;
  rank: number | null;
  rankPrev: number | null;
  /** Batteries ranked in that month; null when unknown. */
  of: number | null;
  /** Rank places gained since the month before (positive is up). */
  moved: number | null;
  energyShare: number | null;
}

/** The latest month's numbers for the tiles. `of` is the number of batteries ranked that month when the fleet file for it is known. */
export function headline(rows: MonthRow[], of: number | null = null): Headline | null {
  const r = rows[rows.length - 1];
  if (!r) return null;
  const moved = r.rank !== null && r.rankPrev !== null ? r.rankPrev - r.rank : null;
  const e = r.energy, s = r.as;
  return { month: r.month, perKw: r.total, capture: r.capture, rank: r.rank, rankPrev: r.rankPrev, of, moved, energyShare: e !== null && s !== null && e + s > 0 ? e / (e + s) : null };
}

/** "Up 3 places", "Down 1 place", "Same rank"; null when last month's rank is not known. */
export function movedText(moved: number | null): string | null {
  if (moved === null) return null;
  if (moved === 0) return 'Same rank as last month';
  const n = Math.abs(moved);
  return `${moved > 0 ? 'Up' : 'Down'} ${n} ${n === 1 ? 'place' : 'places'} since last month`;
}

/** A one-sentence read of the latest month, built from its numbers. */
export function sentence(a: AssetFile, h: Headline): string {
  const usd = (v: number) => `$${v.toFixed(2)}`;
  const parts: string[] = [];
  if (h.perKw !== null) parts.push(`${monthLabel(h.month)}: an estimated ${usd(h.perKw)} per kW`);
  if (h.capture !== null) parts.push(`${Math.round(h.capture * 100)}% of what its node offered a battery this length`);
  if (h.rank !== null) parts.push(`rank ${h.rank}${h.of ? ` of ${h.of}` : ''}`);
  return parts.length ? `${a.name}. ${parts.join(', ')}.` : `${a.name}: no estimate for ${monthLabel(h.month)}.`;
}

// ------------------------------------------------------------------ calendar

export interface CalendarDay {
  date: string;
  /** Estimated $ for the day (energy plus AS); null when the day has no data (ERCOT has not posted it). */
  total: number | null;
  perKw: number | null;
  /** The day has 15-minute output on the site, so it can be replayed. */
  replay: boolean;
}

export interface CalendarMonth { month: string; /** Weekday of the 1st, 0 = Sunday. */ offset: number; days: CalendarDay[] }

/** A day's estimated revenue: energy plus ancillary services; null when both are missing. */
export function dayTotal(d: AssetDay | undefined): number | null {
  if (!d || (d.energy === null && d.as === null)) return null;
  return (d.energy ?? 0) + (d.as ?? 0);
}

/** One block per published month, one cell per day. `window` is the months with 15-minute output. */
export function calendarMonths(a: AssetFile, months: string[], window: string[]): CalendarMonth[] {
  return months.map((m) => {
    const n = daysIn(m);
    const days: CalendarDay[] = Array.from({ length: n }, (_, i) => {
      const date = `${m}-${String(i + 1).padStart(2, '0')}`;
      const total = dayTotal(a.daily[date]);
      return { date, total, perKw: per(total, a.mw), replay: total !== null && window.includes(m) };
    });
    return { month: m, offset: new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)).getUTCDay(), days };
  });
}

/** Colour level of a day cell, 0 to 1 (square root, so ordinary days stay visible next to a spike). Negative or missing days are 0. */
export function cellLevel(total: number | null, max: number): number {
  return total === null || !(max > 0) || total <= 0 ? 0 : Math.sqrt(Math.min(1, total / max));
}

/** Dates that can be replayed: the days of the output window that have a daily estimate, ascending. */
export function replayDates(a: AssetFile, index: Pick<FleetIndex, 'months'> | null): string[] {
  const window = outputMonths(index);
  return Object.keys(a.daily).filter((d) => window.includes(d.slice(0, 7)) && dayTotal(a.daily[d]) !== null).sort();
}

/** The `n` best days among `dates`, best first. */
export function bestActualDays(a: AssetFile, dates: string[], n = 10): { date: string; revenue: number }[] {
  return dates
    .map((date) => ({ date, revenue: dayTotal(a.daily[date]) }))
    .filter((d): d is { date: string; revenue: number } => d.revenue !== null)
    .sort((x, y) => y.revenue - x.revenue || (x.date < y.date ? -1 : 1))
    .slice(0, n);
}

/** First and last date of the output window (first day of the oldest month to last day of the newest), or null with no months. */
export function windowRange(index: Pick<FleetIndex, 'months'> | null): { first: string; last: string } | null {
  const w = outputMonths(index);
  if (!w.length) return null;
  const last = w[w.length - 1];
  return { first: `${w[0]}-01`, last: `${last}-${String(daysIn(last)).padStart(2, '0')}` };
}

// ------------------------------------------------------------------ actual output on the Day replay

export interface ActualDay { netMw: (number | null)[]; socMwh: (number | null)[]; /** Intervals with data. */ covered: number }

/** The actual output laid on the replay's own interval starts (UTC ms), so the chart can draw both on one axis. Gaps stay null. */
export function alignActual(out: OutputFile, t: number[]): ActualDay {
  const t0 = Date.parse(out.t0);
  const step = out.stepMin * 60_000;
  const net: (number | null)[] = [];
  const soc: (number | null)[] = [];
  let covered = 0;
  for (const ms of t) {
    const i = Math.round((ms - t0) / step);
    const n = i >= 0 && i < out.netMw.length ? out.netMw[i] ?? null : null;
    const s = i >= 0 && i < out.socMwh.length ? out.socMwh[i] ?? null : null;
    net.push(n);
    soc.push(s);
    if (n !== null) covered++;
  }
  return { netMw: net, socMwh: soc, covered };
}

/** Why a day has no actual line: a short sentence, or null when it has data. */
export function noActualReason(date: string, index: Pick<FleetIndex, 'months'> | null, outputState: 'idle' | 'loading' | 'ready' | 'missing', actual: ActualDay | null): string | null {
  if (actual && actual.covered > 0) return null;
  const window = outputMonths(index);
  if (index && !window.includes(date.slice(0, 7))) {
    const r = windowRange(index);
    return r ? `Actual output is kept for the latest ${window.length} published months (${monthLabel(window[0])} to ${monthLabel(window[window.length - 1])}), so there is none for ${date}.` : null;
  }
  if (outputState === 'missing') return 'There is no output file for this battery in that month (it may not have been running yet).';
  if (outputState === 'ready') return 'ERCOT has not posted this operating day, so there is no actual output for it.';
  return null;
}

export interface DayCompare {
  /** Estimated actual energy revenue for the day, $. */
  actual: number | null;
  /** Estimated actual ancillary revenue for the day, $. */
  actualAs: number | null;
  /** Actual energy over the optimal schedule's revenue; null when the optimal earns nothing. */
  share: number | null;
  mwhOut: number | null;
  mwhIn: number | null;
}

/** The "Actual (estimate)" line beside the optimal total. */
export function dayCompare(day: AssetDay | undefined, optimal: number): DayCompare {
  const actual = day?.energy ?? null;
  return { actual, actualAs: day?.as ?? null, share: actual !== null && optimal > 0 ? actual / optimal : null, mwhOut: day?.mwhOut ?? null, mwhIn: day?.mwhIn ?? null };
}

/** A date is inside the page's window of days that can be opened. */
export function neighborReplay(date: string, dir: 1 | -1, dates: string[]): string | null {
  return (dir === 1 ? dates.find((d) => d > date) : [...dates].reverse().find((d) => d < date)) ?? null;
}

/** Every date from the first to the last of `dates` (a calendar strip with the unposted days in it). */
export function stripDates(first: string, last: string): string[] {
  const out: string[] = [];
  for (let d = first, n = 0; d <= last && n < 400; d = shiftDate(d, 1), n++) out.push(d);
  return out;
}

/** The line under a battery's name that says where its name and owner come from, or null when an EIA-860M unit names it. */
export function identityNote(a: Pick<AssetFile, 'matched' | 'identity' | 'confidence'>): string | null {
  const likely = a.confidence === 'medium' ? 'Likely match (the ERCOT code abbreviates the queue project name)' : null;
  if (a.matched) return likely;
  if (a.identity === 'ercot') return `${likely ?? 'Named from ERCOT records'}; no EIA-860M unit, so size is from telemetry`;
  return 'Owner and size not matched to a public inventory';
}
