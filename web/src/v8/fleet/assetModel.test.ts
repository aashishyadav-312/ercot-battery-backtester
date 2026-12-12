import { describe, expect, it } from 'vitest';
import { parseAsset, parseIndex, parseOutput } from './assetData';
import { INDEX, makeAsset, makeOutput } from './assetFixture';
import {
  alignActual, assetDayHash, assetDuration, bestActualDays, calendarMonths, cellLevel, coverageSummary, dayCompare, dayTotal, headline, identityNote, monthRows, movedText,
  neighborReplay, noActualReason, replayDates, sentence, windowRange,
} from './assetModel';

const asset = parseAsset(makeAsset())!;

describe('parsers', () => {
  it('reads a battery file, ascending, with numbers kept null when not numbers', () => {
    const raw = makeAsset({ owner: '' });
    (raw.months as Record<string, unknown>[])[0].energy = 'x';
    const a = parseAsset(raw)!;
    expect(a.months.map((m) => m.month)).toEqual(['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09']);
    expect(a.months[0].energy).toBeNull();
    expect(a.owner).toBeNull();
    expect(a.daily['2026-07-09']).toBeUndefined();
  });
  it('accepts months as an object keyed by month, and drops bad ids and bad days', () => {
    const a = parseAsset({ id: 'X_1', mw: 10, months: { '2026-07': { energy: 1 } , bad: { energy: 2 } }, daily: { '2026-07-01': { energy: 5 }, nope: { energy: 1 } } })!;
    expect(a.months.map((m) => m.month)).toEqual(['2026-07']);
    expect(Object.keys(a.daily)).toEqual(['2026-07-01']);
    expect(parseAsset({ id: '../x', months: [] })).toBeNull();
    expect(parseAsset([])).toBeNull();
  });
  it('reads the index and the output file', () => {
    expect(parseIndex(INDEX)!.months).toHaveLength(9);
    expect(parseIndex({ months: [] })).toBeNull();
    expect(parseOutput({ t0: 'not a date', netMw: [] })).toBeNull();
    expect(parseOutput({ t0: '2026-07-01T05:00:00Z', netMw: [1, null, 'x'], socMwh: [2] })!.netMw).toEqual([1, null, null]);
  });
});

describe('duration and replay address', () => {
  it('rounds MWh over MW to a quarter hour and says when it had to assume', () => {
    expect(assetDuration({ mw: 100, mwh: 200 })).toEqual({ durationH: 2, assumed: false });
    expect(assetDuration({ mw: 100, mwh: 185 })).toEqual({ durationH: 1.75, assumed: false });
    expect(assetDuration({ mw: 100, mwh: null })).toEqual({ durationH: 2, assumed: true });
  });
  it('builds the Day replay address with the node, size, length, the opportunity RTE and wear, the date and the asset', () => {
    const q = new URLSearchParams(assetDayHash(asset, '2026-07-03')!.split('?')[1]);
    expect(assetDayHash(asset, '2026-07-03')!.startsWith('#/battery/day?')).toBe(true);
    expect(Object.fromEntries(q)).toMatchObject({ loc: 'COY_RN', mw: '100', dur: '2', rte: '85', deg: '0', year: '2026', from: '2026-01-01', to: '2026-12-31', strat: 'pf', date: '2026-07-03', asset: 'COY_ESR1' });
  });
  it('gives no replay address for a battery without a node', () => {
    expect(assetDayHash({ ...asset, node: null }, '2026-07-03')).toBeNull();
  });
});

describe('monthly view', () => {
  const rows = monthRows(asset);
  it('turns dollars into $/kW-month and keeps the file total when present', () => {
    expect(rows[0]).toMatchObject({ month: '2026-04', energy: 20, as: 5, total: 20, opportunity: 40, capture: 0.4 });
    expect(rows[5].energy).toBe(30);
    expect(rows[5].total).toBe(36);
  });
  it('scales the bars of a partial month to the full month, so they add up to the file perKw', () => {
    const partial = monthRows({ ...asset, months: [{ ...asset.months[0], daysCovered: 15, daysInMonth: 30, energy: 1_000_000, as: 200_000, perKw: 12 }] });
    expect(partial[0].energy).toBe(20);
    expect(partial[0].as).toBe(4);
    expect(partial[0].total).toBe(12);
  });
  it('flags a month with unposted days', () => {
    const partial = monthRows({ ...asset, months: [{ ...asset.months[0], daysCovered: 25, daysInMonth: 31 }] });
    expect(coverageSummary(partial)).toContain('(81%)');
    expect(coverageSummary(rows.filter((r) => r.coverage === null || r.coverage >= 1))).toBeNull();
  });
  it('reads the latest month for the tiles and the sentence', () => {
    const h = headline(rows, 190)!;
    expect(h).toMatchObject({ month: '2026-09', perKw: 36, capture: 0.6, rank: 12, rankPrev: 14, of: 190, moved: 2 });
    expect(movedText(2)).toBe('Up 2 places since last month');
    expect(movedText(-1)).toBe('Down 1 place since last month');
    expect(movedText(0)).toBe('Same rank as last month');
    expect(movedText(null)).toBeNull();
    expect(sentence(asset, h)).toBe('Coyote Flats BESS. Sep 2026: an estimated $36.00 per kW, 60% of what its node offered a battery this length, rank 12 of 190.');
    expect(headline([])).toBeNull();
  });
});

