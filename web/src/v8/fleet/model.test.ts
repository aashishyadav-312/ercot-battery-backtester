import { describe, expect, it } from 'vitest';
import { MONTHS_ON_FILE, makeMonth, wire } from './fixture';
import {
  CSV_HEADERS, NO_FILTERS, ancillaryPerKw, assetHash, bubbleFrame, bubbleModel, coverageNote, csvRows, daysIn, durationH, energyPerKw, firstDirection,
  fleetByMonth, matches, median, monthEnd, monthLabel, monthShort, nextMonth, ownersOf, prevMonth, quantile, partialDays, rankChange, sortAssets, summarize, zoneOf,
} from './model';
import { parseIndex, parseMonth, type FleetMonth } from './types';

const files = new Map<string, FleetMonth>(MONTHS_ON_FILE.map((m, i) => [m, makeMonth(m, i)]));
const sep = files.get('2026-09')!;

describe('months', () => {
  it('labels and ends them', () => {
    expect(monthLabel('2026-07')).toBe('Jul 2026');
    expect(monthShort('2025-12')).toBe('Dec 25');
    expect(daysIn('2026-02')).toBe(28);
    expect(monthEnd('2026-02')).toBe('2026-02-28');
    expect(monthEnd('2026-09')).toBe('2026-09-30');
  });
  it('steps through the list', () => {
    expect(prevMonth(MONTHS_ON_FILE, '2026-07')).toBeNull();
    expect(prevMonth(MONTHS_ON_FILE, '2026-08')).toBe('2026-07');
    expect(nextMonth(MONTHS_ON_FILE, '2026-07')).toBe('2026-08');
    expect(nextMonth(MONTHS_ON_FILE, '2026-09')).toBeNull();
  });
});

describe('numbers per battery', () => {
  const alpha = sep.assets.find((a) => a.id === 'ALPHA_BESS1')!;
  it('rounds the length to a quarter hour', () => {
    expect(durationH(alpha)).toBe(2);
    expect(durationH({ mw: 3, mwh: 10 })).toBe(3.25);
    expect(durationH({ mw: 3, mwh: null })).toBeNull();
    // The file's own duration wins over MWh / MW (telemetry can overstate MWh; the build caps length at 8 h).
    expect(durationH({ mw: 9.9, mwh: 297, duration: 8 })).toBe(8);
  });
  it('turns dollars into $/kW-month', () => {
    // September lifts every battery by 2: Alpha is $14/kW-month, 100 MW, so $1,400,000; a quarter of it is ancillary.
    expect(alpha.perKw).toBe(14);
    expect(energyPerKw(alpha)).toBeCloseTo(10.5, 6);
    expect(ancillaryPerKw(alpha)).toBeCloseTo(3.5, 6);
  });
  it('scales the energy and AS split to the whole month, as perKw is, so they add up', () => {
    // 25 of 31 days with data: the dollars cover 25 days, perKw is scaled by 31/25.
    const a = { ...alpha, energy: 250_000, ancillary: 100_000, total: 350_000, perKw: 4.34, days: 25, daysInMonth: 31 };
    expect(energyPerKw(a)).toBeCloseTo(3.1, 6);
    expect(ancillaryPerKw(a)).toBeCloseTo(1.24, 6);
    expect((energyPerKw(a) ?? 0) + (ancillaryPerKw(a) ?? 0)).toBeCloseTo(a.perKw, 6);
  });
  it('reads rank change as places gained', () => {
    expect(rankChange({ rank: 2, rankPrev: 5 })).toBe(3);
    expect(rankChange({ rank: 5, rankPrev: 2 })).toBe(-3);
    expect(rankChange({ rank: 1, rankPrev: null })).toBeNull();
    expect(rankChange({ rank: null, rankPrev: 4 })).toBeNull();
  });
  it('puts a battery with no zone in Other', () => {
    expect(zoneOf({ zone: null })).toBe('LZ_OTHER');
    expect(zoneOf({ zone: 'LZ_WEST' })).toBe('LZ_WEST');
  });
});

