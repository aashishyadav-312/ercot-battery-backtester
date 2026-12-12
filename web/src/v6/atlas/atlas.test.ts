import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { NodeRec, NodesFile } from '../../data/types';
import { hubRevenue, ratioOf } from '../../data/atlas';
import { mapDots } from '../../data/home';
import { atlasFiles, durationsOf, fileFor, pickFile, yearPill, yearsFor } from './years';
import { METRIC_DEFS, availableMetrics, buildDots, fmtValue, monthValue, rankBy, valueOf, yearScale } from './metrics';
import { parseStats } from './stats';
import { addPin, compareLink, nodeLink, pinsFromHash, priceYear, removePin, withCmp } from './links';
import { batteryMarks, layerSource, layerTotals, onlineLabel, squareSize, unitTitle } from './layers';
import { extraFor, matchesFilter } from './screener';
import { CSV_HEADERS, csvRow } from './Screener';
import type { BatteryUnit } from '../../v5/nearby';

const read = <T,>(f: string): T => JSON.parse(readFileSync(resolve(process.cwd(), '../results', f), 'utf8'));
const NODES = read<NodesFile>('nodes_2025_2h.json');
const hubs = hubRevenue(NODES);
const MANIFEST = { files: [{ year: 2025, durationH: 2, file: 'nodes_2025_2h.json' }, { year: 2024, durationH: 2, file: 'nodes_2024_2h.json' }, { year: 2026, durationH: 2, file: 'nodes_2026_2h.json' }, { year: 2025, durationH: 4, file: 'nodes_2025_4h.json' }] };

describe('years and durations from the manifest', () => {
  const files = atlasFiles(MANIFEST);
  it('lists every file, oldest year first, so a year added to the file shows up without code', () => {
    expect(files.map((f) => `${f.year}/${f.durationH}`)).toEqual(['2024/2', '2025/2', '2025/4', '2026/2']);
    expect(yearsFor(files, 2)).toEqual([2024, 2025, 2026]);
    expect(yearsFor(files, 4)).toEqual([2025]);
    expect(durationsOf(files)).toEqual([2, 4]);
    const more = atlasFiles({ files: [...MANIFEST.files, { year: 2027, durationH: 2, file: 'nodes_2027_2h.json' }] });
    expect(yearsFor(more, 2)).toContain(2027);
  });
  it('falls back to the one file the site always had when the manifest is missing or empty', () => {
    for (const raw of [null, {}, { files: [] }, { files: [{ year: 'x' }] }]) expect(atlasFiles(raw).map((f) => f.file)).toEqual(['nodes_2025_2h.json']);
  });
  it('opens on the year in the address, else the latest year at 2 hours (v7: the year to date once its file exists)', () => {
    expect(pickFile(files, { year: 2024, durationH: 2 })?.file).toBe('nodes_2024_2h.json');
    expect(pickFile(files, { year: 2026, durationH: 2 })?.file).toBe('nodes_2026_2h.json');
    expect(pickFile(files, {})?.file).toBe('nodes_2026_2h.json');
    expect(pickFile(files, { year: 2030, durationH: 1 })?.file).toBe('nodes_2026_2h.json');
    // Until a 2026 file is published the latest one on file opens.
    expect(pickFile(files.filter((f) => f.year < 2026), {})?.file).toBe('nodes_2025_2h.json');
    expect(pickFile([], {})).toBeNull();
    expect(fileFor(files, 2024, 4)).toBeNull();
    expect(yearPill(2026)).toBe('2026 YTD');
  });
});

