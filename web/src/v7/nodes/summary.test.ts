import { describe, expect, it } from 'vitest';
import type { NodeRec, NodesFile } from '../../data/types';
import { inTopQuarter, percentiles, topLabel, topPercent } from './rank';
import { computeRanges, monthsComplete, planByYear, premiumSeries, summarize, trailingPremium, type RangeFn, type YearFile } from './summary';

const flat = (v: number) => Array.from({ length: 12 }, () => v);
function node(code: string, rev: number, hub = 'HB_WEST', monthly = flat(rev / 12), monthly_da = flat(rev / 24)): NodeRec {
  return { code, rank: 1, lz: 'LZ_WEST', hub, sub: null, lat: 31, lon: -102, geo: null, prec: 'plant', county: 'Ector', rev, da_rev: rev / 2, capture: 0.5, top10: 0.2, cycles: 400, spread: 50, corr_hub: null, mean_price: 30, monthly, monthly_da };
}
function file(year: number, nodes: NodeRec[], hubRev = 24, ok?: boolean[]): NodesFile {
  return {
    meta: { year, duration_h: 2, ...(ok ? { monthsComplete: ok, partial: ok.includes(false) } : {}) } as NodesFile['meta'],
    hubs: [{ code: 'HB_WEST', rev: hubRev, monthly: flat(hubRev / 12), monthly_da: flat(hubRev / 24) } as unknown as NodesFile['hubs'][number]],
    nodes,
  };
}
const nodes = (year: number, revs: number[], ok?: boolean[]): YearFile => ({ year, file: file(year, revs.map((r, i) => node(`N${i}`, r)), 24, ok) });

describe('rank', () => {
  it('percentile counts nodes with revenue at or below', () => {
    const p = percentiles([{ code: 'a', rev: 10 }, { code: 'b', rev: 20 }, { code: 'c', rev: 20 }, { code: 'd', rev: 40 }]);
    expect(p.get('a')).toBe(25);
    expect(p.get('b')).toBe(75);
    expect(p.get('c')).toBe(75);
    expect(p.get('d')).toBe(100);
  });
  it('"Top X%" is 100 minus the percentile rounded up, never below 1', () => {
    expect(topPercent(100)).toBe(1);
    expect(topPercent(93.1)).toBe(7);
    expect(topPercent(75)).toBe(25);
    expect(topPercent(74.9)).toBe(26);
    expect(topLabel(96.4)).toBe('Top 4%');
    expect(topLabel(null)).toBe('–');
  });
  it('the top quarter is Top 25% or better', () => {
    expect(inTopQuarter(75)).toBe(true);
    expect(inTopQuarter(74)).toBe(false);
  });
});

describe('premium over hub', () => {
  it('node minus hub by month, complete months only, oldest first', () => {
    const ok = Array.from({ length: 12 }, (_, m) => m < 10);
    const series = premiumSeries([nodes(2026, [48, 12], ok), nodes(2025, [60, 12])], 'N0');
    expect(series).toHaveLength(22);
    expect(series[0]).toEqual({ year: 2025, month: 0, value: 60 / 12 - 24 / 12 });
    expect(series.at(-1)).toEqual({ year: 2026, month: 9, value: 48 / 12 - 24 / 12 });
  });
  it('the trailing mean covers the last twelve months and says how many there were', () => {
    const series = premiumSeries([nodes(2025, [60, 12]), nodes(2026, [24, 12], Array.from({ length: 12 }, (_, m) => m < 6))], 'N0');
    const t = trailingPremium(series, 12)!;
    expect(t.months).toBe(12); // 6 of 2025 and 6 of 2026
    expect(t.mean).toBeCloseTo((6 * (5 - 2) + 6 * (2 - 2)) / 12, 10);
    expect(trailingPremium([], 12)).toBeNull();
  });
  it('a node with no hub in the file has no premium', () => {
    const f = file(2025, [node('X', 30, 'HB_NOPE')]);
    expect(premiumSeries([{ year: 2025, file: f }], 'X')).toEqual([]);
  });
});