describe('summary', () => {
  it('interpolates quantiles', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([1, 2, 3, 4, 5], 0.75)).toBe(4);
    expect(quantile([], 0.5)).toBeNull();
    expect(median([7])).toBe(7);
  });
  it('sums MW and takes medians over the batteries in the month', () => {
    // September $/kW-month, lowest first: 4, 6, 8, 10, 12, 14. Median 9; the top quarter starts at 10 + 0.75 * 2 = 11.5.
    const s = summarize(sep.assets);
    expect(s.n).toBe(6);
    expect(s.mw).toBe(530);
    expect(s.medianPerKw).toBe(9);
    expect(s.topQuartile).toBe(11.5);
    expect(s.medianCapture).toBeCloseTo(0.65, 9);
  });
  it('makes one point a month for Fleet by month', () => {
    const p = fleetByMonth(MONTHS_ON_FILE, files);
    expect(p.map((x) => x.n)).toEqual([5, 6, 6]);
    expect(p.map((x) => x.mw)).toEqual([520, 530, 530]);
    expect(p[2].medianPerKw).toBe(9);
    expect(fleetByMonth(MONTHS_ON_FILE, new Map([['2026-08', files.get('2026-08')!]])).map((x) => x.month)).toEqual(['2026-08']);
  });
  it('says when a month has part of its days', () => {
    expect(coverageNote('2026-03', makeMonth('2026-03', 0, { fleetDays: 25, daysInMonth: 31 }))).toContain('25 of its 31 days');
    expect(coverageNote('2026-03', makeMonth('2026-03', 0, { fleetDays: 31, daysInMonth: 31 }))).toBeNull();
    expect(coverageNote('2026-03', makeMonth('2026-03', 0))).toBeNull();
    expect(coverageNote('2026-03', { fleetDays: 25, daysInMonth: null })).toContain('25 of its 31 days'); // falls back to the calendar
  });
  it('tags a battery with fewer days than the fleet', () => {
    const f = { fleetDays: 25, daysInMonth: 31 };
    expect(partialDays({ days: 12 }, f, '2026-03')).toBe('12 of 31 days');
    expect(partialDays({ days: 25 }, f, '2026-03')).toBeNull();
    expect(partialDays({ days: null }, f, '2026-03')).toBeNull();
    expect(partialDays({ days: 12 }, { fleetDays: null, daysInMonth: null }, '2026-03')).toBeNull();
  });
  it('leaves an unranked battery out of the medians but counts its MW', () => {
    const m = makeMonth('2026-09', 2, { unranked: ['DELTA_BESS1'] }); // Delta ($6) drops out
    const s = summarize(m.assets);
    expect(s.n).toBe(6);
    expect(s.ranked).toBe(5);
    expect(s.mw).toBe(530);
    expect(s.medianPerKw).toBe(10); // ranked: 14, 12, 10, 8, 4 -> median 10
    expect(s.medianCapture).toBeCloseTo(0.6, 9); // 0.8, 0.6, 0.5, 0.7, 0.4 -> median 0.6
  });
});