describe('metrics', () => {
  const n = NODES.nodes.find((x) => x.rank === 3)!;
  const stats = parseStats({ year: 2025, locations: { [n.code]: { mean: 30, std: 55.5, p5: 1, p95: 90, negShare: 0.0625, spread2h: 70 } } })!;
  it('reads each metric from the node file', () => {
    const ctx = { hubs, stats: null };
    expect(valueOf(n, 'rev', ctx)).toBe(n.rev);
    expect(valueOf(n, 'da', ctx)).toBe(n.da_rev);
    expect(valueOf(n, 'capture', ctx)).toBe(n.capture);
    expect(valueOf(n, 'top10', ctx)).toBe(n.top10);
    expect(valueOf(n, 'mean', ctx)).toBe(n.mean_price);
    expect(valueOf(n, 'vsHub', ctx)).toBe(ratioOf(n, hubs));
    expect(valueOf(n, 'vol', ctx)).toBeNull();
  });
  it('Volatility and Negative-price share come from the stats file and appear in the menu only with it', () => {
    expect(availableMetrics(false).map((m) => m.label)).toEqual(['Revenue', 'Day-ahead plan', 'Capture rate', 'Versus hub', 'Top-10-day share', 'Mean price']);
    expect(availableMetrics(true).map((m) => m.id)).toEqual(METRIC_DEFS.map((m) => m.id));
    const ctx = { hubs, stats };
    expect(valueOf(n, 'vol', ctx)).toBe(55.5);
    expect(valueOf(n, 'neg', ctx)).toBe(0.0625);
    const other = NODES.nodes.find((x) => x.code !== n.code)!;
    expect(valueOf(other, 'vol', ctx)).toBeNull();
  });
  it('formats each metric in its own unit', () => {
    expect(fmtValue('rev', 12.345)).toBe('$12.3');
    expect(fmtValue('capture', 0.5)).toBe('50%');
    expect(fmtValue('neg', 0.0625)).toBe('6.3%');
    expect(fmtValue('vsHub', 1.234)).toBe('1.23x');
    expect(fmtValue('vol', null)).toBe('–');
  });
  it('the dots follow the metric: size and colour tier come from its values', () => {
    const rev = buildDots(NODES.nodes, (x) => valueOf(x, 'rev', { hubs, stats: null }));
    const cap = buildDots(NODES.nodes, (x) => valueOf(x, 'capture', { hubs, stats: null }));
    // the same rule as the Home map, so the revenue dots equal mapDots
    expect(rev.map((d) => [d.code, d.r, d.tier])).toEqual(mapDots(NODES.nodes, 'rev').map((d) => [d.code, d.r, d.tier]));
    expect(cap.map((d) => [d.code, d.r, d.tier])).toEqual(mapDots(NODES.nodes, 'capture').map((d) => [d.code, d.r, d.tier]));
    expect(rev.at(-1)!.norm).toBe(1);
  });
  it('a node with no value is not drawn and not ranked', () => {
    const ctx = { hubs, stats };
    const dots = buildDots(NODES.nodes, (x) => valueOf(x, 'vol', ctx));
    expect(dots.map((d) => d.code)).toEqual([n.code].filter((c) => NODES.nodes.find((x) => x.code === c)!.lat != null));
    expect(rankBy(NODES.nodes, (x) => valueOf(x, 'vol', ctx), null, 12).map((x) => x.code)).toEqual([n.code]);
  });
  it('month play reads `monthly` (and `monthly_da` for the day-ahead plan) and keeps one scale for all months', () => {
    expect(monthValue(n, 'rev', 7)).toBe(n.monthly[7]);
    expect(monthValue(n, 'da', 7)).toBe(n.monthly_da[7]);
    expect(monthValue(n, 'capture', 7)).toBeNull();
    const scale = yearScale(NODES.nodes, 'rev')!;
    const placedNodes = NODES.nodes.filter((x) => x.lat != null);
    expect(scale.hi).toBe(Math.max(...placedNodes.flatMap((x) => x.monthly)));
    const peak = (m: number) => Math.max(...buildDots(NODES.nodes, (x) => monthValue(x, 'rev', m), scale).map((d) => d.norm));
    const peaks = Array.from({ length: 12 }, (_, m) => peak(m));
    // a quiet month is not stretched to fill the map: its biggest dot is smaller than the busiest month's, which reaches the top of the scale
    expect(Math.min(...peaks)).toBeLessThan(Math.max(...peaks));
    expect(Math.max(...peaks)).toBeCloseTo(1, 10);
    expect(yearScale(NODES.nodes, 'capture')).toBeNull();
  });
  it('ranks within a zone and cuts at k', () => {
    const west = rankBy(NODES.nodes, (x) => x.rev, 'LZ_WEST', 5);
    expect(west).toHaveLength(5);
    expect(west.every((x) => x.lz === 'LZ_WEST')).toBe(true);
    expect(west.map((x) => x.rev)).toEqual([...west.map((x) => x.rev)].sort((a, b) => b - a));
  });
});

