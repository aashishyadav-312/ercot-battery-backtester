/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import dataVersion from '../../data/data-version.json';
import { DATA_URL } from '../../v7/data/live';
import { PRICE_CACHE_SIZE, listLocations, liveReachesFurther, loadPrices, priceFileUrl, resetPricesForTests, type NodesIndex } from '.';

vi.mock('../../data/loader', () => ({
  loadPriceIndex: async () => ({
    total_bytes: 3,
    files: [
      { location: 'HB_WEST', year: 2025, file: 'HB_WEST_2025.ebp', bytes: 1 },
      { location: 'HB_WEST', year: 2024, file: 'HB_WEST_2024.ebp', bytes: 1 },
      { location: 'ANSON1_ALL', year: 2025, file: 'ANSON1_ALL_2025.ebp', bytes: 1 },
    ],
  }),
}));

const BASE = `${import.meta.env.BASE_URL}data/prices/`; // built-in files
const V = dataVersion.version;
const LIVE = `${DATA_URL}prices/nodes/`; // node files in the shared data
const GENERATED = '2026-12-12';
const NODES: NodesIndex = {
  format: 'EBP1',
  generated: '2025-12-31',
  years: {
    '2025': {
      through: '2025-12-31',
      count: 4,
      bytes: 4,
      locations: [
        { code: 'ANSON1_ALL', kind: 'node', zone: 'LZ_WEST', bytes: 1 },
        { code: 'HB_WEST', kind: 'hub', zone: null, bytes: 1 },
        { code: 'LZ_NORTH', kind: 'zone', zone: null, bytes: 1 },
        { code: 'ABC_RN', kind: 'node', zone: 'LZ_SOUTH', bytes: 1 },
      ],
    },
    '2026': { through: '2026-12-05', count: 1, bytes: 1, locations: [{ code: 'ABC_RN', kind: 'node', zone: 'LZ_SOUTH', bytes: 1 }] },
  },
};
const PRICE_BYTES = readFileSync(new URL('../../../../results/prices/HB_HOUSTON_2025.ebp', import.meta.url));

function stubFetch(nodes: NodesIndex | null) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.startsWith(`${DATA_URL}meta.json`)) return new Response(JSON.stringify({ generated: GENERATED, through: { prices: '2026-12-05' } }));
    if (url.startsWith(`${LIVE}index.json`)) return nodes ? new Response(JSON.stringify(nodes)) : new Response('not found', { status: 404 });
    if (url.endsWith('.ebp') || url.includes('.ebp?')) return new Response(PRICE_BYTES);
    return new Response('?', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => resetPricesForTests());
afterEach(() => vi.unstubAllGlobals());

describe('without node files', () => {
  it('offers only the built-in locations', async () => {
    stubFetch(null);
    expect(await listLocations()).toEqual([
      { code: 'HB_WEST', kind: 'hub', years: [2024, 2025], builtIn: true },
      { code: 'ANSON1_ALL', kind: 'node', years: [2025], builtIn: true },
    ]);
    expect(await priceFileUrl('ABC_RN', 2025)).toBeNull();
  });

  it('treats an unreadable node index as missing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })));
    expect((await listLocations()).map((l) => l.code)).toEqual(['HB_WEST', 'ANSON1_ALL']);
  });
});

describe('with node files', () => {
  it('merges both lists: hubs, zones, nodes, with years, zone and built-in flag', async () => {
    stubFetch(NODES);
    expect(await listLocations()).toEqual([
      { code: 'HB_WEST', kind: 'hub', years: [2024, 2025], builtIn: true },
      { code: 'LZ_NORTH', kind: 'zone', years: [2025], builtIn: false },
      { code: 'ABC_RN', kind: 'node', zone: 'LZ_SOUTH', years: [2025, 2026], builtIn: false },
      { code: 'ANSON1_ALL', kind: 'node', zone: 'LZ_WEST', years: [2025], builtIn: true },
    ]);
  });

  it('prefers the built-in file, then the node file', async () => {
    stubFetch(NODES);
    expect(await priceFileUrl('HB_WEST', 2025)).toBe(`${BASE}HB_WEST_2025.ebp?v=${V}`);
    expect(await priceFileUrl('ABC_RN', 2026)).toBe(`${LIVE}2026/ABC_RN.ebp?v=${GENERATED}`);
    expect(await priceFileUrl('ABC_RN', 2024)).toBeNull();
  });

  it('uses the node file for a built-in year to date only when the node file reaches a later day', () => {
    expect(liveReachesFurther(NODES, 'ABC_RN', 2026, '2026-10-31')).toBe(true); // node files run to Dec 5
    expect(liveReachesFurther(NODES, 'ABC_RN', 2026, '2026-12-05')).toBe(false);
    expect(liveReachesFurther(NODES, 'ABC_RN', 2026, undefined)).toBe(true); // no built-in file
    expect(liveReachesFurther(NODES, 'HB_WEST', 2026, '2026-10-31')).toBe(false); // not in the 2026 node files
    expect(liveReachesFurther(null, 'ABC_RN', 2026, '2026-10-31')).toBe(false);
  });

  it('reads the node index only when the built-in ten do not have the file', async () => {
    const fetchMock = stubFetch(NODES);
    const nodeIndexFetches = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('nodes/index.json')).length;
    expect(await priceFileUrl('HB_WEST', 2025)).toBe(`${BASE}HB_WEST_2025.ebp?v=${V}`);
    expect(nodeIndexFetches()).toBe(0);
    expect(await priceFileUrl('ABC_RN', 2025)).toBe(`${LIVE}2025/ABC_RN.ebp?v=${GENERATED}`);
    expect(nodeIndexFetches()).toBe(1);
  });
});

describe('loadPrices', () => {
  it('parses a file once and keeps the last few in memory', async () => {
    const fetchMock = stubFetch(NODES);
    const a = await loadPrices('ABC_RN', 2025);
    expect(a.header.location).toBe('HB_HOUSTON'); // the stub serves one real file for every address
    expect(a.rt.price.length).toBeGreaterThan(30_000);
    expect(await loadPrices('ABC_RN', 2025)).toBe(a);
    const fileFetches = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('.ebp')).length;
    expect(fileFetches()).toBe(1);
  });

  it(`keeps only the last ${PRICE_CACHE_SIZE} files`, async () => {
    const codes = Array.from({ length: PRICE_CACHE_SIZE + 1 }, (_, i) => `N${i}_RN`);
    const many: NodesIndex = { ...NODES, years: { '2025': { through: '2025-12-31', count: codes.length, bytes: 1, locations: codes.map((code) => ({ code, kind: 'node' as const, zone: null, bytes: 1 })) } } };
    const fetchMock = stubFetch(many);
    const fileFetches = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('.ebp')).length;
    for (const c of codes) await loadPrices(c, 2025);
    expect(fileFetches()).toBe(codes.length);
    await loadPrices(codes.at(-1)!, 2025); // still in memory
    expect(fileFetches()).toBe(codes.length);
    await loadPrices(codes[0], 2025); // the oldest was dropped
    expect(fileFetches()).toBe(codes.length + 1);
  });

  it('rejects a location-year without prices, and retries after a failure', async () => {
    stubFetch(NODES);
    await expect(loadPrices('NOPE', 2025)).rejects.toThrow('No prices for NOPE in 2025');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 500 })));
    resetPricesForTests();
    await expect(loadPrices('HB_WEST', 2025)).rejects.toThrow('HTTP 500');
  });
});
