import { describe, expect, it } from 'vitest';
import type { DayRow } from '../../custom/runner';
import { monthlyFromDays, reportYears, valuesFromReport, type RangeReport } from './monthly';

const day = (date: string, revenue: number, daRt: number | null = revenue): DayRow => ({
  date, revenue, grossRevenue: revenue, degradationCost: 0, energyChargedMwh: 0, energyDischargedMwh: 0, cycles: 1, usedMilp: false, intervals: 288,
  daRtRevenue: daRt, daDaRevenue: daRt, daCycles: 1,
});
const range = (year: number, month: number, from: number, to: number, rev: number, daRt: number | null = rev) =>
  Array.from({ length: to - from + 1 }, (_, i) => day(`${year}-${String(month).padStart(2, '0')}-${String(from + i).padStart(2, '0')}`, rev, daRt));

describe('monthlyFromDays', () => {
  it('sums revenue per kW for each month and leaves months with too few days empty', () => {
    // 100 MW = 100,000 kW. January: 31 days of $1000 = $31,000 = $0.31/kW. February: 20 of 28 days: not complete.
    const days = [...range(2025, 1, 1, 31, 1000), ...range(2025, 2, 1, 20, 1000)];
    const m = monthlyFromDays(days, 2025, 'pf', 100);
    expect(m[0]).toBeCloseTo(0.31, 10);
    expect(m[1]).toBeNull();
    expect(m.slice(2)).toEqual(new Array(10).fill(null));
  });
  it('accepts a month with 90% of its days (28 of 31)', () => {
    expect(monthlyFromDays(range(2025, 1, 1, 28, 1000), 2025, 'pf', 100)[0]).not.toBeNull();
    expect(monthlyFromDays(range(2025, 1, 1, 27, 1000), 2025, 'pf', 100)[0]).toBeNull();
  });
  it('counts days the plan skipped as missing for the plan only', () => {
    const days = [...range(2025, 1, 1, 20, 1000), ...range(2025, 1, 21, 31, 1000, null)];
    expect(monthlyFromDays(days, 2025, 'pf', 100)[0]).not.toBeNull();
    expect(monthlyFromDays(days, 2025, 'plan', 100)[0]).toBeNull();
  });
  it('ignores days of other years', () => {
    expect(monthlyFromDays(range(2024, 1, 1, 31, 1000), 2025, 'pf', 100)[0]).toBeNull();
  });
});

describe('report values', () => {
  const m = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const report: RangeReport = { code: 'X', years: { 2025: { 2: { pf: m, plan: m } }, 2024: { 2: { pf: m, plan: m }, 4: { pf: m, plan: m } }, 2023: {} } };
  it('reads one duration and strategy, skipping years without it', () => {
    expect(Object.keys(valuesFromReport(report, 2, 'plan'))).toEqual(['2024', '2025']);
    expect(Object.keys(valuesFromReport(report, 4, 'pf'))).toEqual(['2024']);
    expect(valuesFromReport(report, 1, 'pf')).toEqual({});
  });
  it('lists the years on file in order', () => {
    expect(reportYears(report, 2)).toEqual([2024, 2025]);
  });
});