describe('stats file', () => {
  it('parses only a usable file', () => {
    expect(parseStats(null)).toBeNull();
    expect(parseStats({ locations: {} })).toBeNull();
    expect(parseStats({ locations: { A: { std: 'x' } } })).toBeNull();
    expect(parseStats({ locations: { A: { mean: 1, std: 2, p5: 0, p95: 3, negShare: 0.1, spread2h: 4 } } })!.get('A')!.std).toBe(2);
  });
});

const U = (o: Partial<BatteryUnit>): BatteryUnit => ({ name: 'U', owner: 'o', county: 'c', lat: 31, lon: -100, mw: 100, mwh: 200, status: 'operating', online: '2025-06', ba: 'ERCO', ...o });
describe('battery layers', () => {
  const units = [U({ name: 'A', mw: 10 }), U({ name: 'B', mw: 300, status: 'planned', online: null, mwh: null }), U({ name: 'C', mw: 50, status: 'planned', online: '2027-01' })];
  it('draws only the switched-on layers, larger squares first', () => {
    expect(batteryMarks(units, { operating: false, planned: false })).toEqual([]);
    expect(batteryMarks(units, { operating: true, planned: false })).toHaveLength(1);
    const both = batteryMarks(units, { operating: true, planned: true });
    expect(both.map((m) => m.title.split(':')[0])).toEqual(['B', 'C', 'A']);
    expect(both[0].size).toBeGreaterThan(both[2].size);
    expect(squareSize(0)).toBe(3);
    expect(squareSize(1e6)).toBe(15);
  });
  it('the tooltip names the unit, MW, MWh and online month', () => {
    expect(unitTitle(units[0])).toBe('A: 10 MW, 200 MWh, online Jun 2025');
    expect(unitTitle(units[1])).toBe('B: 300 MW, MWh not given, expected online date not given');
    expect(onlineLabel('2027-13')).toBe('date not given');
  });
  it('totals and source line come from the file', () => {
    expect(layerTotals(units)).toEqual({ operating: { count: 1, mw: 10 }, planned: { count: 2, mw: 350 } });
    expect(layerSource({ release: '2026-09', asOf: '2026-09-30' })).toBe('EIA-860M, release 2026-09, as of Sep 30, 2026');
  });
});

describe('node links and the compare list', () => {
  const q = (h: string) => new URLSearchParams(h.slice(h.indexOf('?') + 1));
  it('Studio, Day and Prices open at the node, keeping the battery from the address', () => {
    const hash = '#/nodes?mw=50&rte=90&lat=31&lon=-100&mode=realistic&cmp=HB_WEST:2025:2';
    const s = nodeLink('studio', hash, 'RUSSEKST_RN', 2025, 4);
    expect(s.startsWith('#/battery?')).toBe(true);
    expect(q(s).get('loc')).toBe('RUSSEKST_RN');
    expect(q(s).get('year')).toBe('2025');
    expect(q(s).get('dur')).toBe('4');
    expect(q(s).get('mw')).toBe('50');
    expect(q(s).get('rte')).toBe('90');
    expect(q(s).has('lat')).toBe(false);
    expect(nodeLink('day', hash, 'RUSSEKST_RN', 2025, 4).startsWith('#/battery/day?')).toBe(true);
    expect(nodeLink('prices', hash, 'RUSSEKST_RN', 2025, 4).startsWith('#/market?')).toBe(true);
    expect(q(nodeLink('prices', hash, 'RUSSEKST_RN', 2025, 4)).get('loc')).toBe('RUSSEKST_RN');
  });
  it('opens at the Atlas year when the node has a file for it, else its latest year, else not at all', () => {
    expect(priceYear([2024, 2025], 2025)).toBe(2025);
    expect(priceYear([2024], 2026)).toBe(2024);
    expect(priceYear([], 2025)).toBeNull();
    expect(priceYear(undefined, 2025)).toBeNull();
  });
  it('keeps at most three pins, once each, and builds Studio with cmp filled in', () => {
    let pins = addPin([], { location: 'A', year: 2025, durationH: 2 });
    pins = addPin(pins, { location: 'A', year: 2025, durationH: 2 });
    expect(pins).toHaveLength(1);
    pins = addPin(addPin(pins, { location: 'B', year: 2025, durationH: 2 }), { location: 'C', year: 2025, durationH: 2 });
    const full = addPin(pins, { location: 'D', year: 2025, durationH: 2 });
    expect(full).toBe(pins);
    expect(full).toHaveLength(3);
    expect(removePin(full, 'B').map((p) => p.location)).toEqual(['A', 'C']);
    const href = compareLink('#/nodes?mw=50', full);
    expect(href.startsWith('#/battery?')).toBe(true);
    expect(q(href).get('cmp')).toBe('A:2025:2,B:2025:2,C:2025:2');
    expect(q(href).get('mw')).toBe('50');
  });
  it('writes the pins to the address and reads them back', () => {
    const pins = [{ location: 'A', year: 2025, durationH: 2 }];
    const h = withCmp('#/nodes?mw=50', pins);
    expect(h).toContain('cmp=A%3A2025%3A2');
    expect(pinsFromHash(h)).toEqual(pins);
    expect(withCmp(h, [])).toBe('#/nodes?mw=50');
    expect(withCmp('#/nodes', [])).toBe('#/nodes');
  });
});

