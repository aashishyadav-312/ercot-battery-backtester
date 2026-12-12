import { describe, expect, it } from 'vitest';
import { FORM_DEFAULTS, fitRange, formQuery, parseForm, precomputedKey, toParams, type Coverage } from './params';

const coverage: Coverage[] = [2024, 2025, 2026].flatMap((year) =>
  ['HB_HOUSTON', 'RUSSEKST_RN'].map((location) => ({
    location, year, first: `${year}-01-01`, last: year === 2026 ? '2026-10-31' : `${year}-12-31`,
  })),
);

describe('custom-run URL parameters', () => {
  it('round-trips every input through the URL', () => {
    const f = { location: 'RUSSEKST_RN', powerMw: 50, durationH: 1.5, rtePct: 88.5, degCost: 7.25, socPct: 50, startDate: '2024-06-01', endDate: '2024-08-31', strategy: 'da' as const };
    expect(parseForm(formQuery(f), coverage)).toEqual(f);
  });

  it('falls back to defaults for an empty or unreadable query', () => {
    // The default year is the latest on file, to date: the end is cut to the last day with prices.
    const ytd = { ...FORM_DEFAULTS, endDate: '2026-10-31' };
    expect(parseForm('', coverage)).toEqual(ytd);
    expect(parseForm('loc=NOWHERE&mw=abc&dur=&strat=zzz', coverage)).toEqual(ytd);
    expect(parseForm('', [])).toEqual(FORM_DEFAULTS);
  });

  it('clamps out-of-range numbers', () => {
    const f = parseForm('mw=0&dur=20&rte=120&deg=-5&soc=140', coverage);
    expect([f.powerMw, f.durationH, f.rtePct, f.degCost, f.socPct]).toEqual([1, 8, 100, 0, 100]);
  });

  it('opens the full year when a top-bar link carries only `year`', () => {
    const f = parseForm('loc=HB_HOUSTON&dur=4&year=2024&deg=0', coverage);
    expect([f.startDate, f.endDate, f.durationH, f.degCost]).toEqual(['2024-01-01', '2024-12-31', 4, 0]);
  });

  it('keeps the range inside one year with prices', () => {
    expect(fitRange('HB_HOUSTON', '2026-03-01', '2026-12-31', coverage)).toEqual({ startDate: '2026-03-01', endDate: '2026-10-31' });
    expect(fitRange('HB_HOUSTON', '2025-11-01', '2026-02-01', coverage)).toEqual({ startDate: '2025-11-01', endDate: '2025-12-31' });
    expect(fitRange('HB_HOUSTON', '2025-05-01', '2025-04-01', coverage)).toEqual({ startDate: '2025-05-01', endDate: '2025-05-01' });
    // A year with no prices falls back to the default year (the latest on file), cut to the days it has.
    expect(fitRange('HB_HOUSTON', '2019-01-01', '2019-12-31', coverage)).toEqual({ startDate: '2026-01-01', endDate: '2026-10-31' });
  });

  it('converts percent to a fraction for the solver', () => {
    expect(toParams({ ...FORM_DEFAULTS, rtePct: 90 }).rte).toBeCloseTo(0.9, 12);
    expect(toParams({ ...FORM_DEFAULTS, socPct: 25 }).soc0Frac).toBeCloseTo(0.25, 12);
  });

  it('opens links from before the start-charge input with an empty battery, as the model runs', () => {
    expect(parseForm('loc=HB_HOUSTON&mw=100&dur=2&rte=85&deg=10', coverage).socPct).toBe(0);
  });

  it('recognizes inputs that match a precomputed result', () => {
    const full25 = { ...FORM_DEFAULTS, startDate: '2025-01-01', endDate: '2025-12-31' };
    expect(precomputedKey(full25)).toMatchObject({ location: 'HB_HOUSTON', year: 2025, duration: 2, deg: 10 });
    expect(precomputedKey({ ...full25, powerMw: 250 })).toMatchObject({ duration: 2 }); // power only scales totals
    expect(precomputedKey({ ...full25, durationH: 1.5 })).toBeNull();
    expect(precomputedKey({ ...full25, rtePct: 90 })).toBeNull();
    expect(precomputedKey({ ...full25, socPct: 50 })).toBeNull();
    expect(precomputedKey({ ...FORM_DEFAULTS, degCost: 5 })).toBeNull();
  });
});
