// Verdict for a large load (V10 Step 2): annual cost per MW of firm compute covered, for a battery, on-site generators, and waiting
// for the grid. Pure functions. `CRF` comes from the economics module (1 / annuityFactor), so the capital charge matches Economics.
//
//   Battery    = (E x $/kWh_mid x CRF - earnings - 4CP avoided) / (lmw - fmw)
//   Generators = (P x capex_kW x CRF + fuel x energy served + O&M) / (lmw - fmw)
//   Wait       = value of earlier power ($/MW-month) x months until firm grid x CRF, per MW
//
// Fuel and variable O&M apply to the energy the generators serve (the curtailed energy), fixed O&M to P. Waiting costs a one-off
// sum (the value lost while the grid is not there). The battery's capital is also a one-off sum, which the CRF spreads over its life,
// so the wait is spread with the same CRF: all three options are then yearly costs on one scale. (V10 Step 5 changed this from the
// plan's "one year's worth", which set a one-off sum beside one year of a 20-year capital charge and favoured waiting by about 10x.)
import { annuityFactor, DEFAULTS } from '../../data/economics';
import { LL_COSTS } from '../config/largeload';
import { mid } from './size';

export type OptionKey = 'battery' | 'generators' | 'wait';
export const OPTION_LABEL: Record<OptionKey, string> = { battery: 'Battery', generators: 'Generators', wait: 'Wait for the grid' };

export interface VerdictInputs {
  /** Load and firm grid, MW. Firm compute covered = lmw - fmw. */
  lmw: number;
  fmw: number;
  /** Battery power (MW) and usable energy (MWh) from `sizeBattery`. */
  batteryMw: number;
  batteryMwh: number;
  batteryUsdPerKwh: number;
  /** Energy earnings and 4CP charges avoided at the chosen reserve floor, $ a year. */
  earningsUsdYr: number;
  fourCpUsdYr: number;
  genCapexUsdPerKw: number;
  genHeatRateBtuPerKwh: number;
  gasUsdPerMmbtu: number;
  genFixedOmUsdPerMwYr: number;
  genVarOmUsdPerMwh: number;
  /** Energy the generators serve in a year, MWh (the curtailed energy). */
  genEnergyMwh: number;
  /** Value of earlier power, $/MW-month, and months until the firm grid arrives. */
  vomUsdPerMwMonth: number;
  waitMonths: number;
  /** Discount rate and asset life for the capital charge. Default: the Economics defaults. */
  rate?: number;
  lifeYears?: number;
}

export type Bound = 'low' | 'mid' | 'high';

/** Capital recovery factor: the level yearly payment per $1 of capital. */
export function crf(rate: number, years: number): number {
  const a = annuityFactor(rate, Math.max(1, Math.round(years)));
  return a > 0 ? 1 / a : 0;
}

/** Cost parts from config at one bound: battery $/kWh, and the generator numbers (low is cheap, high is dear throughout). */
export function configCosts(bound: Bound): Pick<VerdictInputs, 'batteryUsdPerKwh' | 'genCapexUsdPerKw' | 'genHeatRateBtuPerKwh' | 'genFixedOmUsdPerMwYr' | 'genVarOmUsdPerMwh' | 'gasUsdPerMmbtu'> {
  const b = LL_COSTS.battery;
  const g = LL_COSTS.generator;
  const pick = (lo: number, hi: number) => (bound === 'low' ? lo : bound === 'high' ? hi : mid(lo, hi));
  return {
    batteryUsdPerKwh: pick(b.lowUsdPerKwh, b.highUsdPerKwh),
    genCapexUsdPerKw: pick(g.capexLowUsdPerKw, g.capexHighUsdPerKw),
    genHeatRateBtuPerKwh: pick(g.heatRateLowBtuPerKwh, g.heatRateHighBtuPerKwh),
    genFixedOmUsdPerMwYr: pick(g.fixedOmLowUsdPerMwYr, g.fixedOmHighUsdPerMwYr),
    genVarOmUsdPerMwh: pick(g.variableOmLowUsdPerMwh, g.variableOmHighUsdPerMwh),
    gasUsdPerMmbtu: LL_COSTS.gasPrice.defaultUsdPerMmbtu,
  };
}

export interface OptionCosts {
  /** $ per MW of firm compute covered, per year (the wait's one-off sum spread over the same life and rate). */
  battery: number;
  generators: number;
  wait: number;
}

export interface Breakdown {
  /** Yearly dollars before dividing by firm compute covered. */
  battery: { capital: number; earnings: number; fourCp: number; net: number };
  generators: { capital: number; fuel: number; fixedOm: number; variableOm: number; net: number };
  /** Firm compute covered, MW. */
  coveredMw: number;
}

