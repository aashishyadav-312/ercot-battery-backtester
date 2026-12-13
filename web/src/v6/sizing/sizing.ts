// Best length (PLAN_V6 Step 9). Pure functions: what a run says about revenue and the per-duration table and its best length.
// The page only draws them. (v11 Step 3 removed the v6 "Range across years" (lowest, middle and highest past year), the day-ahead
// plan and full stack revenue sources, and their address parameters `rev` and `src`: the Deal view reads the v7 range instead.)
import type { Run } from '../../data/types';
import { compute, type Assumptions } from '../../data/economics';

/* ------------------------------------------------------------------ what a run says */

/** The figures Economics needs from one backtest run, per kW. */
export interface RunRevenue {
  /** Perfect foresight, $/kW-yr (annualized when the period is not a whole year). */
  pf: number;
  cyclesPf: number;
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
    cyclesPf: m.cycles_per_year,
    annualized: m.annualized,
    first: days[0] ?? '',
    last: days[days.length - 1] ?? '',
  };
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
export function lengthRows(results: { durationH: number; revenue?: RunRevenue }[], a: Assumptions): LengthRow[] {
  return results
    .filter((r): r is { durationH: number; revenue: RunRevenue } => !!r.revenue)
    .map(({ durationH, revenue }) => {
      const out = compute(a, { durationH, revenuePerKwYr: revenue.pf, cyclesPerYear: revenue.cyclesPf });
      return { durationH, revenuePerKwYr: revenue.pf, npv: out.npv, irr: out.irr, breakevenPerKwh: out.breakevenCapexPerKwh };
    })
    .sort((x, y) => x.durationH - y.durationH);
}

/** The duration with the highest NPV per kW; the shorter one on a tie. Null with no rows. */
export function bestLength(rows: LengthRow[]): LengthRow | null {
  let best: LengthRow | null = null;
  for (const r of rows) if (!best || r.npv > best.npv + 1e-9 || (Math.abs(r.npv - best.npv) <= 1e-9 && r.durationH < best.durationH)) best = r;
  return best;
}

/** Running sum of cash flows (undiscounted), index 0 = year 0. */
export function cumulative(flows: number[]): number[] {
  let s = 0;
  return flows.map((f) => (s += f));
}
