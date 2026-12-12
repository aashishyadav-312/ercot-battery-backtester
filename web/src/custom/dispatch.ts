// Single-day battery dispatch LP, a port of model/dispatch.py to highs-js.
//
//   max  sum_t price_t * (d_t - c_t) * dt  -  deg_cost * sum_t d_t * dt
//   s.t. 0 <= c_t, d_t <= P,  c_t + d_t <= P,  0 <= soc_t <= E
//        soc_{t+1} = soc_t + c_t * eta * dt - d_t / eta * dt,   eta = sqrt(rte)
//        soc_0 = soc_T = soc0_frac * E
//
// When the LP charges and discharges in the same interval (possible only at
// prices at or below zero), the day is re-solved as a MILP with a
// charge-or-discharge binary on each interval priced at or below zero, stopping
// at a 0.01% gap or 10 s, and keeping the best schedule found.
//
// The model is built exactly as PuLP hands it to HiGHS: columns sorted by name
// (c_*, d_*, m_*, soc_*, as strings), rows in the order Python adds them, and
// the maximization passed as minimizing the negated objective. Python's highspy
// and this package both run HiGHS 1.15.1, so the same model gives the same
// vertex, which keeps results equal even on days with tied optima.
//
// V10 adds two optional inputs for a large load's backup battery. Without them nothing below changes.
//   socMinMwh    reserve floor: soc at the end of interval t is at least floor_t. The day's start charge is raised
//                to the floor that applies at its start and end.
//   mustServeMw  load the battery carries from storage in interval t: no charging then and discharge of at least
//                that much. Served energy earns nothing (it is the load's, not a sale) but wears the battery.
//                When storage runs short the shortfall is allowed at a very high price instead of failing the
//                day, so an event the battery cannot cover shows up as energy short. A day that ends in an event
//                ends only as full as the battery can have recharged since, not back at its start charge.
import type { Highs } from 'highs';

export const TOL = 1e-6;
export const MILP_GAP = 1e-4;
export const MILP_TIME_LIMIT_S = 10;
/** $/MWh charged on served load left uncovered; far above any ERCOT price so the solver never trades cover for revenue. */
export const SHORT_PENALTY = 100_000;

const MODEL_OPTIMAL = 7;
const SOLUTION_FEASIBLE = 2;

export interface DayResult {
  charge: Float64Array;
  discharge: Float64Array;
  /** State of charge at the end of each interval. */
  soc: Float64Array;
  revenue: number;
  grossRevenue: number;
  degradationCost: number;
  energyChargedMwh: number;
  energyDischargedMwh: number;
  cycles: number;
  usedMilp: boolean;
  /** Only with mustServeMw: MW of the load carried from storage, MWh of it, and MWh left uncovered. */
  servedMw?: Float64Array;
  servedMwh?: number;
  shortMwh?: number;
}

/** Optional V10 inputs. Arrays have one entry per interval. */
export interface DayExtras {
  /** One value for every interval, or one per interval: minimum state of charge at the end of the interval, MWh. */
  socMinMwh?: number | ArrayLike<number>;
  /** MW of load the battery must carry in each interval (0 where none). */
  mustServeMw?: ArrayLike<number>;
}

interface Battery {
  dt: number;
  powerMw: number;
  energyMwh: number;
  eta: number;
  degCost: number;
  soc0: number;
  /** Floor per interval (end of interval), or null. */
  floor: Float64Array | null;
  /** Lowest end-of-day charge: the start charge, or less only as far as an event at the end of the day allows. */
  endLo: number;
  mustServe: Float64Array | null;
}

