// Deal maths, part 4: everything the Deal view shows, in one call. Inputs are the node's range (from the v7 report), the battery
// assumptions (data/economics.ts) and the finance terms (finance.json). No React, no data loading. Plan: docs/PLAN_V11.md.
import { sanitize, type Assumptions } from '../../data/economics';
import { FIN_DEBT, FIN_FIELDS } from '../config/finance';
import { beatShare, haircutSeries, merchantSeries, tolledSeries, type MerchantKey } from './cases';
import { sizeDebt, type DebtSize } from './debt';
import { equityReturns, netCapexPerKw, solveToll, type EquityResult } from './returns';

export type DebtKey = 'tolled' | 'p50' | 'p90';
export type EquityKey = 'tolled' | MerchantKey;
export type MerchantSizing = 'min' | 'p50' | 'p90';

/** The finance terms of a deal. Fractions, not percents; spreads in fractions too (0.0425 = 425 bps). */
export interface DealTerms {
  /** Toll offer, $ per kW-month, and its term in years. */
  tollPerKwMonth: number;
  tollTermYears: number;
  /** Lender haircut on the merchant P50 case, fraction. */
  haircut: number;
  /** Required coverage: tolled revenue, merchant P50 (after haircut), merchant P90. */
  dscrTolled: number;
  dscrP50: number;
  dscrP90: number;
  tenorYears: number;
  /** Base rate and the two margins, as fractions. All-in rate = base + margin. */
  baseRate: number;
  spreadTolled: number;
  spreadMerchant: number;
  /** Tax credit and equity discount rate, fractions. */
  itc: number;
  discountRate: number;
  /**
   * Which merchant test sizes the merchant loan. 'min' (default) takes the lesser of the two, the way a lender applies both a P50
   * coverage test and a P90 cap; 'p50' or 'p90' uses that test alone.
   */
  merchantSized: MerchantSizing;
}

/** What the v7 range supplies. `totals` (sorted resampled years, $/kW-yr) is only needed for the beat share. */
export interface DealRange {
  p90: number;
  p50: number;
  p10: number;
  totals?: ArrayLike<number>;
}

export interface DealInput {
  range: DealRange;
  durationH: number;
  /** Battery assumptions (capex, O&M, life, decline, fade, augmentation). Their itc, discountRate and haircut are replaced by the terms. */
  assumptions: Assumptions;
  terms: DealTerms;
}

export interface DealResult {
  /** Revenue by year (index 0 = year 1), $/kW. `p50Lender` has the haircut off. */
  series: { p90: number[]; p50: number[]; p10: number[]; p50Lender: number[]; toll: number[] };
  netCapex: number;
  debt: Record<DebtKey, DebtSize>;
  /**
   * The merchant test that sets the merchant loan: the lesser of P50 after the haircut and P90 when sizing on both, else the one picked.
   * The tolled case is a different deal with its own loan, so it is never the binding case.
   */
  bindingCase: 'p50' | 'p90';
  /** True when the tolled debt is set by a year after the toll ends, so a higher toll would not raise it. */
  tolledTailBinds: boolean;
  /** Debt shown beside cost: capacity over the cost after the tax credit, per case. */
  debtShare: Record<DebtKey, number>;
  equity: Record<EquityKey, EquityResult>;
  /** Share of resampled years in which merchant revenue beat a year of the toll; null with no resampled years. */
  beatShare: number | null;
  /** Toll at which tolled equity NPV equals merchant P50 equity NPV; null when no toll up to the search limit does. */
  breakEvenToll: number | null;
}

/** Term defaults from the finance config: the numbers the Deal form starts with. */
export function defaultTerms(tollPerKwMonth: number): DealTerms {
  const f = FIN_FIELDS;
  return {
    tollPerKwMonth,
    tollTermYears: f.tollTerm.default,
    haircut: f.haircutPct.default / 100,
    dscrTolled: f.dscrTolled.default,
    dscrP50: f.dscrP50.default,
    dscrP90: f.dscrP90.default,
    tenorYears: f.tenor.default,
    baseRate: f.baseRatePct.default / 100,
    spreadTolled: f.spreadTolledBps.default / 10_000,
    spreadMerchant: f.spreadMerchantBps.default / 10_000,
    itc: f.itcPct.default / 100,
    discountRate: f.discountPct.default / 100,
    merchantSized: FIN_DEBT.sizedCase.default as MerchantSizing,
  };
}