describe('filters, owners and sorting', () => {
  it('filters by zone, length bucket, owner and text', () => {
    const ids = (f: Partial<typeof NO_FILTERS>) => sep.assets.filter((a) => matches(a, { ...NO_FILTERS, ...f })).map((a) => a.id);
    expect(ids({})).toHaveLength(6);
    expect(ids({ zone: 'LZ_SOUTH' }).sort()).toEqual(['DELTA_BESS1', 'ECHO_BESS1']);
    expect(ids({ zone: 'LZ_OTHER' })).toEqual(['FOX_BESS1']);
    expect(ids({ duration: 'short' }).sort()).toEqual(['BRAVO_BESS1', 'FOX_BESS1']); // 1 h
    expect(ids({ duration: 'mid' }).sort()).toEqual(['ALPHA_BESS1', 'DELTA_BESS1', 'ECHO_BESS1']); // 2 h
    expect(ids({ duration: 'long' })).toEqual(['CHARLIE_BESS1']); // 4 h
    expect(ids({ owner: 'Alpha Energy' }).sort()).toEqual(['ALPHA_BESS1', 'CHARLIE_BESS1']);
    expect(ids({ owner: 'Not matched' })).toEqual(['DELTA_BESS1']);
    expect(ids({ text: ' harris ' })).toEqual(['CHARLIE_BESS1']);
    expect(ids({ text: 'echo_rn' })).toEqual(['ECHO_BESS1']);
    expect(ids({ zone: 'LZ_SOUTH', text: 'delta' })).toEqual(['DELTA_BESS1']);
  });
  it('lists owners by MW, once each', () => {
    expect(ownersOf(sep.assets)).toEqual(['Alpha Energy', 'Echo Grid', 'Bravo Power', 'Not matched']);
  });
  it('sorts text up and numbers down, missing last, ties by rank', () => {
    expect(sortAssets(sep.assets, { key: 'name', desc: false }).map((a) => a.name[0])).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(sortAssets(sep.assets, { key: 'mw', desc: true }).map((a) => a.mw)).toEqual([200, 150, 100, 50, 20, 10]);
    expect(sortAssets(sep.assets, { key: 'capture', desc: true })[0].id).toBe('DELTA_BESS1');
    expect(sortAssets(sep.assets, { key: 'rank', desc: false })[0].rank).toBe(1);
    const unranked = makeMonth('2026-09', 2, { unranked: ['ALPHA_BESS1', 'FOX_BESS1'] }).assets;
    expect(sortAssets(unranked, { key: 'rank', desc: false }).map((a) => a.id).slice(-2)).toEqual(['ALPHA_BESS1', 'FOX_BESS1']); // unranked last, larger first
    expect(sortAssets(unranked, { key: 'rank', desc: true }).map((a) => a.id).slice(-2)).toEqual(['ALPHA_BESS1', 'FOX_BESS1']);
    const withGap = [{ ...sep.assets[0], opportunity: null }, ...sep.assets.slice(1)];
    expect(sortAssets(withGap, { key: 'opportunity', desc: true }).at(-1)!.id).toBe(sep.assets[0].id);
    expect(sortAssets(withGap, { key: 'opportunity', desc: false }).at(-1)!.id).toBe(sep.assets[0].id);
    expect(firstDirection('name')).toBe(false);
    expect(firstDirection('rank')).toBe(false);
    expect(firstDirection('perKw')).toBe(true);
  });
});

describe('CSV', () => {
  it('has one value for each header, in the table order', () => {
    const rows = csvRows('2026-09', sep.assets);
    expect(rows).toHaveLength(6);
    for (const r of rows) expect(r).toHaveLength(CSV_HEADERS.length);
    expect(CSV_HEADERS.slice(0, 5)).toEqual(['month', 'rank', 'rank_previous_month', 'resource', 'name']);
    const alpha = rows.find((r) => r[3] === 'ALPHA_BESS1')!;
    expect(alpha[CSV_HEADERS.indexOf('estimated_total_usd_per_kw_month')]).toBe(14);
    expect(alpha[CSV_HEADERS.indexOf('energy_capture_percent')]).toBe(80);
    expect(alpha[CSV_HEADERS.indexOf('duration_h')]).toBe(2);
    expect(alpha[CSV_HEADERS.indexOf('estimated_total_usd')]).toBe(1_400_000);
  });
});