export function optionCosts(x: VerdictInputs): { costs: OptionCosts; breakdown: Breakdown } {
  const rate = x.rate ?? DEFAULTS.discountRate;
  const life = x.lifeYears ?? DEFAULTS.lifeYears;
  const f = crf(rate, life);
  const coveredMw = Math.max(0, x.lmw - x.fmw);
  const per = (usd: number) => (coveredMw > 0 ? usd / coveredMw : Infinity);

  const batCapital = x.batteryMwh * 1000 * x.batteryUsdPerKwh * f;
  const batNet = batCapital - x.earningsUsdYr - x.fourCpUsdYr;

  const fuelUsdPerMwh = (x.genHeatRateBtuPerKwh / 1000) * x.gasUsdPerMmbtu; // BTU/kWh = 1/1000 MMBtu/MWh
  const genCapital = x.batteryMw * 1000 * x.genCapexUsdPerKw * f;
  const genFuel = fuelUsdPerMwh * x.genEnergyMwh;
  const genFixed = x.batteryMw * x.genFixedOmUsdPerMwYr;
  const genVar = x.genVarOmUsdPerMwh * x.genEnergyMwh;
  const genNet = genCapital + genFuel + genFixed + genVar;

  return {
    costs: { battery: per(batNet), generators: per(genNet), wait: x.vomUsdPerMwMonth * x.waitMonths * f },
    breakdown: {
      battery: { capital: batCapital, earnings: x.earningsUsdYr, fourCp: x.fourCpUsdYr, net: batNet },
      generators: { capital: genCapital, fuel: genFuel, fixedOm: genFixed, variableOm: genVar, net: genNet },
      coveredMw,
    },
  };
}

export interface Verdict {
  costs: OptionCosts;
  breakdown: Breakdown;
  /** Options from cheapest to dearest. */
  order: OptionKey[];
  cheapest: OptionKey;
  /** Cost of the next cheapest minus the cheapest, $/MW-yr. */
  gap: number;
  next: OptionKey;
}

export function verdict(x: VerdictInputs): Verdict {
  const { costs, breakdown } = optionCosts(x);
  const keys: OptionKey[] = ['battery', 'generators', 'wait'];
  // Stable order on ties: battery, generators, wait.
  const order = keys.map((k, i) => ({ k, i })).sort((a, b) => costs[a.k] - costs[b.k] || a.i - b.i).map((o) => o.k);
  return { costs, breakdown, order, cheapest: order[0], next: order[1], gap: costs[order[1]] - costs[order[0]] };
}

/** Numeric inputs the swing test moves, with a label for the page. */
export const SWING_INPUTS: { key: keyof VerdictInputs; label: string }[] = [
  { key: 'batteryUsdPerKwh', label: 'Battery cost' },
  { key: 'earningsUsdYr', label: 'Trading earnings' },
  { key: 'fourCpUsdYr', label: '4CP avoided' },
  { key: 'genCapexUsdPerKw', label: 'Generator cost' },
  { key: 'gasUsdPerMmbtu', label: 'Gas price' },
  { key: 'vomUsdPerMwMonth', label: 'Value of earlier power' },
  { key: 'waitMonths', label: 'Months until firm grid' },
  { key: 'rate', label: 'Discount rate' },
];

export interface SwingRow {
  key: keyof VerdictInputs;
  label: string;
  /** Winner when the input is lowered and raised by the step. */
  cheapestLow: OptionKey;
  cheapestHigh: OptionKey;
  /** Margin of the base winner over the best other option at low and high, $/MW-yr. Negative: the base winner lost. */
  marginLow: number;
  marginHigh: number;
  /** |marginHigh - marginLow|: how far the answer moves. */
  swing: number;
  flips: boolean;
}

/**
 * One-at-a-time swing, like the Economics tornado: each input moves down and up by `step` (relative) while the others stay put.
 * Rows come back largest swing first; `flips` is true when the cheapest option changes. The first row is "the input that would
 * change the answer most". Inputs that are zero are skipped (a relative move does nothing).
 */
export function swings(x: VerdictInputs, step = 0.2): SwingRow[] {
  if (x.lmw - x.fmw <= 0) return []; // nothing to cover: battery and generator costs are undefined
  const base = verdict(x);
  const winner = base.cheapest;
  const withInput = (key: keyof VerdictInputs, value: number): VerdictInputs => ({ ...x, [key]: value });
  const margin = (v: Verdict) => Math.min(...(['battery', 'generators', 'wait'] as OptionKey[]).filter((k) => k !== winner).map((k) => v.costs[k])) - v.costs[winner];
  const rows: SwingRow[] = [];
  for (const { key, label } of SWING_INPUTS) {
    const cur = (x[key] ?? (key === 'rate' ? DEFAULTS.discountRate : 0)) as number;
    if (!cur) continue;
    const lo = verdict(withInput(key, cur * (1 - step)));
    const hi = verdict(withInput(key, cur * (1 + step)));
    const mLo = margin(lo);
    const mHi = margin(hi);
    rows.push({
      key, label, cheapestLow: lo.cheapest, cheapestHigh: hi.cheapest, marginLow: mLo, marginHigh: mHi,
      swing: Math.abs(mHi - mLo), flips: lo.cheapest !== winner || hi.cheapest !== winner,
    });
  }
  return rows.sort((a, b) => b.swing - a.swing);
}
