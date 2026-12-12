import { describe, expect, it } from 'vitest';
import { DATE_RE, briefLine, nodeRow, parseDigest, parseWeeks } from './digest';
import { DIGEST } from './fixture';

describe('parseDigest', () => {
  const d = parseDigest(DIGEST)!;
  it('reads nodes with finite numbers only', () => {
    expect(d.nodes.AAA_RN.spread7).toBe(66);
    expect(d.nodes.CCC_RN.spread7).toBeNull();
    expect(parseDigest({ nodes: { X: { spread7: 'a', spread28: NaN, mtd: Infinity } } })!.nodes.X.spread7).toBeNull();
  });
  it('reads the week, the added batteries and the brief lines', () => {
    expect(d.week).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(d.assetsAdded).toHaveLength(2);
    expect(d.brief.movers).toEqual(['AAA_RN: +4', 'BBB_RN fell 14.6 points']);
    expect(d.brief.queue).toEqual(['Sun Storage: 200 MW, Pecos County, Planned']);
    expect(d.brief.fleet).toEqual(['COY_ESR1 led September at $36.00 per kW']);
  });
  it('does not claim "none added" before there is an earlier battery list (first digest)', () => {
    expect(d.assetsTracked).toBe(true);
    expect(nodeRow('AAA_RN', d).addedKnown).toBe(true);
    const first = parseDigest({ ...DIGEST, assetsSince: null, assetsAdded: [] })!;
    expect(first.assetsTracked).toBe(false);
    expect(nodeRow('AAA_RN', first)).toMatchObject({ added: [], addedKnown: false });
  });
  it('is null for something that is not a digest', () => {
    for (const v of [null, 4, [], {}, { week: { from: 'x' } }]) expect(parseDigest(v)).toBeNull();
  });
  it('briefLine copes with strings, objects and junk', () => {
    expect(briefLine('  hi ')).toBe('hi');
    expect(briefLine({ code: 'A_RN', change: -2.25 })).toBe('A_RN: −2.3');
    expect(briefLine({})).toBeNull();
    expect(briefLine(4)).toBeNull();
  });
});

describe('parseWeeks', () => {
  it('accepts dates, objects and { weeks }', () => {
    expect(parseWeeks(['2026-12-14', '2026-12-07', '2026-12-07', 'junk'])).toEqual(['2026-12-07', '2026-12-14']);
    expect(parseWeeks({ weeks: [{ date: '2026-12-14' }, { week: { from: '2026-11-30' } }] })).toEqual(['2026-11-30', '2026-12-14']);
    expect(parseWeeks({ generated: 'x', weeks: [{ date: '2026-12-14', from: '2026-12-07', to: '2026-12-13', file: '2026-12-14.json' }, { date: '2026-12-07', from: '2026-11-30', to: '2026-12-06', file: '2026-12-07.json' }] })).toEqual(['2026-12-07', '2026-12-14']);
    expect(parseWeeks(null)).toEqual([]);
    expect(DATE_RE.test('2026-12-14')).toBe(true);
  });
});

describe('nodeRow', () => {
  const d = parseDigest(DIGEST)!;
  it('works out the changes from the digest numbers', () => {
    const r = nodeRow('AAA_RN', d);
    expect(r.known).toBe(true);
    expect(r.spreadChange).toBeCloseTo(0.1);
    expect(r.mtdChange).toBeCloseTo(0.1);
    expect(r.rankMoved).toBe(4);
    expect(r.added.map((a) => a.name)).toEqual(['Newton BESS']);
    expect(nodeRow('BBB_RN', d).rankMoved).toBe(-14.6);
    expect(nodeRow('BBB_RN', d).added).toHaveLength(2);
  });
  it('gives nulls, not zeros, where there is no number', () => {
    const r = nodeRow('CCC_RN', d);
    expect(r.spread7).toBeNull();
    expect(r.spreadChange).toBeNull();
    expect(r.mtdChange).toBeNull();
    expect(r.rankMoved).toBeNull();
    expect(r.spark).toBeNull();
    const none = nodeRow('ZZZ', d);
    expect(none.known).toBe(false);
    expect(nodeRow('AAA_RN', null).known).toBe(false);
  });
  it('draws the five weekly means of the digest, and falls back to the 4 weeks before and the week', () => {
    const withWeeks = parseDigest({ ...DIGEST, nodes: { AAA_RN: { ...DIGEST.nodes.AAA_RN, spreadWeeks: [10, 20, 30, 40, 50, 60, null, 'x'] } } })!;
    expect(nodeRow('AAA_RN', withWeeks).spark).toEqual([20, 30, 40, 50, 60]);
    expect(nodeRow('AAA_RN', d).spark).toEqual([50, 55, 60, 58, 66]);
    const bare = parseDigest({ ...DIGEST, nodes: { AAA_RN: { spread7: 66, spread28: 60 } } })!;
    expect(nodeRow('AAA_RN', bare).spark).toEqual([60, 66]);
  });
});