describe('calendar and replayable days', () => {
  it('lists only days of the last three months that have an estimate', () => {
    const dates = replayDates(asset, INDEX);
    expect(dates[0]).toBe('2026-07-01');
    expect(dates).not.toContain('2026-07-09');
    expect(dates).toHaveLength(31 - 2 + 31 + 30);
    expect(replayDates(asset, null)).toEqual([]);
  });
  it('marks unposted days empty and only window days replayable', () => {
    const [jun, jul] = calendarMonths(asset, ['2026-06', '2026-07'], ['2026-07']);
    expect(jun.days.every((d) => !d.replay)).toBe(true);
    expect(jul.offset).toBe(3); // July 1, 2026 is a Wednesday
    const d9 = jul.days[8];
    expect(d9).toMatchObject({ date: '2026-07-09', total: null, replay: false });
    expect(jul.days[0]).toMatchObject({ date: '2026-07-01', total: 1100, perKw: 0.011, replay: true });
  });
  it('colours by a square root and gives loss days and missing days no colour', () => {
    expect(cellLevel(100, 100)).toBe(1);
    expect(cellLevel(25, 100)).toBe(0.5);
    expect(cellLevel(-5, 100)).toBe(0);
    expect(cellLevel(null, 100)).toBe(0);
  });
  it('ranks the best days and steps to neighbours', () => {
    const dates = replayDates(asset, INDEX);
    expect(bestActualDays(asset, dates, 2).map((d) => d.date)).toEqual(['2026-07-31', '2026-08-31']);
    expect(neighborReplay('2026-07-08', 1, dates)).toBe('2026-07-10');
    expect(neighborReplay('2026-07-01', -1, dates)).toBeNull();
    expect(windowRange(INDEX)).toEqual({ first: '2026-07-01', last: '2026-09-30' });
    expect(dayTotal({ energy: null, as: null, mwhOut: null, mwhIn: null })).toBeNull();
  });
});

describe('actual output on the replay', () => {
  const start = Date.UTC(2026, 6, 3, 5, 0);
  const t = Array.from({ length: 8 }, (_, i) => start + i * 900_000);
  const out = makeOutput('2026-07', (i) => [i, i * 2]);
  it('lays the 15-minute output on the replay intervals by time, not by position', () => {
    const a = alignActual(out, t);
    expect(a.netMw).toEqual([192, 193, 194, 195, 196, 197, 198, 199]);
    expect(a.socMwh[1]).toBe(386);
    expect(a.covered).toBe(8);
  });
  it('leaves gaps null and counts them out', () => {
    const gappy = makeOutput('2026-07', (i) => (i === 193 ? [null, null] : [1, 1]));
    const a = alignActual(gappy, t);
    expect(a.netMw[1]).toBeNull();
    expect(a.covered).toBe(7);
  });
  it('is null outside the file', () => {
    const a = alignActual(out, [Date.UTC(2026, 7, 3, 5, 0)]);
    expect(a.netMw).toEqual([null]);
    expect(a.covered).toBe(0);
  });
  it('explains a day with no actual line', () => {
    expect(noActualReason('2026-07-03', INDEX, 'ready', alignActual(out, t))).toBeNull();
    expect(noActualReason('2026-03-03', INDEX, 'idle', null)).toContain('latest 3 published months');
    expect(noActualReason('2026-07-03', INDEX, 'missing', null)).toContain('no output file');
    expect(noActualReason('2026-07-09', INDEX, 'ready', { netMw: [null], socMwh: [null], covered: 0 })).toContain('has not posted');
    expect(noActualReason('2026-07-03', INDEX, 'loading', null)).toBeNull();
  });
  it('compares the actual day with the optimal total', () => {
    expect(dayCompare(asset.daily['2026-07-03'], 6000)).toEqual({ actual: 3000, actualAs: 100, share: 0.5, mwhOut: 150, mwhIn: 175 });
    expect(dayCompare(undefined, 6000).actual).toBeNull();
    expect(dayCompare(asset.daily['2026-07-03'], 0).share).toBeNull();
  });
});

describe('identityNote', () => {
  it('says where a name comes from', () => {
    expect(identityNote({ matched: true, identity: 'eia', confidence: 'high' })).toBeNull();
    expect(identityNote({ matched: true, identity: 'eia', confidence: 'medium' })).toMatch(/^Likely match/);
    expect(identityNote({ matched: false, identity: 'ercot', confidence: 'high' })).toBe('Named from ERCOT records; no EIA-860M unit, so size is from telemetry');
    expect(identityNote({ matched: false, identity: null, confidence: null })).toBe('Owner and size not matched to a public inventory');
  });
  it('reads identity from the file and falls back on matched for older files', () => {
    expect(parseAsset({ ...makeAsset(), identity: 'ercot', confidence: 'medium', matched: false })!.identity).toBe('ercot');
    expect(parseAsset({ ...makeAsset(), matched: true })!.identity).toBe('eia');
  });
});