export function evaluateDeal({ range, durationH, assumptions, terms }: DealInput): DealResult {
  // The Economics haircut is replaced: merchant equity cases take the range as it is; only the lender case is cut.
  const a = sanitize({ ...assumptions, haircut: 0, itc: terms.itc, discountRate: terms.discountRate });
  const om = a.omPerKwYr;
  const merchant = { p90: merchantSeries(a, range.p90), p50: merchantSeries(a, range.p50), p10: merchantSeries(a, range.p10) };
  const p50Lender = haircutSeries(merchant.p50, terms.haircut);
  const toll = tolledSeries(terms.tollPerKwMonth, terms.tollTermYears, merchant.p90);
  const tollEquity = tolledSeries(terms.tollPerKwMonth, terms.tollTermYears, merchant.p50);
  const cash = (rev: number[]) => rev.map((v) => v - om);
  const rateT = terms.baseRate + terms.spreadTolled;
  const rateM = terms.baseRate + terms.spreadMerchant;

  // Tolled debt: toll years at the contracted coverage; years after the toll are sized on the merchant P90 at its own coverage.
  const tollDscr = toll.map((_, i) => (i + 1 <= Math.round(terms.tollTermYears) ? terms.dscrTolled : terms.dscrP90));
  const debt: Record<DebtKey, DebtSize> = {
    tolled: sizeDebt(cash(toll), tollDscr, rateT, terms.tenorYears),
    p50: sizeDebt(cash(p50Lender), terms.dscrP50, rateM, terms.tenorYears),
    p90: sizeDebt(cash(merchant.p90), terms.dscrP90, rateM, terms.tenorYears),
  };
  const bindingCase: 'p50' | 'p90' = terms.merchantSized === 'min' ? (debt.p50.debt < debt.p90.debt ? 'p50' : 'p90') : terms.merchantSized;
  const netCapex = netCapexPerKw(a, durationH);
  const debtShare = { tolled: debt.tolled.debt / netCapex, p50: debt.p50.debt / netCapex, p90: debt.p90.debt / netCapex } as Record<DebtKey, number>;

  const ctx = { durationH, assumptions: a, discountRate: terms.discountRate, tenor: terms.tenorYears };
  const mDebt = debt[bindingCase];
  const merchantEq = (rev: number[]) => equityReturns({ ...ctx, revenue: rev, debt: mDebt.debt, rate: rateM });
  const equity: Record<EquityKey, EquityResult> = {
    tolled: equityReturns({ ...ctx, revenue: tollEquity, debt: debt.tolled.debt, rate: rateT }),
    p90: merchantEq(merchant.p90),
    p50: merchantEq(merchant.p50),
    p10: merchantEq(merchant.p10),
  };

  // Break-even: tolled equity NPV (its own toll, its own debt) against merchant P50 equity NPV.
  const tolledNpvAt = (price: number) => {
    const t = tolledSeries(price, terms.tollTermYears, merchant.p90);
    const e = tolledSeries(price, terms.tollTermYears, merchant.p50);
    const d = sizeDebt(cash(t), tollDscr, rateT, terms.tenorYears);
    return equityReturns({ ...ctx, revenue: e, debt: d.debt, rate: rateT }).npv;
  };

  return {
    series: { ...merchant, p50Lender, toll },
    netCapex,
    debt,
    bindingCase,
    tolledTailBinds: debt.tolled.bindingYear != null && debt.tolled.bindingYear > Math.round(terms.tollTermYears),
    debtShare,
    equity,
    beatShare: range.totals ? beatShare(range.totals, terms.tollPerKwMonth) : null,
    breakEvenToll: solveToll(tolledNpvAt, equity.p50.npv),
  };
}