describe('screener columns', () => {
  const placed = NODES.nodes.find((x) => x.lat != null && x.county == null)!;
  const units = [U({ lat: placed.lat!, lon: placed.lon!, mw: 100 }), U({ lat: placed.lat! + 0.1, lon: placed.lon!, mw: 40, status: 'planned' }), U({ lat: placed.lat! + 3, lon: placed.lon!, mw: 999 })];
  const index = { [placed.code]: { lat: placed.lat!, lon: placed.lon!, county: 'Pecos', nearestCity: 'Fort Stockton', cityKm: 12, kind: 'node' as const, precision: 'plant' as const, hub: 'HB_WEST' } };
  it('adds county, nearest city and the storage within 25 km', () => {
    const e = extraFor(placed, { index, places: null, batteries: units });
    expect(e).toEqual({ county: 'Pecos', city: 'Fort Stockton', operatingMw: 100, plannedMw: 40 });
  });
  it('is empty, not wrong, when a file did not load', () => {
    expect(extraFor(placed, { index: null, places: null, batteries: null })).toEqual({ county: null, city: null, operatingMw: null, plannedMw: null });
    const unplaced = NODES.nodes.find((x) => x.lat == null)!;
    expect(extraFor(unplaced, { index: null, places: null, batteries: units }).operatingMw).toBeNull();
  });
  it('the filter box matches node, county, city and zone', () => {
    const e = extraFor(placed, { index, places: null, batteries: null });
    expect(matchesFilter(placed, e, 'fort stockton')).toBe(true);
    expect(matchesFilter(placed, e, 'pecos')).toBe(true);
    expect(matchesFilter(placed, e, placed.code.toLowerCase())).toBe(true);
    expect(matchesFilter(placed, e, 'nowhere')).toBe(false);
    expect(matchesFilter(placed, e, '')).toBe(true);
  });
  it('the CSV has the new columns beside the old ones, in the header order', () => {
    expect(CSV_HEADERS).toEqual(expect.arrayContaining(['county', 'nearest_city', 'operating_mw_within_25_km', 'planned_mw_within_25_km', 'usd_per_kw_yr', 'capture_rate']));
    const e = extraFor(placed, { index, places: null, batteries: units });
    const row = csvRow(placed, e, hubs);
    expect(row).toHaveLength(CSV_HEADERS.length);
    expect(row[CSV_HEADERS.indexOf('county')]).toBe('Pecos');
    expect(row[CSV_HEADERS.indexOf('operating_mw_within_25_km')]).toBe(100);
    expect(row[CSV_HEADERS.indexOf('node')]).toBe(placed.code);
  });
});

export type { NodeRec };
