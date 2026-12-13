import { describe, expect, it } from 'vitest';
import { caution, monthLabel, monthSeries, monthShort, nearestDur, parseBacktest, parseIndex, parsePublished, parseScores, rangesFor, reading, rowsFor, stratOf, tally, type ScoreRow } from './model';

const row = (month: string, hub: string, over: Partial<ScoreRow> = {}): ScoreRow => ({
  month, hub, dur: 2, strategy: 'pf', range: [10, 20, 40], actual: 25, inside: true, below: false, above: false, ...over,
});

describe('track files', () => {
  it('reads the index and keeps only well-formed publications', () => {
    const i = parseIndex({ hubs: ['HB_A', 'HB_B'], durations: [1, 2, 4], published: [{ month: '2027-01', file: '2027-01.json', published: '2026-12-13', url: 'https://x' }, { month: 3 }], backtest: { label: 'Backtest' } });
    expect(i?.hubs).toEqual(['HB_A', 'HB_B']);
    expect(i?.published).toHaveLength(1);
    expect(i?.backtestLabel).toBe('Backtest');
    expect(parseIndex({ hubs: 'x' })).toBeNull();
    expect(parseIndex(null)).toBeNull();
  });

  it('reads a published month and ignores a range that is not three numbers', () => {
    const m = parsePublished({ month: '2027-01', published: '2026-12-13', units: '$/kW', method: { lines: ['a', 'b', 3] }, hubs: { HB_A: { 2: { pf: [1, 2, 3], plan: [1, 2] } } } });
    expect(m?.hubs.HB_A['2']).toEqual({ pf: [1, 2, 3] });
    expect(m?.methodLines).toEqual(['a', 'b']);
    expect(parsePublished({ month: 'x' })).toBeNull();
  });

  it('reads score rows from `cells` (backtest) and `scores` (published), dropping bad rows', () => {
    const good = row('2025-01', 'HB_A');
    expect(parseBacktest({ cells: [good, { month: 'x' }] })).toEqual([good]);
    expect(parseScores({ scores: [good] })).toEqual([good]);
    expect(parseScores({ scores: 'no' })).toEqual([]);
    expect(parseScores(undefined)).toEqual([]);
  });
});

describe('summing', () => {
  it('counts inside, below and above', () => {
    const rows = [row('a', 'x'), row('b', 'x', { inside: false, below: true }), row('c', 'x', { inside: false, above: true }), row('d', 'x')];
    expect(tally(rows)).toEqual({ n: 4, inside: 2, below: 1, above: 1, hitRate: 0.5, belowRate: 0.25, aboveRate: 0.25 });
    expect(tally([])).toBeNull();
  });

  it('filters by length, strategy and hub', () => {
    const rows = [row('a', 'x'), row('a', 'y', { dur: 4 }), row('a', 'x', { strategy: 'plan' })];
    expect(rowsFor(rows, { dur: 2, strategy: 'pf' })).toHaveLength(1);
    expect(rowsFor(rows, { hub: 'x' })).toHaveLength(2);
  });

  it('says whether the ranges held, were too wide, or sat too high, too low or too narrow', () => {
    const t = (inside: number, below: number, above: number) => tally([
      ...Array.from({ length: inside }, () => row('a', 'x')),
      ...Array.from({ length: below }, () => row('a', 'x', { inside: false, below: true })),
      ...Array.from({ length: above }, () => row('a', 'x', { inside: false, above: true })),
    ])!;
    expect(reading(t(80, 10, 10))).toMatch(/^About right/);
    expect(reading(t(95, 3, 2))).toMatch(/^Too wide/);
    expect(reading(t(60, 40, 0))).toMatch(/^Held less often than it should.*below the downside case.*too high.*not as a floor/);
    expect(reading(t(60, 0, 40))).toMatch(/above the upside case.*too low/);
    expect(reading(t(60, 20, 20))).toMatch(/both sides.*too narrow/);
  });
});

describe('choices', () => {
  it('names months', () => {
    expect(monthLabel('2027-01')).toBe('Jan 2027');
    expect(monthShort('2025-12')).toBe('Dec 25');
    expect(monthLabel('nope')).toBe('nope');
  });
  it('maps the scenario strategy to the track strategy and picks the nearest length', () => {
    expect(stratOf('da')).toBe('plan');
    expect(stratOf('pf')).toBe('pf');
    expect(nearestDur([1, 2, 4], 3.4)).toBe(4);
    expect(nearestDur([1, 2, 4], 1.2)).toBe(1);
  });
  it('lists one range per hub in the index order and skips a hub with none', () => {
    const m = parsePublished({ month: '2027-01', hubs: { HB_B: { 2: { pf: [1, 2, 3] } }, HB_A: { 2: { pf: [4, 5, 6] } } } })!;
    expect(rangesFor(m, ['HB_A', 'HB_B', 'HB_C'], 2, 'pf')).toEqual([{ hub: 'HB_A', range: [4, 5, 6] }, { hub: 'HB_B', range: [1, 2, 3] }]);
    expect(rangesFor(m, ['HB_A'], 2, 'plan')).toEqual([]);
  });
  it('orders months, and a scored publication replaces the backtest for the same month', () => {
    const bt = [row('2025-02', 'x'), row('2025-01', 'x'), row('2025-01', 'y')];
    const live = [row('2025-02', 'x', { actual: 99 })];
    const s = monthSeries(bt, live, { hub: 'x', dur: 2, strategy: 'pf' });
    expect(s.map((p) => p.row.month)).toEqual(['2025-01', '2025-02']);
    expect(s.map((p) => p.live)).toEqual([false, true]);
    expect(s[1].row.actual).toBe(99);
  });

  it('warns only when the record missed, and names the side', () => {
    const t = (inside: number, below: number, above: number) => tally([
      ...Array.from({ length: inside }, () => ({ inside: true, below: false, above: false })),
      ...Array.from({ length: below }, () => ({ inside: false, below: true, above: false })),
      ...Array.from({ length: above }, () => ({ inside: false, below: false, above: true })),
    ] as ScoreRow[]);
    expect(caution(null, 'in the backtest')).toBeNull();
    expect(caution(t(80, 10, 10), 'in the backtest')).toBeNull();
    expect(caution(t(95, 3, 2), 'in the backtest')).toBeNull();
    expect(caution(t(62, 38, 0), 'in the backtest')?.title).toBe('This method has run high');
    expect(caution(t(62, 38, 0), 'in the backtest')?.body).toMatch(/^In the backtest .* below P90 in 38% .* above P10 in 0%; each should happen about 10% .* not as a floor/);
    expect(caution(t(62, 0, 38), 'in months published in advance')?.title).toBe('This method has run low');
    expect(caution(t(60, 20, 20), 'in the backtest')?.title).toBe('These ranges have been too narrow');
  });
});
