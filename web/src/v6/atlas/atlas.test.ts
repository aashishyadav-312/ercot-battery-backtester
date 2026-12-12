import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { NodeRec, NodesFile } from '../../data/types';
import { mapDots } from '../../data/home';
import { atlasFiles, durationsOf, fileFor, mergeFiles, parseRunIndex, pickFile, yearPill, yearsFor } from './years';
import { METRIC_DEFS, NO_METRIC_CTX, availableMetrics, buildDots, fmtSigned, fmtValue, monthValue, rankBy, valueOf, yearScale } from './metrics';
import { addPin, compareLink, nodeLink, pinsFromHash, priceYear, removePin, withCmp } from './links';
import { batteryMarks, layerSource, layerTotals, onlineLabel, squareSize, unitTitle } from './layers';
import { comingMw, extraFor, matchesFilter } from './screener';
import { CSV_HEADERS, csvRow } from './Screener';
import type { BatteryUnit } from '../../v7/assets/nearby';
import type { NodeSummary, RangeValues } from '../../v7/nodes/summary';

const read = <T,>(f: string): T => JSON.parse(readFileSync(resolve(process.cwd(), '../results', f), 'utf8'));
const NODES = read<NodesFile>('nodes_2025_2h.json');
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
  it('joins the shared run files: the same year and duration comes from /data/, new ones are added', () => {
    const live = parseRunIndex({ files: [
      { year: 2026, dur: 2, partial: true, through: '2026-12-05', file: 'nodes_2026_2h.json' },
      { year: 2025, dur: 2, file: 'nodes_2025_2h.json' },
      { year: 2026, dur: 1, partial: true, file: 'nodes_2026_1h.json' },
      { year: 'x', dur: 2, file: 'bad.json' }, { year: 2026, dur: 2, file: '../escape.json' }, null,
    ] });
    expect(live.map((f) => `${f.year}/${f.durationH}`)).toEqual(['2026/2', '2025/2', '2026/1']);
    expect(live[0]).toMatchObject({ live: true, partial: true, through: '2026-12-05' });
    const merged = mergeFiles(files, live);
    expect(merged.map((f) => `${f.year}/${f.durationH}${f.live ? '*' : ''}`)).toEqual(['2024/2', '2025/2*', '2025/4', '2026/1*', '2026/2*']);
    expect(parseRunIndex(null)).toEqual([]);
    expect(mergeFiles(files, [])).toEqual(files);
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
  const summary = new Map<string, NodeSummary>([[n.code, { code: n.code, percentile: 93.1, topYears: 2, yearsOn: 3, premium: 2.915, premiumMonths: 12 }]]);
  const ranges = new Map<string, RangeValues | null>([[n.code, { p90: 40, p50: 52.3, p10: 63 }], ['NOPE', null]]);
  const ctx = { summary, ranges };
  it('the menu is the five metrics of the plan', () => {
    expect(availableMetrics().map((m) => m.label)).toEqual(['Revenue', 'Premium over hub', 'P50 range (plan)', 'Years in top 25%', 'Capture rate']);
    expect(availableMetrics()).toBe(METRIC_DEFS);
  });
  it('reads each metric from the node file and the computed summaries', () => {
    expect(valueOf(n, 'rev', NO_METRIC_CTX)).toBe(n.rev);
    expect(valueOf(n, 'capture', NO_METRIC_CTX)).toBe(n.capture);
    expect(valueOf(n, 'premium', ctx)).toBe(2.915);
    expect(valueOf(n, 'topYears', ctx)).toBe(2);
    expect(valueOf(n, 'p50', ctx)).toBe(52.3);
  });
  it('a metric that is not worked out yet, or a node with too little history, has no value', () => {
    for (const id of ['premium', 'topYears', 'p50'] as const) expect(valueOf(n, id, NO_METRIC_CTX)).toBeNull();
    const other = NODES.nodes.find((x) => x.code !== n.code)!;
    expect(valueOf(other, 'premium', ctx)).toBeNull();
    expect(valueOf({ ...other, code: 'NOPE' }, 'p50', ctx)).toBeNull();
  });
  it('formats each metric in its own unit', () => {
    expect(fmtValue('rev', 12.345)).toBe('$12.3');
    expect(fmtValue('p50', 52.34)).toBe('$52.3');
    expect(fmtValue('capture', 0.5)).toBe('50%');
    expect(fmtValue('premium', 2.915)).toBe('+$2.92');
    expect(fmtValue('premium', -0.4)).toBe('\u2212$0.40');
    expect(fmtValue('topYears', 3)).toBe('3');
    expect(fmtValue('p50', null)).toBe('–');
    expect(fmtSigned(0)).toBe('+$0.00');
  });
  it('the dots follow the metric: size and colour tier come from its values', () => {
    const rev = buildDots(NODES.nodes, (x) => valueOf(x, 'rev', NO_METRIC_CTX));
    const cap = buildDots(NODES.nodes, (x) => valueOf(x, 'capture', NO_METRIC_CTX));
    // the same rule as the Home map, so the revenue dots equal mapDots
    expect(rev.map((d) => [d.code, d.r, d.tier])).toEqual(mapDots(NODES.nodes, 'rev').map((d) => [d.code, d.r, d.tier]));
    expect(cap.map((d) => [d.code, d.r, d.tier])).toEqual(mapDots(NODES.nodes, 'capture').map((d) => [d.code, d.r, d.tier]));
    expect(rev.at(-1)!.norm).toBe(1);
  });
  it('a node with no value is not drawn and not ranked', () => {
    const dots = buildDots(NODES.nodes, (x) => valueOf(x, 'premium', ctx));
    expect(dots.map((d) => d.code)).toEqual([n.code].filter((c) => NODES.nodes.find((x) => x.code === c)!.lat != null));
    expect(rankBy(NODES.nodes, (x) => valueOf(x, 'premium', ctx), null, 12).map((x) => x.code)).toEqual([n.code]);
  });
  it('month play reads `monthly` and keeps one scale for all months', () => {
    expect(monthValue(n, 'rev', 7)).toBe(n.monthly[7]);
    expect(monthValue(n, 'capture', 7)).toBeNull();
    expect(monthValue(n, 'p50', 7)).toBeNull();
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

const U = (o: Partial<BatteryUnit>): BatteryUnit => ({ name: 'U', owner: 'o', county: 'c', lat: 31, lon: -100, mw: 100, mwh: 200, status: 'operating', online: '2025-06', source: 'eia860m', ...o });
describe('battery layers', () => {
  const units = [
    U({ name: 'A', mw: 10 }), U({ name: 'B', mw: 300, status: 'planned', online: null, mwh: null }), U({ name: 'C', mw: 50, status: 'planned', online: '2027-01' }),
    U({ name: 'Q', mw: 200, status: 'queue', mwh: null, online: '2029-06', source: 'ercot-gis', approx: 'county', ia: false }),
  ];
  const off = { operating: false, planned: false, queue: false };
  it('draws only the switched-on layers, larger squares first', () => {
    expect(batteryMarks(units, off)).toEqual([]);
    expect(batteryMarks(units, { ...off, operating: true })).toHaveLength(1);
    expect(batteryMarks(units, { ...off, queue: true }).map((m) => m.status)).toEqual(['queue']);
    const all = batteryMarks(units, { operating: true, planned: true, queue: true });
    expect(all.map((m) => m.title.split(':')[0].replace(/^.*\. /, ''))).toEqual(['B', 'Q', 'C', 'A']);
    expect(all[0].size).toBeGreaterThan(all[3].size);
    expect(squareSize(0)).toBe(3);
    expect(squareSize(1e6)).toBe(15);
  });
  it('the tooltip names the unit, MW, MWh and online month; a queue project says where it is placed', () => {
    expect(unitTitle(units[0])).toBe('A: 10 MW, 200 MWh, online Jun 2025');
    expect(unitTitle(units[1])).toBe('B: 300 MW, MWh not given, expected online date not given');
    expect(unitTitle(units[3])).toBe('ERCOT queue, no interconnection agreement yet. Q: 200 MW, MWh not given, projected online Jun 2029, approximate location (county centre)');
    expect(unitTitle({ ...units[3], ia: true, approx: undefined })).toContain('interconnection agreement signed');
    expect(onlineLabel('2027-13')).toBe('date not given');
  });
  it('totals and source line come from the file', () => {
    expect(layerTotals(units)).toEqual({ operating: { count: 1, mw: 10 }, planned: { count: 2, mw: 350 }, queue: { count: 1, mw: 200 } });
    const sources = [{ id: 'eia860m', name: 'EIA-860M', url: 'u', asOf: '2026-10-31' }, { id: 'ercot-gis', name: 'ERCOT GIS report', url: 'u', asOf: '2026-11-30' }];
    expect(layerSource({ sources, asOf: '2026-11-30' })).toBe('EIA-860M, as of Oct 31, 2026; ERCOT GIS report, as of Nov 30, 2026');
    expect(layerSource({ sources: [], asOf: '2026-11-30' })).toBe('as of Nov 30, 2026');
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
  // 0.1 degree of latitude is about 7 miles; 3 degrees is about 207 miles.
  const units = [
    U({ lat: placed.lat!, lon: placed.lon!, mw: 100 }), U({ lat: placed.lat! + 0.1, lon: placed.lon!, mw: 40, status: 'planned' }),
    U({ lat: placed.lat! + 0.2, lon: placed.lon!, mw: 500, status: 'queue', ia: true }), U({ lat: placed.lat! - 0.2, lon: placed.lon!, mw: 300, status: 'queue' }),
    U({ lat: placed.lat! + 3, lon: placed.lon!, mw: 999 }),
  ];
  const index = { [placed.code]: { lat: placed.lat!, lon: placed.lon!, county: 'Pecos', nearestCity: 'Fort Stockton', cityKm: 12, kind: 'node' as const, precision: 'plant' as const, hub: 'HB_WEST' } };
  it('adds county, nearest city and the batteries within 50 miles, by status', () => {
    const e = extraFor(placed, { index, places: null, batteries: units });
    expect(e).toEqual({ county: 'Pecos', city: 'Fort Stockton', operatingMw: 100, plannedMw: 40, queueMw: 800, signedMw: 500 });
    expect(comingMw(e)).toBe(840);
  });
  it('is empty, not wrong, when a file did not load', () => {
    const none = { county: null, city: null, operatingMw: null, plannedMw: null, queueMw: null, signedMw: null };
    expect(extraFor(placed, { index: null, places: null, batteries: null })).toEqual(none);
    expect(comingMw(none)).toBeNull();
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
  it('the CSV carries every table column and the range, in the header order', () => {
    expect(CSV_HEADERS).toEqual(expect.arrayContaining(['county', 'nearest_city', 'usd_per_kw_yr', 'premium_usd_per_kw_month', 'p90_plan_usd_per_kw_yr', 'p50_plan_usd_per_kw_yr', 'years_in_top_25', 'operating_mw_within_50_mi']));
    const e = extraFor(placed, { index, places: null, batteries: units });
    const summary = new Map<string, NodeSummary>([[placed.code, { code: placed.code, percentile: 93.1, topYears: 2, yearsOn: 3, premium: 2.5, premiumMonths: 12 }]]);
    const ranges = new Map<string, RangeValues | null>([[placed.code, { p90: 40, p50: 52.3, p10: 63 }]]);
    const row = csvRow(placed, e, { summary, ranges });
    expect(row).toHaveLength(CSV_HEADERS.length);
    const at = (h: string) => row[CSV_HEADERS.indexOf(h)];
    expect(at('county')).toBe('Pecos');
    expect(at('node')).toBe(placed.code);
    expect(at('operating_mw_within_50_mi')).toBe(100);
    expect(at('queue_mw_within_50_mi')).toBe(800);
    expect(at('p50_plan_usd_per_kw_yr')).toBe(52.3);
    expect(at('p90_plan_usd_per_kw_yr')).toBe(40);
    expect(at('top_percent')).toBe(7);
    expect(at('years_in_top_25')).toBe(2);
    expect(csvRow(placed, e, { summary: null, ranges: null }).filter((v) => v === null).length).toBeGreaterThanOrEqual(8); // not worked out yet: empty cells, not zeros
  });
});

export type { NodeRec };