describe('summarize', () => {
  it('percentile, years in the top quarter and premium', () => {
    // 4 nodes. N3 is the best in both years; N0 is the best in 2025 only.
    const y25: YearFile = { year: 2025, file: file(2025, [node('N0', 90), node('N1', 40), node('N2', 30), node('N3', 80)]) };
    const y26: YearFile = { year: 2026, file: file(2026, [node('N0', 20), node('N1', 40), node('N2', 30), node('N3', 80)]) };
    const s = summarize([y25, y26], 2026);
    expect(s.get('N3')).toMatchObject({ percentile: 100, topYears: 2, yearsOn: 2 });
    expect(s.get('N0')).toMatchObject({ percentile: 25, topYears: 1, yearsOn: 2 });
    expect(s.get('N3')!.premium).toBeCloseTo(80 / 12 - 2, 10);
    expect(s.get('N3')!.premiumMonths).toBe(12);
  });
  it('a year not on file gives nothing', () => {
    expect(summarize([nodes(2025, [10])], 2030).size).toBe(0);
  });
  it('a node missing from an earlier file counts only the years it has', () => {
    const early: YearFile = { year: 2025, file: file(2025, [node('A', 10), node('B', 20)]) };
    const late: YearFile = { year: 2026, file: file(2026, [node('A', 10), node('B', 20), node('C', 90)]) };
    expect(summarize([early, late], 2026).get('C')).toMatchObject({ topYears: 1, yearsOn: 1 });
  });
});

describe('ranges', () => {
  it('plan values by year mask months that are not complete', () => {
    const ok = Array.from({ length: 12 }, (_, m) => m !== 11);
    const by = planByYear([nodes(2026, [24], ok)], 'N0');
    expect(by[2026][10]).toBe(1);
    expect(by[2026][11]).toBeNull();
    expect(monthsComplete(file(2026, [], 24, ok))[11]).toBe(false);
    expect(monthsComplete(file(2026, [])).every(Boolean)).toBe(true);
  });
  it('runs the range function for every node, in slices, with the years on file', async () => {
    const seen: number[][] = [];
    const fn: RangeFn = (by) => { seen.push(Object.keys(by).map(Number)); return { p90: 1, p50: 2, p10: 3 }; };
    const files = [nodes(2025, [10, 20, 30]), nodes(2026, [10, 20, 30])];
    const slices: number[] = [];
    const r = await computeRanges(files, 2026, fn, { slice: 2, onSlice: (d) => slices.push(d) });
    expect(r.size).toBe(3);
    expect(r.get('N1')).toEqual({ p90: 1, p50: 2, p10: 3 });
    expect(seen[0]).toEqual([2025, 2026]);
    expect(slices).toEqual([2, 3]);
  });
  it('stops when cancelled', async () => {
    let calls = 0;
    const r = await computeRanges([nodes(2026, [1, 2, 3, 4])], 2026, () => { calls++; return null; }, { slice: 2, isCancelled: () => calls >= 2 });
    expect(r.size).toBe(2);
  });
});

describe('planRange (Step 6 resampler)', () => {
  it('gives the same range as the report for a node with two years of months', async () => {
    const { planRange } = await import('./planRange');
    const { monthBlockRange } = await import('../range/ranges');
    const two = { 2025: Array.from({ length: 12 }, (_, i) => i + 1), 2026: Array.from({ length: 12 }, (_, i) => i + 2) };
    const r = planRange(two)!;
    const full = monthBlockRange(two)!;
    expect([r.p90, r.p50, r.p10]).toEqual([full.p90, full.p50, full.p10]);
    expect(planRange({ 2026: [1, 2, 3, null, null, null, null, null, null, null, null, null] })).toBeNull();
  });
});
