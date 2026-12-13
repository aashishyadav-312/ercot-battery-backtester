import { describe, expect, it } from 'vitest';
import { readParams } from './address';
import { beatShare, startingToll } from './cases';
import { evaluateDeal } from './deal';
import { assumptionsOf, beatText, breakEvenText, debtText, myStart, rangeFor, termsOf, tollLine, tailText, viewDeal } from './model';

// docs/PLAN_V7.md test vector: P90 44.20, P50 52.30, P10 62.40 ($/kW-yr).
const RANGE = { p90: 44.2, p50: 52.3, p10: 62.4, totals: Float64Array.from([40, 44.2, 48, 52.3, 56, 62.4, 70, 80]) };
const P = (q = '') => readParams(`#/battery/deal?loc=X&rd=2${q}`);

describe('viewDeal', () => {
  it('is the Step 1 maths on the form: same inputs, same numbers', () => {
    const p = P('&tp=3&tt=7');
    const v = viewDeal(p, RANGE)!;
    const direct = evaluateDeal({ range: RANGE, durationH: 2, assumptions: assumptionsOf(p), terms: termsOf(p, 3) });
    expect(v.result).toEqual(direct);
    expect(v.toll).toBe(3);
  });

  it('starts the toll at the downside year over twelve when none is typed, and says so through the address (tp is null)', () => {
    const v = viewDeal(P(), RANGE)!;
    expect(v.toll).toBe(startingToll(RANGE.p90));
    expect(v.toll * 12).toBeLessThanOrEqual(RANGE.p90);
  });

  it('counts the beat share on the resampled years, strictly above a year of the toll', () => {
    const v = viewDeal(P('&tp=4'), RANGE)!; // 48 a year: 52.3, 56, 62.4, 70, 80 beat it
    expect(v.result.beatShare).toBe(5 / 8);
    expect(v.result.beatShare).toBe(beatShare(RANGE.totals, 4));
  });

  it('has no view with no range, and "my numbers" is one figure for all three cases with no beat share', () => {
    expect(viewDeal(P(), null)).toBeNull();
    const my = viewDeal(P('&src=my&rv=90'), null)!;
    expect(my.range).toEqual({ p90: 90, p50: 90, p10: 90 });
    expect(my.result.beatShare).toBeNull();
    expect(viewDeal(P('&src=my'), null)!.range.p50).toBe(0);
    expect(viewDeal(P('&src=my'), RANGE)!.range.p50).toBe(myStart(RANGE));
    expect(rangeFor(P('&src=my&rv=90'), RANGE)!.p10).toBe(90);
  });

  it('shows the table of the binding case unless one is picked', () => {
    const v = viewDeal(P('&tp=3'), RANGE)!;
    expect(v.tableCase).toBe(v.result.bindingCase);
    expect(viewDeal(P('&tp=3&dk=tolled'), RANGE)!.tableCase).toBe('tolled');
  });
});

describe('words', () => {
  it('says the beat share is a share of resampled years, not a probability', () => {
    const t = beatText(0.625, 3);
    expect(t).toContain('In 63% of resampled years, merchant revenue beat this toll.');
    expect(t).toMatch(/not a probability/);
    expect(beatText(null, null)).toMatch(/needs a range/);
  });

  it('places the toll against the three merchant years without advice', () => {
    const below = tollLine(viewDeal(P('&tp=3'), RANGE)!); // 36 a year
    expect(below).toContain('$36/kW-yr for 7 years');
    expect(below).toContain('below the P90 (downside) year');
    expect(tollLine(viewDeal(P('&tp=4.5'), RANGE)!)).toContain('between the P90 (downside) and P10 (upside) years');
    expect(tollLine(viewDeal(P('&tp=6'), RANGE)!)).toContain('above the P10 (upside) year');
    for (const w of ['should', 'recommend', 'advise', 'forecast', 'predict']) expect(below.toLowerCase()).not.toContain(w);
  });

  it('names the merchant test that sets the merchant loan, and gives the tolled loan on its own', () => {
    const v = viewDeal(P('&tp=3'), RANGE)!;
    const t = debtText(v);
    expect(t).toMatch(/Of the two merchant tests, .* gives the smaller loan, so it sets the merchant loan/);
    expect(t).toContain('The tolled case supports');
    expect(debtText(viewDeal(P('&tp=3&sz=p90'), RANGE)!)).toMatch(/uses the P90 \(downside\) test alone/);
  });

  it('names the break-even toll, a free toll and the search limit', () => {
    expect(breakEvenText(7.25, 100)).toContain('$7.25/kW-month');
    expect(breakEvenText(0, 100)).toMatch(/no toll payment/);
    expect(breakEvenText(null, 100)).toContain('$100/kW-month');
  });

  it('says a higher toll does not raise tolled debt when a year after the toll sets it, and nothing otherwise', () => {
    const v = viewDeal(P('&tp=5'), RANGE)!;
    expect(v.result.tolledTailBinds).toBe(true); // 7-year toll, 15-year debt: the tail binds at the defaults
    expect(tailText(v)).toMatch(/A higher toll would not raise tolled debt here/);
    const longToll = viewDeal(P('&tp=5&tt=20&tn=10'), RANGE)!;
    expect(longToll.result.tolledTailBinds).toBe(false);
    expect(tailText(longToll)).toBeNull();
  });
});
