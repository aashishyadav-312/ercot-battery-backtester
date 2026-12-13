// What the Deal page prints: the address turned into assumptions and terms, one `evaluateDeal` call, and the plain sentences that sit
// beside the numbers. Pure, so every sentence is testable. No number is typed here: values come from the range, the config or the maths.
import type { Assumptions } from '../../data/economics';
import { usd } from '../../data/format';
import { startingToll } from './cases';
import { evaluateDeal, defaultTerms, type DealRange, type DealResult, type DealTerms } from './deal';
import type { DealParams } from './address';
import { BPS, MONTHS, PERCENT } from './config';

const CASE_PHRASE = { tolled: 'tolled', p50: 'merchant P50 after the haircut', p90: 'merchant P90 (downside)' } as const;

export type { DebtKey, EquityKey } from './deal';
import type { DebtKey } from './deal';

/** Battery assumptions from the form. The haircut and tax credit are the terms' (Deal replaces Economics' own). */
export function assumptionsOf(p: DealParams): Assumptions {
  return {
    costPerKwh: p.ck, omPerKwYr: p.om, augCostPerKwh: p.ac, augYear: p.ay, lifeYears: p.life,
    discountRate: p.dr / PERCENT, itc: p.itc / PERCENT, haircut: 0, decline: p.dc / PERCENT,
    powerCostPerKw: p.pk, fade: p.fd / PERCENT,
  };
}

/** The toll the page shows: the typed one, or the starting toll for the node (finance.json toll.price). */
export const tollOf = (p: DealParams, range: DealRange | null): number => p.tp ?? (range ? startingToll(range.p90) : defaultTerms(0).tollPerKwMonth);

/** Finance terms from the form. */
export function termsOf(p: DealParams, toll: number): DealTerms {
  return {
    tollPerKwMonth: toll, tollTermYears: p.tt, haircut: p.hc / PERCENT,
    dscrTolled: p.dt, dscrP50: p.d5, dscrP90: p.d9, tenorYears: p.tn,
    baseRate: p.br / PERCENT, spreadTolled: p.st / BPS, spreadMerchant: p.sm / BPS,
    itc: p.itc / PERCENT, discountRate: p.dr / PERCENT, merchantSized: p.sz,
  };
}

/** Where "My numbers" starts before anything is typed: the node's P50 to the dollar, or zero with no range. */
export const myStart = (report: DealRange | null): number => (report ? Math.round(report.p50) : 0);

/** The range the deal is read against. "My numbers" is one yearly figure for all three cases, with no resampled years. */
export function rangeFor(p: DealParams, report: DealRange | null): DealRange | null {
  if (p.src === 'my') {
    const v = p.rv ?? myStart(report);
    return { p90: v, p50: v, p10: v };
  }
  return report;
}

export interface DealView {
  range: DealRange;
  toll: number;
  terms: DealTerms;
  assumptions: Assumptions;
  result: DealResult;
  /** The debt case the DSCR table shows. */
  tableCase: DebtKey;
}

export function viewDeal(p: DealParams, report: DealRange | null): DealView | null {
  const range = rangeFor(p, report);
  if (!range) return null;
  const toll = tollOf(p, range);
  const terms = termsOf(p, toll);
  const assumptions = assumptionsOf(p);
  const result = evaluateDeal({ range, durationH: p.rd, assumptions, terms });
  return { range, toll, terms, assumptions, result, tableCase: p.dk ?? result.bindingCase };
}

// ------------------------------------------------------------------ words

const share = (v: number) => `${Math.round(v * PERCENT)}%`;

/** "In 62% of resampled years, merchant revenue beat this toll." The share is of resampled past years, not a probability. */
export function beatText(s: number | null, years: number | null): string {
  if (s === null) return 'The share of years that beat the toll needs a range from history. With your own numbers there is one figure, so there is nothing to resample.';
  return `In ${share(s)} of resampled years, merchant revenue beat this toll.${years ? ` These are rearranged past years from ${years} years of prices, not a probability.` : ''}`;
}

/** The toll against the three merchant years, in one sentence of facts. No advice. */
export function tollLine(v: DealView): string {
  const yearly = v.toll * MONTHS;
  const r = v.range;
  const below = yearly < r.p90 ? 'below' : yearly > r.p10 ? 'above' : 'between';
  const where = below === 'below' ? 'below the P90 (downside) year' : below === 'above' ? 'above the P10 (upside) year' : 'between the P90 (downside) and P10 (upside) years';
  return `A toll of ${usd(v.toll, 2)}/kW-month pays ${usd(yearly, 0)}/kW-yr for ${v.terms.tollTermYears} years. Merchant year one is ${usd(r.p90, 0)} at P90 (downside), ${usd(r.p50, 0)} at P50 and ${usd(r.p10, 0)} at P10 (upside), so the toll sits ${where}.`;
}

export function breakEvenText(x: number | null, max: number): string {
  if (x === null) return `No toll up to ${usd(max, 0)}/kW-month brings tolled equity NPV up to merchant P50 equity NPV.`;
  if (x === 0) return 'Tolled equity NPV is at or above merchant P50 equity NPV even with no toll payment, at these inputs.';
  return `Tolled equity NPV equals merchant P50 equity NPV at ${usd(x, 2)}/kW-month, both discounted at the equity rate in the form.`;
}

/** The note a visitor needs when a higher toll does not raise tolled debt (Step 1 `tolledTailBinds`). */
export function tailText(v: DealView): string | null {
  if (!v.result.tolledTailBinds) return null;
  const yr = v.result.debt.tolled.bindingYear;
  return `A higher toll would not raise tolled debt here. Year ${yr} comes after the ${v.terms.tollTermYears}-year toll ends, so it is sized on merchant P90 revenue and sets the payment. A longer toll or a shorter tenor changes that.`;
}

export function debtText(v: DealView): string {
  const d = v.result.debt;
  const k = v.result.bindingCase;
  const s = v.result.debtShare;
  const how = v.terms.merchantSized === 'min'
    ? `The ${CASE_PHRASE[k]} test is the lower of the two merchant tests, so it sets the merchant loan`
    : `The merchant loan is sized on the ${CASE_PHRASE[k]} test alone`;
  return `${how}: ${usd(d[k].debt, 0)}/kW, ${share(s[k])} of the cost after the tax credit. With the toll, the loan is ${usd(d.tolled.debt, 0)}/kW, ${share(s.tolled)}.`;
}

export function returnsText(v: DealView): string {
  const e = v.result.equity;
  const irr = (x: number | null) => (x === null ? 'none' : `${(x * PERCENT).toFixed(1)}%`);
  return `Equity IRR is ${irr(e.tolled.irr)} tolled and ${irr(e.p50.irr)} merchant P50 (${irr(e.p90.irr)} at P90, ${irr(e.p10.irr)} at P10), before income tax.`;
}

/** Required coverage as the form has it, for the DSCR table caption. */
export const coverageNote = (t: DealTerms): string =>
  `Required coverage: tolled ${t.dscrTolled}x, merchant P50 ${t.dscrP50}x, merchant P90 ${t.dscrP90}x. These are the form's values; the defaults and their sources are below.`;
