// One day in detail (Day replay): prices, both schedules and state of charge by 15-minute interval.
// Solved with the same code as the year run (runner.solveDay), so the day's totals equal its row there.
import type { Highs } from 'highs';
import { startCharge } from '../../custom/dispatch';
import { SOC0_FRAC, dayExtras, daySlices, solveDay, type CustomParams, type DaySupport, type PriceTransform } from '../../custom/runner';
import type { PriceFile } from '../../custom/prices';

export interface DayInterval {
  /** UTC ms at the start of the interval. */
  t: number;
  /** Real-time price, $/MWh (after the what-if, if any). */
  rt: number;
  /** Day-ahead price of the hour, $/MWh; null when the day has no usable day-ahead prices. */
  da: number | null;
  chargeMw: number;
  dischargeMw: number;
  /** State of charge at the end of the interval. */
  socMwh: number;
  /** Net revenue of the interval, $: price x (discharge - charge) x 0.25 h, less degradation on discharge. */
  revenue: number;
  /** Only with a must-serve load: MW of the load carried from storage (part of dischargeMw, not a sale), and MW left uncovered. */
  serveMw?: number;
  shortMw?: number;
}

export interface DayDetail {
  date: string;
  /** Perfect foresight. */
  intervals: DayInterval[];
  /** Day-ahead plan, settled at real-time prices; null when the plan skipped the day. */
  plan: Omit<DayInterval, 't' | 'rt' | 'da'>[] | null;
  totals: { pf: number; plan: number | null; cycles: number };
  /** State of charge at the start of the day (and, by rule, at its end), MWh. */
  socStartMwh: number;
}

const RT_DT = 0.25;
const PER_HOUR = 4;

/** Detail of one local day. Throws when the day is outside the files or has too many missing prices to solve. */
export function solveDayDetail(highs: Highs, files: PriceFile[], p: CustomParams, date: string, transform?: PriceTransform, support?: DaySupport): DayDetail {
  const [slice] = daySlices(files, date, date);
  if (!slice) throw new Error(`No prices for ${date}`);
  const solved = solveDay(highs, slice, p, transform, support);
  if (!solved) throw new Error(`Too many missing prices on ${date} to solve it`);
  const { row, rtPrices, rtStartMs, pf, plan } = solved;
  const step = slice.file.rt.stepMs;
  const energy = p.powerMw * p.durationH;
  const extras = dayExtras(support, p, rtStartMs, step, rtPrices.length);
  const baseStart = (p.soc0Frac ?? SOC0_FRAC) * energy;
  const floor = extras?.socMinMwh;
  const socStartMwh = startCharge(baseStart, floor === undefined ? null : typeof floor === 'number' ? [floor] : floor);
  const planStartMwh = support?.reserve ? Math.max(baseStart, support.reserve.floorFrac * energy) : baseStart;

  const intervals: DayInterval[] = Array.from(rtPrices, (price, i) => {
    const serve = pf.servedMw?.[i];
    return {
      t: rtStartMs + i * step,
      rt: price,
      da: plan ? plan.daPrices[Math.floor(i / PER_HOUR)] : null,
      chargeMw: pf.charge[i],
      dischargeMw: pf.discharge[i],
      socMwh: pf.soc[i],
      // Served load is not a sale; degradation is charged on all discharge.
      revenue: (price * (pf.discharge[i] - (serve ?? 0) - pf.charge[i]) - p.degCost * pf.discharge[i]) * RT_DT,
      ...(serve !== undefined ? { serveMw: serve, shortMw: (extras!.mustServeMw as ArrayLike<number>)[i] - serve } : {}),
    };
  });

  let planRows: DayDetail['plan'] = null;
  if (plan) {
    // The hourly plan held for each of the hour's four intervals, settled at the real-time price.
    // Degradation is charged on net discharge, as runner.daScheduleDay does.
    const eta = Math.sqrt(p.rte);
    let soc = planStartMwh;
    planRows = Array.from(rtPrices, (price, i) => {
      const h = Math.floor(i / PER_HOUR);
      const c = plan.schedule.charge[h];
      const d = plan.schedule.discharge[h];
      const net = d - c;
      soc += (c * eta - d / eta) * RT_DT;
      return { chargeMw: c, dischargeMw: d, socMwh: Math.min(energy, Math.max(0, soc)), revenue: (price * net - p.degCost * Math.max(net, 0)) * RT_DT };
    });
  }

  return {
    date,
    intervals,
    plan: planRows,
    totals: { pf: row.revenue, plan: row.daRtRevenue, cycles: row.cycles },
    socStartMwh,
  };
}