function solve(highs: Highs, prices: ArrayLike<number>, b: Battery, exclusive: boolean) {
  const n = prices.length;
  const { dt, powerMw: P, energyMwh: E, eta, degCost, soc0 } = b;
  const binaries: number[] = [];
  if (exclusive) for (let t = 0; t < n; t++) if (prices[t] <= 0) binaries.push(t);

  // Column order: PuLP sorts variables by name.
  const names: string[] = [];
  for (let t = 0; t < n; t++) names.push(`c_${t}`, `d_${t}`);
  for (const t of binaries) names.push(`m_${t}`);
  for (let t = 0; t <= n; t++) names.push(`soc_${t}`);
  const serving: number[] = [];
  if (b.mustServe) for (let t = 0; t < n; t++) if (b.mustServe[t] > 0) serving.push(t);
  for (const t of serving) names.push(`u_${t}`);
  names.sort();
  const col = new Map(names.map((name, i) => [name, i]));
  const ci = (t: number) => col.get(`c_${t}`)!;
  const di = (t: number) => col.get(`d_${t}`)!;
  const si = (t: number) => col.get(`soc_${t}`)!;
  const mi = (t: number) => col.get(`m_${t}`)!;
  const ui = (t: number) => col.get(`u_${t}`)!;

  const numCols = names.length;
  const colCost = new Float64Array(numCols);
  const colLower = new Float64Array(numCols);
  const colUpper = new Float64Array(numCols);
  const integrality = new Int32Array(numCols);
  for (let t = 0; t < n; t++) {
    const p = Number(prices[t]);
    colCost[ci(t)] = -(-p * dt); // PuLP passes -1 * objective coefficient
    colCost[di(t)] = -(p * dt - degCost * dt);
    colUpper[ci(t)] = P;
    colUpper[di(t)] = P;
  }
  for (let t = 0; t <= n; t++) colUpper[si(t)] = E;
  if (b.floor) for (let t = 0; t < n; t++) colLower[si(t + 1)] = b.floor[t];
  for (const t of serving) {
    colUpper[ci(t)] = 0; // no grid charging while the load is on storage
    colUpper[ui(t)] = b.mustServe![t];
    colCost[ui(t)] = SHORT_PENALTY * dt;
  }
  for (const t of binaries) {
    colUpper[mi(t)] = 1;
    integrality[mi(t)] = highs.constants.variableType.integer;
  }

  // Rows in the order model/dispatch.py adds them.
  const starts = [0];
  const indices: number[] = [];
  const values: number[] = [];
  const rowLower: number[] = [];
  const rowUpper: number[] = [];
  const row = (entries: [number, number][], lo: number, hi: number) => {
    for (const [j, v] of entries) {
      indices.push(j);
      values.push(v);
    }
    starts.push(indices.length);
    rowLower.push(lo);
    rowUpper.push(hi);
  };
  const inf = highs.infinity;
  row([[si(0), 1]], soc0, soc0);
  row([[si(n), 1]], b.endLo, soc0);
  for (let t = 0; t < n; t++) {
    row([[si(t + 1), 1], [si(t), -1], [ci(t), -(eta * dt)], [di(t), dt / eta]], 0, 0);
    row([[ci(t), 1], [di(t), 1]], -inf, P);
  }
  for (const t of binaries) {
    row([[ci(t), 1], [mi(t), -P]], -inf, 0);
    row([[di(t), 1], [mi(t), P]], -inf, P);
  }
  for (const t of serving) row([[di(t), 1], [ui(t), 1]], b.mustServe![t], inf);

  const model = highs.createModel({
    numCols,
    numRows: rowLower.length,
    sense: highs.constants.objectiveSense.minimize,
    colCost,
    colLower,
    colUpper,
    rowLower,
    rowUpper,
    matrix: { format: 'csr', numRows: rowLower.length, numCols, starts, indices, values },
    ...(binaries.length ? { integrality } : {}),
  });
  try {
    model.options.set({ output_flag: false }); // the Wasm build is single-threaded, like threads=1 in Python
    if (exclusive) model.options.set({ mip_rel_gap: MILP_GAP, time_limit: MILP_TIME_LIMIT_S });
    const { modelStatus } = model.run();
    const ok =
      modelStatus === MODEL_OPTIMAL ||
      (exclusive && Number(model.info.get('primal_solution_status')) === SOLUTION_FEASIBLE);
    if (!ok) throw new Error(`Dispatch solve failed: model status ${modelStatus}`);
    const x = model.getSolution().colValue;
    const pick = (idx: (t: number) => number, count: number) => {
      const out = new Float64Array(count);
      for (let t = 0; t < count; t++) out[t] = x[idx(t)];
      return out;
    };
    return { charge: pick(ci, n), discharge: pick(di, n), soc: pick(si, n + 1) };
  } finally {
    model.dispose();
  }
}