describe('bubble model', () => {
  const model = bubbleModel(MONTHS_ON_FILE, files);
  it('lists the zones in reading order with a fixed battery order', () => {
    expect(model.zones).toEqual(['LZ_NORTH', 'LZ_HOUSTON', 'LZ_SOUTH', 'LZ_WEST', 'LZ_OTHER']);
    expect(model.ids.LZ_SOUTH).toEqual(['DELTA_BESS1', 'ECHO_BESS1']);
    expect(model.ids.LZ_OTHER).toEqual(['FOX_BESS1']);
  });
  it('keeps the axes the same in every month', () => {
    // Largest opportunity is Echo's 11 + 2 in September: 13, rounded up to 15 on a step of 1? It is above 10, so the step is 5.
    expect(model.xMax).toBe(15);
    // 99th percentile of the captures is 1.2 (Delta), so the axis stops at 1.2.
    expect(model.yMax).toBeCloseTo(1.2, 9);
  });
  it('draws a battery with no row in a month as a gap, and keeps the others in place', () => {
    const july = bubbleFrame(model, files.get('2026-07'));
    expect(july.LZ_OTHER[0].value).toBeNull(); // Fox is not online yet
    expect(july.LZ_SOUTH.map((p) => p.id)).toEqual(['DELTA_BESS1', 'ECHO_BESS1']);
    const sept = bubbleFrame(model, sep);
    expect(sept.LZ_OTHER[0].value).toEqual([5, 0.4, 10]);
    expect(sept.LZ_WEST[0].value).toEqual([12, 0.8, 100]);
  });
  it('holds an outlier at the top of the axis', () => {
    const odd = makeMonth('2026-07', 0);
    odd.assets[0] = { ...odd.assets[0], capture: 9 };
    const m = bubbleModel(['2026-07'], new Map([['2026-07', odd]]));
    const f = bubbleFrame(m, odd);
    const hit = Object.values(f).flat().find((p) => p.id === odd.assets[0].id)!;
    expect(hit.value![1]).toBe(m.yMax);
    expect(hit.asset!.capture).toBe(9);
  });
});

describe('parsing', () => {
  it('reads an index and falls back to the newest month', () => {
    expect(parseIndex({ months: ['2026-08', '2026-07', 'bad'], latest: 'nope' })).toMatchObject({ months: ['2026-07', '2026-08'], latest: '2026-08' });
    expect(parseIndex({ months: ['2026-07'], assumptions: ['a', 3, ''] })!.assumptions).toEqual(['a']);
    expect(parseIndex({ months: ['2026-07'] })!.assumptions).toEqual([]);
    expect(parseIndex({ months: [] })).toBeNull();
    expect(parseIndex('x')).toBeNull();
  });
  it('reads the plan file shape, mapping `as` to ancillary', () => {
    const f = parseMonth(wire(sep))!;
    expect(f.assets).toHaveLength(6);
    expect(f.assets[0]).toEqual(sep.assets[0]);
    expect(f).toMatchObject({ daysInMonth: null, fleetDays: null });
    expect(parseMonth(wire(makeMonth('2026-03', 0, { fleetDays: 25, daysInMonth: 31 })))).toMatchObject({ daysInMonth: 31, fleetDays: 25 });
  });
  it('drops an asset without the fields the page needs, and keeps the optional ones as null', () => {
    const f = parseMonth({ month: '2026-09', assets: [{ id: 'X', mw: 10, perKw: 1, rank: null }, { id: 'Y', mw: 0, perKw: 1, rank: 2 }, { name: 'no id', mw: 1, perKw: 1, rank: 3 }, null] })!;
    expect(f.assets).toHaveLength(1);
    expect(f.assets[0]).toMatchObject({ id: 'X', name: 'X', rank: null, owner: null, zone: null, opportunity: null, capture: null, rankPrev: null, matched: false, days: null });
    expect(parseMonth({ month: 'x', assets: [] })).toBeNull();
  });
  it('makes the asset address', () => {
    expect(assetHash('A B/1')).toBe('#/fleet/asset?id=A%20B%2F1');
  });
});
