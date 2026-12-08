// Best length and range across years (PLAN_V6 Step 9). Pure functions: what a run says about revenue, the per-duration table
// and its best length, the low / mid / high years, and the revenue-source choice in the address. The page only draws them.
import type { Run } from '../../data/types';
import { compute, type Assumptions, type Outputs } from '../../data/economics';
import { parseRevParams, withRevParams, type PlanSource, type RevParams, type RevSource } from '../../v4/revenueSource';

/* ------------------------------------------------------------------ what a run says */

/** The figures Economics needs from one backtest run, per kW. */
export interface RunRevenue {
  /** Perfect foresight, $/kW-yr (annualized when the period is not a whole year). */
  pf: number;
  /** Day-ahead plan settled in real time, $/kW-yr; null when the run has no day-ahead prices. */
  da: number | null;
  cyclesPf: number;
  cyclesDa: number | null;
  annualized: boolean;
  /** First and last day the run covers. */
  first: string;
  last: string;
}

export function runRevenue(run: Run): RunRevenue {
  const m = run.metrics;
  const days = run.daily.date;
  return {
    pf: m.revenue_per_kw_year,
    da: m.da_rt_revenue_per_kw_year ?? null,
    cyclesPf: m.cycles_per_year,
    cyclesDa: m.da_cycles_per_year ?? null,
    annualized: m.annualized,
    first: days[0] ?? '',
    last: days[days.length - 1] ?? '',
  };
}

/** Revenue and cycles for the chosen strategy. The day-ahead plan falls back to perfect foresight when the run has none. */
export function pick(r: RunRevenue, plan: PlanSource): { revenue: number; cycles: number } {
  if (plan === 'da' && r.da != null) return { revenue: r.da, cycles: r.cyclesDa ?? r.cyclesPf };
  return { revenue: r.pf, cycles: r.cyclesPf };
}

/* ------------------------------------------------------------------ best length */

export interface LengthRow {
  durationH: number;
  /** Modeled revenue before the haircut, $/kW-yr. */
  revenuePerKwYr: number;
  npv: number;
  irr: number | null;
  /** Energy cost, $/kWh, at which NPV is zero for this duration (with the power cost as typed). */
  breakevenPerKwh: number | null;
}

/** One row per duration that has a result, in duration order. */
export function lengthRows(results: { durationH: number; revenue?: RunRevenue }[], a: Assumptions, plan: PlanSource): LengthRow[] {
  return results
    .filter((r): r is { durationH: number; revenue: RunRevenue } => !!r.revenue)
    .map(({ durationH, revenue }) => {
      const { revenue: rev, cycles } = pick(revenue, plan);
      const out = compute(a, { durationH, revenuePerKwYr: rev, cyclesPerYear: cycles });
      return { durationH, revenuePerKwYr: rev, npv: out.npv, irr: out.irr, breakevenPerKwh: out.breakevenCapexPerKwh };
    })
    .sort((x, y) => x.durationH - y.durationH);
}

/** The duration with the highest NPV per kW; the shorter one on a tie. Null with no rows. */
export function bestLength(rows: LengthRow[]): LengthRow | null {
  let best: LengthRow | null = null;
  for (const r of rows) if (!best || r.npv > best.npv + 1e-9 || (Math.abs(r.npv - best.npv) <= 1e-9 && r.durationH < best.durationH)) best = r;
  return best;
}

/* ------------------------------------------------------------------ range across years */

export interface YearRevenue {
  year: number;
  revenue: number;
  cycles: number;
  /** A partial year, annualized by the run (365 / days covered). */
  partial: boolean;
  first: string;
  last: string;
}

export interface RangePoint {
  /** "2025", "2026 YTD, annualized", or "Mean of 2024 and 2025". */
  label: string;
  years: number[];
  revenue: number;
  cycles: number;
  partial: boolean;
}

export interface YearRange {
  low: RangePoint;
  mid: RangePoint;
  high: RangePoint;
  /** Every year, in year order. */
  years: YearRevenue[];
}

const yearLabel = (y: YearRevenue) => (y.partial ? `${y.year} YTD, annualized` : String(y.year));
const point = (y: YearRevenue): RangePoint => ({ label: yearLabel(y), years: [y.year], revenue: y.revenue, cycles: y.cycles, partial: y.partial });

/**
 * Lowest, middle and highest year by revenue. With an even number of years the middle is the mean of the two middle years, and
 * says so. A range of past years, not a probability: nothing here says how likely any of them is to come back.
 */
export function rangeAcrossYears(years: YearRevenue[]): YearRange | null {
  if (!years.length) return null;
  const sorted = [...years].sort((a, b) => a.revenue - b.revenue || a.year - b.year);
  const n = sorted.length;
  let mid: RangePoint;
  if (n % 2) mid = point(sorted[(n - 1) / 2]);
  else {
    const a = sorted[n / 2 - 1];
    const b = sorted[n / 2];
    const [x, y] = a.year < b.year ? [a, b] : [b, a];
    mid = {
      label: `Mean of ${yearLabel(x)} and ${yearLabel(y)}`, years: [x.year, y.year],
      revenue: (a.revenue + b.revenue) / 2, cycles: (a.cycles + b.cycles) / 2, partial: a.partial || b.partial,
    };
  }
  return { low: point(sorted[0]), mid, high: point(sorted[n - 1]), years: [...years].sort((a, b) => a.year - b.year) };
}

export interface RangeOutputs {
  low: Outputs;
  mid: Outputs;
  high: Outputs;
}

export function rangeOutputs(range: YearRange, a: Assumptions, durationH: number): RangeOutputs {
  const at = (p: RangePoint) => compute(a, { durationH, revenuePerKwYr: p.revenue, cyclesPerYear: p.cycles });
  return { low: at(range.low), mid: at(range.mid), high: at(range.high) };
}

/** Running sum of cash flows (undiscounted), index 0 = year 0. */
export function cumulative(flows: number[]): number[] {
  let s = 0;
  return flows.map((f) => (s += f));
}

/* ------------------------------------------------------------------ revenue source in the address */

/** The existing sources plus "Range across years" (`rev=range`). */
export type EconSource = RevSource | 'range';
export const RANGE_LABEL = 'Range across years';

export interface EconParams extends Omit<RevParams, 'rev'> { rev: EconSource }

export function parseEconParams(query: string): EconParams {
  const p = parseRevParams(query);
  return new URLSearchParams(query).get('rev') === 'range' ? { ...p, rev: 'range' } : p;
}

export const parseEconHash = (hash: string): EconParams => parseEconParams(hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '');

/** Write the choice into a hash, leaving every other parameter as it was (the existing writer, plus `rev=range`). */
export function withEconParams(hash: string, p: EconParams): string {
  const base = withRevParams(hash, { ...p, rev: p.rev === 'range' ? 'energy' : p.rev });
  if (p.rev !== 'range') return base;
  const qi = base.indexOf('?');
  const q = new URLSearchParams(qi < 0 ? '' : base.slice(qi + 1));
  q.set('rev', 'range');
  return `${qi < 0 ? base : base.slice(0, qi)}?${q}`;
}
