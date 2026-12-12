import { describe, expect, it } from 'vitest';
import { makeReport } from './fixture';
import { allPctYears, joinList, parseReport, parseReportIndex, premiumStats, signedUsd, tierOf, topPercent, yearTag } from './model';
import { readReportParams, reportHash } from './params';

describe('address', () => {
  it('reads loc, rd and rs, with defaults for odd values', () => {
    expect(readReportParams('#/nodes/report?loc=OECCS_1&rd=4&rs=20')).toEqual({ loc: 'OECCS_1', rd: 4, rs: 20, near: null });
    expect(readReportParams('#/nodes/report?loc=X&rd=3&rs=15')).toEqual({ loc: 'X', rd: 2, rs: 0, near: null });
    expect(readReportParams('#/nodes/report')).toEqual({ loc: null, rd: 2, rs: 0, near: null });
  });
  it('rd and rs round-trip through the hash; rs 0 is left out', () => {
    for (const rd of [1, 2, 4] as const) expect(readReportParams(reportHash({ loc: 'A_B', rd })).rd).toBe(rd);
    expect(reportHash({ loc: 'A', rd: 1, rs: 30 })).toBe('#/nodes/report?loc=A&rd=1&rs=30');
    expect(readReportParams(reportHash({ loc: 'A', rd: 1, rs: 30 })).rs).toBe(30);
    expect(reportHash({ loc: 'A' })).toBe('#/nodes/report?loc=A&rd=2');
  });
});

describe('years and tiers', () => {
  it('tags the year the data stops inside of as YTD', () => {
    expect(yearTag(2026, '2026-12-10')).toBe('2026 YTD');
    expect(yearTag(2025, '2026-12-10')).toBe('2025');
    expect(yearTag(2026, '2026-12-31')).toBe('2026');
  });
  it('maps percentiles to tiers and "Top X%" rounds up', () => {
    expect([95, 90, 89.9, 75, 74.9, 50, 49.9].map(tierOf)).toEqual(['Top 10%', 'Top 10%', 'Top 25%', 'Top 25%', 'Top half', 'Top half', 'Bottom half']);
    expect(topPercent(93.2)).toBe(7);
    expect(topPercent(100)).toBe(1);
    expect(topPercent(90)).toBe(10);
  });
  it('joins a list in plain words', () => {
    expect(joinList(['a'])).toBe('a');
    expect(joinList(['a', 'b'])).toBe('a and b');
    expect(joinList(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('premium', () => {
  it('counts months above the hub and averages the latest 12 with a value', () => {
    const rows: [string, number | null][] = Array.from({ length: 14 }, (_, i) => [`2025-${String((i % 12) + 1).padStart(2, '0')}`, i < 2 ? -1 : 2]);
    rows.push(['2026-03', null]);
    const s = premiumStats(rows);
    expect(s.months).toBe(14);
    expect(s.above).toBe(12);
    expect(s.recentMonths).toBe(12);
    expect(s.recent).toBe(2);
  });
  it('has no mean for no months', () => {
    expect(premiumStats(undefined)).toMatchObject({ months: 0, recent: null, first: null });
  });
  it('writes the sign', () => {
    expect(signedUsd(4.256)).toBe('+$4.26');
    expect(signedUsd(-0.4)).toBe('−$0.40');
    expect(signedUsd(null)).toBe('–');
  });
});

describe('parse', () => {
  it('reads the fixture and drops odd parts', () => {
    const r = makeReport();
    const p = parseReport(JSON.parse(JSON.stringify(r)))!;
    expect(p.code).toBe('COYOTE_ESS1');
    expect(allPctYears(p)).toEqual([2024, 2025, 2026]);
    const odd = parseReport({ code: 'X', through: '2026-01-01', pct: { '2': { '2025': 'x', '2026': 50 } }, range: { '2': { pf: [1], plan: [1, 2, 3] } }, years: { '2025': { '2': { pf: [1], plan: [1] } } } })!;
    expect(odd.pct['2']).toEqual({ '2026': 50 });
    expect(odd.range['2']).toBeNull();
    expect(odd.years).toEqual({});
  });
  it('is null for something that is not a report', () => {
    expect(parseReport(null)).toBeNull();
    expect(parseReport({ code: 'X' })).toBeNull();
    expect(parseReportIndex({ codes: ['A', 5, 'B'] })).toEqual(['A', 'B']);
    expect(parseReportIndex({})).toBeNull();
  });
});
