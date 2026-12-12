import { describe, expect, it } from 'vitest';
import { dotValues, isComplete, monthBlockRange, mulberry32, yearsByMonth, type YearValues } from './ranges';

// Test vector from docs/PLAN_V7.md (checked in Python and Node on Dec 12, 2026).
const VECTOR: YearValues = {
  2024: [3.1, 2.0, 4.5, 1.2, 6.0, 8.4, 12.5, 20.1, 9.0, 3.3, 2.2, 1.9],
  2025: [1.0, 6.5, 2.0, 0.8, 3.1, 4.4, 6.0, 9.9, 5.5, 2.0, 1.4, 1.1],
  2026: [2.2, 1.5, 3.0, 1.0, 2.6, 3.9, 7.1, 11.0, 4.2, 1.8, 0.9, null],
};

describe('mulberry32', () => {
  it('reproduces the first three draws for seed 20261212', () => {
    const r = mulberry32(20261212);
    expect([r(), r(), r()]).toEqual([0.1257056964095682, 0.9546357479412109, 0.7570076135452837]);
  });
});

describe('monthBlockRange', () => {
  it('reproduces the plan test vector to 2 decimals', () => {
    const r = monthBlockRange(VECTOR)!;
    expect([r.p90, r.p50, r.p10]).toEqual([44.2, 52.3, 62.4]);
    expect(r.totals).toHaveLength(10000);
    expect(r.years).toEqual([2024, 2025, 2026]);
    expect(r.months).toBe(35);
  });
  it('is deterministic and sorted', () => {
    const a = monthBlockRange(VECTOR)!;
    const b = monthBlockRange(VECTOR)!;
    expect(Array.from(a.totals.slice(0, 50))).toEqual(Array.from(b.totals.slice(0, 50)));
    for (let i = 1; i < a.totals.length; i++) expect(a.totals[i]).toBeGreaterThanOrEqual(a.totals[i - 1]);
  });
  it('is null when a calendar month has no complete year', () => {
    const v: YearValues = { 2024: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, null], 2025: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, null] };
    expect(monthBlockRange(v)).toBeNull();
  });
  it('is null when fewer than six months have two years', () => {
    const one = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const half = [1, 2, 3, 4, 5, null, null, null, null, null, null, null];
    // one full year plus a year with only 5 months: 5 months have two years
    expect(monthBlockRange({ 2024: one, 2025: half })).toBeNull();
    // six months with two years is enough
    expect(monthBlockRange({ 2024: one, 2025: [1, 2, 3, 4, 5, 6, null, null, null, null, null, null] })).not.toBeNull();
  });
  it('a single full year with no repeats is not enough history', () => {
    expect(monthBlockRange({ 2024: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] })).toBeNull();
  });
  it('lists the years that had a complete month, by calendar month', () => {
    expect(yearsByMonth(VECTOR)[11]).toEqual([2024, 2025]);
    expect(yearsByMonth(VECTOR)[0]).toEqual([2024, 2025, 2026]);
  });
});

describe('dotValues', () => {
  it('takes the middle of each 100th of the sorted totals', () => {
    const t = Float64Array.from({ length: 1000 }, (_, i) => i);
    const d = dotValues(t, 100);
    expect(d).toHaveLength(100);
    expect(d[0]).toBe(5);
    expect(d[99]).toBe(995);
  });
});

describe('isComplete', () => {
  it('needs 90% of the month\'s days', () => {
    expect(isComplete(28, 31)).toBe(true);
    expect(isComplete(27, 31)).toBe(false);
    expect(isComplete(0, 0)).toBe(false);
  });
});
