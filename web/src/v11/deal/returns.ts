// Deal maths, part 3: equity cash flows, NPV, IRR and the break-even toll. Reuses npv and irr from data/economics.ts.
import { augmentationInYear, installedPerKw, irr, npv, sanitize, type Assumptions } from '../../data/economics';
import { levelPayment } from './debt';

export interface EquityInput {
  /** Revenue for years 1..life, $/kW. */
  revenue: number[];
  /** Debt taken, $/kW, and its terms. Zero debt means an all-equity case. */
  debt: number;
  rate: number;
  tenor: number;
  durationH: number;
  assumptions: Assumptions;
  /** Equity discount rate as a fraction. */
  discountRate: number;
}

export interface EquityResult {
  /** Index 0 = year 0 (equity put in, negative), then year 1..life after operating cost, augmentation and debt payments. */
  flows: number[];
  npv: number;
  /** Null when no rate makes NPV zero (flows never change sign) or when there is no equity at year 0. */
  irr: number | null;
  /** Debt actually used: never more than the cost after the tax credit. */
  debt: number;
  /** Equity put in at year 0, $/kW. */
  equity: number;
  /** Level yearly debt payment, $/kW. */
  payment: number;
  /** Cost after the tax credit, $/kW. */
  netCapex: number;
}

export const netCapexPerKw = (input: Assumptions, durationH: number) => {
  const a = sanitize(input);
  return installedPerKw(a, durationH) * (1 - a.itc);
};

/** Equity flows for one revenue series with one loan. Debt is capped at the cost after the tax credit. */
export function equityReturns(e: EquityInput): EquityResult {
  const a = sanitize(e.assumptions);
  const netCapex = netCapexPerKw(a, e.durationH);
  const tenor = Math.min(Math.max(0, Math.round(e.tenor)), a.lifeYears);
  const debt = Math.min(Math.max(0, e.debt), netCapex);
  const payment = levelPayment(debt, e.rate, tenor);
  const flows = [-(netCapex - debt)];
  for (let t = 1; t <= a.lifeYears; t++) {
    const cf = (e.revenue[t - 1] ?? 0) - a.omPerKwYr - augmentationInYear(a, e.durationH, t) - (t <= tenor ? payment : 0);
    flows.push(cf);
  }
  return { flows, npv: npv(e.discountRate, flows), irr: netCapex - debt > 1e-9 ? irr(flows) : null, debt, equity: netCapex - debt, payment, netCapex };
}

/**
 * Toll ($ per kW-month) at which `npvAt(toll)` equals `target`, by bisection on [0, max] to better than half a cent, then rounded
 * to the cent. Zero when even a free toll reaches the target; null when `max` still falls short. Needs `npvAt` to rise with the toll.
 */
export function solveToll(npvAt: (toll: number) => number, target: number, max = 100): number | null {
  if (npvAt(0) >= target) return 0;
  if (npvAt(max) < target) return null;
  let lo = 0;
  let hi = max;
  for (let i = 0; i < 80 && hi - lo > 1e-6; i++) {
    const mid = (lo + hi) / 2;
    if (npvAt(mid) >= target) hi = mid;
    else lo = mid;
  }
  return Math.round(((lo + hi) / 2) * 100) / 100;
}