/** Optimal perfect-foresight dispatch for one day; same arguments and results as optimize_day in Python. */
export function optimizeDay(
  highs: Highs,
  prices: ArrayLike<number>,
  dtHours: number,
  powerMw: number,
  energyMwh: number,
  rte = 0.85,
  degCostPerMwh = 0,
  soc0Frac = 0.5,
  extras: DayExtras = {},
): DayResult {
  const n = prices.length;
  if (n === 0) throw new Error('prices must be non-empty');
  for (let t = 0; t < n; t++) if (!Number.isFinite(prices[t])) throw new Error('prices contain NaN or inf');
  if (!(rte > 0 && rte <= 1)) throw new Error('rte must be in (0, 1]');
  if (!(powerMw > 0 && energyMwh > 0 && dtHours > 0)) throw new Error('power, energy and dt must be positive');
  if (!(soc0Frac >= 0 && soc0Frac <= 1)) throw new Error('soc0Frac must be in [0, 1]');

  const { floor, mustServe } = checkExtras(extras, n, powerMw, energyMwh);
  const soc0 = startCharge(soc0Frac * energyMwh, floor);
  // An event at the end of the day leaves the battery only as full as it can have recharged since; otherwise the day
  // ends where it started, as before.
  let endCap = Infinity;
  if (mustServe) {
    const gain = powerMwCharge(powerMw, rte, dtHours);
    for (let t = 0; t < n; t++) endCap = mustServe[t] > 0 ? 0 : endCap + gain;
  }
  const endLo = Math.min(soc0, endCap);
  const battery: Battery = {
    dt: dtHours,
    powerMw,
    energyMwh,
    eta: Math.sqrt(rte),
    degCost: degCostPerMwh,
    soc0,
    floor,
    endLo,
    mustServe,
  };
  let { charge, discharge, soc } = solve(highs, prices, battery, false);
  let usedMilp = false;
  for (let t = 0; t < n; t++) if (charge[t] > TOL && discharge[t] > TOL) usedMilp = true;
  if (usedMilp) ({ charge, discharge, soc } = solve(highs, prices, battery, true));

  // Clean solver noise so tiny values don't count as dispatch.
  let gross = 0;
  let charged = 0;
  let discharged = 0;
  let servedMw: Float64Array | undefined;
  let servedSum = 0;
  let shortSum = 0;
  if (mustServe) servedMw = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    if (charge[t] < TOL) charge[t] = 0;
    if (discharge[t] < TOL) discharge[t] = 0;
    // Served load is not a sale: only the discharge above it earns the price.
    const served = mustServe ? Math.min(mustServe[t], discharge[t]) : 0;
    if (servedMw) {
      servedMw[t] = served;
      servedSum += served;
      shortSum += mustServe![t] - served;
    }
    gross += prices[t] * (discharge[t] - served - charge[t]) * dtHours;
    charged += charge[t];
    discharged += discharge[t];
  }
  charged *= dtHours;
  discharged *= dtHours;
  const deg = degCostPerMwh * discharged;
  return {
    charge,
    discharge,
    soc: soc.subarray(1),
    revenue: gross - deg,
    grossRevenue: gross,
    degradationCost: deg,
    energyChargedMwh: charged,
    energyDischargedMwh: discharged,
    cycles: discharged / energyMwh,
    usedMilp,
    ...(servedMw ? { servedMw, servedMwh: servedSum * dtHours, shortMwh: shortSum * dtHours } : {}),
  };
}

/** The day's start charge: the given one, raised to the floor where the day starts and ends. */
export function startCharge(soc0Mwh: number, floor: ArrayLike<number> | null): number {
  return floor ? Math.max(soc0Mwh, floor[0], floor[floor.length - 1]) : soc0Mwh;
}

const powerMwCharge = (powerMw: number, rte: number, dtHours: number) => powerMw * Math.sqrt(rte) * dtHours;

function checkExtras(extras: DayExtras, n: number, powerMw: number, energyMwh: number) {
  let floor: Float64Array | null = null;
  if (extras.socMinMwh !== undefined) {
    const m = extras.socMinMwh;
    if (typeof m !== 'number' && m.length !== n) throw new Error('socMinMwh needs one value per interval');
    floor = Float64Array.from({ length: n }, (_, t) => (typeof m === 'number' ? m : m[t]));
    for (const v of floor) if (!(v >= 0 && v <= energyMwh + TOL)) throw new Error('socMinMwh must be between 0 and the energy');
    for (let t = 0; t < n; t++) floor[t] = Math.min(floor[t], energyMwh);
  }
  let mustServe: Float64Array | null = null;
  if (extras.mustServeMw) {
    if (extras.mustServeMw.length !== n) throw new Error('mustServeMw needs one value per interval');
    mustServe = Float64Array.from(extras.mustServeMw);
    for (const v of mustServe) if (!(v >= 0 && v <= powerMw + TOL)) throw new Error('mustServeMw must be between 0 and the power');
    if (!mustServe.some((v) => v > 0)) mustServe = null;
  }
  return { floor, mustServe };
}

/**
 * Reserve floor per interval for a battery that must also carry a load: `floorMwh` everywhere except where it
 * carries the load (floor 0), and after an event only as high as the battery can have recharged from empty
 * (so a floor never makes a day infeasible). `serving` flags the intervals of the load.
 */
export function floorSchedule(floorMwh: number, serving: ArrayLike<number>, powerMw: number, rte: number, dtHours: number): Float64Array {
  const n = serving.length;
  const out = new Float64Array(n);
  const gain = powerMwCharge(powerMw, rte, dtHours);
  let reach = Infinity;
  for (let t = 0; t < n; t++) {
    if (serving[t] > 0) {
      reach = 0;
      out[t] = 0;
    } else {
      reach += gain;
      out[t] = Math.min(floorMwh, reach);
    }
  }
  return out;
}
