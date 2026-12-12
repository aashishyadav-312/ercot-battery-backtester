// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import Atlas, { AtlasView } from './Atlas';
import { MONTHS, usd } from '../data/format';
import { fmtSigned } from '../v6/atlas/metrics';
import type { NodesFile, Selection, TexasGeo } from '../data/types';
import { parseBatteries, type BatteryUnit } from '../v7/assets/nearby';
import { summarize, type RangeValues } from '../v7/nodes/summary';
import { retiredIn } from '../copy/retired';

vi.mock('../config/features', async (orig) => ({ ...(await orig<typeof import('../config/features')>()), V4: false, V5: true }));
const csv = vi.hoisted(() => vi.fn());
vi.mock('../data/format', async (orig) => ({ ...(await orig<typeof import('../data/format')>()), downloadCsv: csv }));

const read = <T,>(f: string): T => JSON.parse(readFileSync(resolve(process.cwd(), '../results', f), 'utf8'));
const N25 = read<NodesFile>('nodes_2025_2h.json');
const N24 = read<NodesFile>('nodes_2024_2h.json');
const GEO: TexasGeo = {
  source: 'test',
  state: { type: 'Feature', properties: { name: 'Texas' }, geometry: { type: 'Polygon', coordinates: [[[-106, 36], [-94, 36], [-94, 26], [-106, 26], [-106, 36]]] } },
  counties: { type: 'FeatureCollection', features: [] },
};
// A small batteries file in the shape of assets/batteries.json (V7 Step 4): the v5 units as operating or planned, plus two queue projects.
const queueUnit = (name: string, lat: number, lon: number, ia: boolean): BatteryUnit => ({ name, owner: 'o', county: 'Pecos', lat, lon, mw: 200, mwh: null, status: 'queue', online: '2029-06', source: 'ercot-gis', approx: 'county', ia });
const V5 = read<{ units: (Omit<BatteryUnit, 'source'> & { ba?: string })[] }>('v5/batteries/tx_batteries.json');
const BATTERIES = parseBatteries({
  generated: '2026-11-30', source: 'test', asOf: '2026-11-30',
  sources: [{ id: 'eia860m', name: 'EIA-860M', url: 'u', asOf: '2026-10-31' }, { id: 'ercot-gis', name: 'ERCOT GIS report', url: 'u', asOf: '2026-11-30' }],
  units: [...V5.units.map((u) => ({ ...u, source: 'eia860m' })), queueUnit('Q1', 31.5, -103, true), queueUnit('Q2', 32, -101, false)],
})!;
const SUMMARY = summarize([{ year: 2024, file: N24 }, { year: 2025, file: N25 }], 2025);
const RANGES = new Map<string, RangeValues | null>(N25.nodes.map((n) => [n.code, { p90: n.da_rev * 0.8, p50: n.da_rev, p10: n.da_rev * 1.2 }]));
const COMPUTED = { summary: SUMMARY, ranges: RANGES, progress: 1, years: [2024, 2025] };
const SEL: Selection = { location: 'HB_HOUSTON', duration: 2, year: 2025, deg: 10 };
const FILES = [{ year: 2024, durationH: 2, file: 'nodes_2024_2h.json' }, { year: 2025, durationH: 2, file: 'nodes_2025_2h.json' }];

// The container loads the manifest and the chosen file through the loader; the unit tests below hand the page its data directly.
const load = vi.hoisted(() => ({ manifest: vi.fn(), file: vi.fn(), texas: vi.fn() }));
vi.mock('../data/loader', async (orig) => ({ ...(await orig<typeof import('../data/loader')>()), loadNodesManifest: load.manifest, loadNodesFile: load.file, loadTexas: load.texas }));
vi.mock('../state', () => ({ useApp: () => ({ sel: { location: 'HB_HOUSTON', duration: 2, year: 2025, deg: 10 } }) }));
vi.mock('../v6/atlas/useAtlasSources', () => ({
  useBatteries: () => null, usePriceYears: () => null, useGeoContext: () => ({ index: null, places: null, batteries: null }),
}));

afterEach(cleanup);
beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  Element.prototype.scrollIntoView ??= () => {};
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => { window.location.hash = '#/nodes?mw=50'; csv.mockClear(); });

type Props = Partial<Parameters<typeof AtlasView>[0]>;
const view = (p: Props = {}) => render(<MantineProvider><AtlasView nodes={N25} geo={GEO} sel={SEL} {...p} /></MantineProvider>);
const q = (href: string) => new URLSearchParams(href.slice(href.indexOf('?') + 1));
const menu = () => screen.getByRole('combobox', { name: 'Map metric' }) as HTMLSelectElement;
const topList = () => within(screen.getByTestId('top-list')).getAllByRole('listitem');
const rank = (n: number, nodes = N25) => nodes.nodes.find((x) => x.rank === n)!;

describe('Atlas year pills (the container)', () => {
  it('opens on the address year, and a year pill loads the other file', async () => {
    load.manifest.mockResolvedValue({ files: FILES });
    load.file.mockImplementation(async (f: string) => (f === 'nodes_2024_2h.json' ? N24 : N25));
    load.texas.mockResolvedValue(GEO);
    render(<MantineProvider><Atlas /></MantineProvider>);
    await waitFor(() => expect(screen.getByTestId('atlas-lede')).toBeTruthy());
    expect(load.file).toHaveBeenCalledWith('nodes_2025_2h.json');
    expect(screen.getByTestId('atlas-lede').textContent).toContain('have complete 2025 prices');
    const years = within(screen.getByRole('group', { name: 'Year' }));
    expect(years.getAllByRole('button').map((b) => b.textContent)).toEqual(['2024', '2025']);
    expect(years.getByRole('button', { name: '2025' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(years.getByRole('button', { name: '2024' }));
    await waitFor(() => expect(screen.getByTestId('atlas-lede').textContent).toContain('have complete 2024 prices'));
    expect(load.file).toHaveBeenCalledWith('nodes_2024_2h.json');
    expect(within(screen.getByRole('group', { name: 'Year' })).getByRole('button', { name: '2024' }).getAttribute('aria-pressed')).toBe('true');
    // the ranked list is the 2024 file's
    const best = [...N24.nodes].sort((a, b) => b.rev - a.rev)[0];
    expect(topList()[0].textContent).toContain(best.code);
  });

  it('a year added to the manifest shows up as a pill, and one duration means no duration pills', async () => {
    load.manifest.mockResolvedValue({ files: [...FILES, { year: 2027, durationH: 2, file: 'nodes_2027_2h.json' }] });
    load.file.mockResolvedValue(N25);
    load.texas.mockResolvedValue(GEO);
    render(<MantineProvider><Atlas /></MantineProvider>);
    await waitFor(() => expect(screen.getByRole('group', { name: 'Year' })).toBeTruthy());
    expect(within(screen.getByRole('group', { name: 'Year' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['2024', '2025', '2027']);
    expect(screen.queryByRole('group', { name: 'Battery duration' })).toBeNull();
  });

  it('adds a duration pill only when files for more than one duration exist', async () => {
    load.manifest.mockResolvedValue({ files: [...FILES, { year: 2025, durationH: 4, file: 'nodes_2025_4h.json' }] });
    load.file.mockResolvedValue(N25);
    load.texas.mockResolvedValue(GEO);
    render(<MantineProvider><Atlas /></MantineProvider>);
    await waitFor(() => expect(screen.getByRole('group', { name: 'Battery duration' })).toBeTruthy());
    expect(within(screen.getByRole('group', { name: 'Battery duration' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['2-hour', '4-hour']);
  });

  it('works with no manifest: one file, the pills still show the year', async () => {
    load.manifest.mockRejectedValue(new Error('404'));
    load.file.mockResolvedValue(N25);
    load.texas.mockResolvedValue(GEO);
    render(<MantineProvider><Atlas /></MantineProvider>);
    await waitFor(() => expect(screen.getByTestId('atlas-lede')).toBeTruthy());
    expect(load.file).toHaveBeenCalledWith('nodes_2025_2h.json');
  });
});

describe('Atlas metric menu', () => {
  it('lists the five metrics, and a change moves the ranked list, the card value and the dot scale', () => {
    const { container } = view({ computed: COMPUTED });
    expect(within(menu()).getAllByRole('option').map((o) => o.textContent)).toEqual(['Revenue', 'Premium over hub', 'P50 range (plan)', 'Years in top 25%', 'Capture rate']);
    expect(screen.queryByRole('group', { name: 'Map metric' })).toBeNull();
    const sizes = () => [...container.querySelectorAll('svg[role="img"] circle')].map((c) => c.getAttribute('r')).join(',');
    const before = sizes();

    fireEvent.change(menu(), { target: { value: 'p50' } });
    const byP50 = [...N25.nodes].sort((a, b) => RANGES.get(b.code)!.p50 - RANGES.get(a.code)!.p50)[0];
    expect(topList()[0].textContent).toContain(byP50.code);
    expect(topList()[0].textContent).toContain(usd(byP50.da_rev, 1));
    expect(sizes()).not.toBe(before);

    fireEvent.change(menu(), { target: { value: 'premium' } });
    const byPremium = [...N25.nodes].sort((a, b) => SUMMARY.get(b.code)!.premium! - SUMMARY.get(a.code)!.premium!)[0];
    expect(topList()[0].textContent).toContain(byPremium.code);
    expect(topList()[0].textContent).toContain(fmtSigned(SUMMARY.get(byPremium.code)!.premium));
    expect(screen.getByTestId('atlas-metric-long').textContent).toContain('own trading hub');

    fireEvent.change(menu(), { target: { value: 'topYears' } });
    const most = Math.max(...N25.nodes.map((n) => SUMMARY.get(n.code)!.topYears));
    expect(topList()[0].textContent).toContain(String(most));
  });

  it('premium and the range stay empty, and say why, until they are worked out', () => {
    view();
    fireEvent.change(menu(), { target: { value: 'premium' } });
    expect(screen.getByTestId('top-list').children).toHaveLength(0);
    expect(screen.getByTestId('atlas-waiting')).toBeTruthy();
  });

  it('a metric offered with the computed data keeps working when the node changes year', () => {
    const { rerender } = view({ computed: COMPUTED });
    fireEvent.change(menu(), { target: { value: 'p50' } });
    rerender(<MantineProvider><AtlasView nodes={N25} geo={GEO} sel={SEL} computed={{ ...COMPUTED, ranges: null, progress: 0.4 }} /></MantineProvider>);
    expect(menu().value).toBe('p50');
    expect(screen.getByTestId('atlas-waiting').textContent).toContain('40% done');
  });
});

describe('Atlas month play', () => {
  const slider = () => screen.getByRole('slider', { name: 'Month' }) as HTMLInputElement;
  it('starts on the full year; the slider reads `monthly` for each month and says the month', () => {
    view();
    expect(slider().getAttribute('aria-valuetext')).toBe('Full year');
    const n = rank(1);
    fireEvent.change(slider(), { target: { value: '8' } }); // 1 is January, so 8 is August
    expect(slider().getAttribute('aria-valuetext')).toBe('Aug');
    expect(screen.getByTestId('node-value').textContent).toBe(usd(n.monthly[7], 2));
    expect(screen.getByTestId('atlas-metric-long').textContent).toContain('in Aug');
    const best = [...N25.nodes].sort((a, b) => b.monthly[7] - a.monthly[7])[0];
    expect(topList()[0].textContent).toContain(best.code);
    fireEvent.change(slider(), { target: { value: '0' } });
    expect(screen.getByTestId('node-value').textContent).toBe(usd(n.rev, 1));
  });
  it('only Revenue has months; the other metrics switch the slider off', () => {
    view({ computed: COMPUTED });
    fireEvent.change(menu(), { target: { value: 'capture' } });
    expect(slider().disabled).toBe(true);
    expect(screen.getByTestId('node-value').textContent).not.toContain('$');
    fireEvent.change(menu(), { target: { value: 'p50' } });
    expect(slider().disabled).toBe(true);
  });
  it('plays through the months and stops after December', () => {
    vi.useFakeTimers();
    try {
      view();
      fireEvent.click(screen.getByRole('button', { name: 'Play' }));
      expect(slider().getAttribute('aria-valuetext')).toBe('Jan');
      act(() => { vi.advanceTimersByTime(900); });
      expect(slider().getAttribute('aria-valuetext')).toBe('Feb');
      act(() => { vi.advanceTimersByTime(900 * 12); });
      expect(slider().getAttribute('aria-valuetext')).toBe('Dec');
      expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });
  it('with reduced motion there is a slider and no play button', () => {
    const mm = window.matchMedia;
    window.matchMedia = ((qs: string) => ({ matches: /reduce/.test(qs), media: qs, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as never;
    try {
      view();
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
      expect(slider()).toBeTruthy();
    } finally { window.matchMedia = mm; }
  });
});

describe('Atlas layers', () => {
  const rects = (c: HTMLElement) => c.querySelectorAll('[data-testid="battery-layer"] rect');
  const by = (status: string) => BATTERIES.units.filter((u) => u.status === status);
  it('three switches draw operating, planned and queued batteries behind the dots, and add them to the legend with the sources', () => {
    const { container } = view({ batteries: BATTERIES });
    const [op, pl, qu] = [by('operating'), by('planned'), by('queue')];
    expect(qu).toHaveLength(2);
    expect(rects(container)).toHaveLength(0);
    expect(screen.queryByTestId('legend-source')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Operating batteries' }));
    expect(rects(container)).toHaveLength(op.length);
    expect(screen.getByTestId('legend-operating').textContent).toContain('Operating batteries');
    expect(screen.getByTestId('legend-source').textContent).toContain('EIA-860M, as of Oct 31, 2026');
    fireEvent.click(screen.getByRole('switch', { name: 'Planned batteries' }));
    expect(rects(container)).toHaveLength(op.length + pl.length);
    fireEvent.click(screen.getByRole('switch', { name: 'ERCOT queue' }));
    expect(rects(container)).toHaveLength(op.length + pl.length + qu.length);
    expect(container.querySelectorAll('[data-testid="battery-layer"] rect[data-status="queue"]')).toHaveLength(2);
    expect(screen.getByTestId('legend-queue').textContent).toContain('ERCOT queue (2, 400 MW');
    expect(screen.getByTestId('legend-source').textContent).toContain('county centre');
    fireEvent.click(screen.getByRole('switch', { name: 'Operating batteries' }));
    expect(rects(container)).toHaveLength(pl.length + qu.length);
    expect(screen.queryByTestId('legend-operating')).toBeNull();
    // squares sit before the node dots in the drawing, so the dots are on top
    const svg = container.querySelector('svg[role="img"]')!;
    const kids = [...svg.children];
    expect(kids.indexOf(container.querySelector('[data-testid="battery-layer"]')!)).toBeLessThan(kids.findIndex((k) => k.querySelector('circle')));
    // tooltip: name, MW, MWh, online month
    expect(rects(container)[0].querySelector('title')!.textContent).toMatch(/: [\d,]+ MW, .*(MWh|MWh not given), (expected online|online|projected online) /);
  });
  it('the switches are off until the battery file has loaded', () => {
    view({ batteries: null });
    for (const name of ['Operating batteries', 'Planned batteries', 'ERCOT queue']) expect((screen.getByRole('switch', { name }) as HTMLInputElement).disabled).toBe(true);
  });
});

describe('Atlas filters', () => {
  it('the minimum revenue slider leaves lower nodes out of the list and the table', () => {
    const { container } = view();
    const sorted = [...N25.nodes].sort((a, b) => b.rev - a.rev);
    const cut = Math.ceil(sorted[30].rev);
    const keep = N25.nodes.filter((n) => n.rev >= cut);
    fireEvent.change(screen.getByTestId('min-revenue'), { target: { value: String(cut) } });
    expect(topList().length).toBe(Math.min(12, keep.length));
    expect(screen.getByText(new RegExp(`${keep.length} of ${N25.nodes.length} nodes`))).toBeTruthy();
    expect(screen.getByText(new RegExp(`Showing ${Math.min(25, keep.length)} of ${keep.length}\\.`))).toBeTruthy();
    expect(container.querySelectorAll('g[data-out]').length).toBeGreaterThan(0);
  });
});

describe('Atlas node card', () => {
  const PY = new Map([['RUSSEKST_RN', [2024, 2025]], ['HB_WEST', [2024, 2025, 2026]], ['HB_HOUSTON', [2025]]]);
  const open = (code: string, py: Map<string, number[]> | null = PY) => view({ sel: { ...SEL, location: code }, priceYears: py });
  it('builds the Studio, Day and Markets addresses for a node with a price file, keeping the battery', () => {
    window.location.hash = '#/nodes?mw=50&rte=90';
    open('RUSSEKST_RN');
    const studio = screen.getByTestId('act-studio').getAttribute('href')!;
    const day = screen.getByTestId('act-day').getAttribute('href')!;
    const prices = screen.getByTestId('act-prices').getAttribute('href')!;
    expect(studio.startsWith('#/battery?')).toBe(true);
    expect(day.startsWith('#/battery/day?')).toBe(true);
    expect(prices.startsWith('#/market?')).toBe(true);
    for (const h of [studio, day, prices]) {
      expect(q(h).get('loc')).toBe('RUSSEKST_RN');
      expect(q(h).get('year')).toBe('2025');
      expect(q(h).get('dur')).toBe('2');
      expect(q(h).get('mw')).toBe('50');
      expect(q(h).get('rte')).toBe('90');
    }
    expect(screen.getByRole('link', { name: 'Run in Battery' })).toBe(screen.getByTestId('act-studio'));
    expect(screen.getByRole('link', { name: 'Replay its best day' })).toBeTruthy();
    expect(screen.queryByTestId('act-note')).toBeNull();
    expect(document.body.textContent).not.toMatch(/nearest of (the )?10|Study sites/i);
  });
  it('a node with no price file opens its hub, and says so', () => {
    const n = N25.nodes.find((x) => x.hub === 'HB_WEST' && x.code !== 'RUSSEKST_RN')!;
    open(n.code);
    expect(q(screen.getByTestId('act-studio').getAttribute('href')!).get('loc')).toBe('HB_WEST');
    expect(screen.getByTestId('act-note').textContent).toContain(`${n.code} has no price file yet`);
    expect((screen.getByTestId('act-compare') as HTMLButtonElement).disabled).toBe(true);
  });
  it('a year the node has no file for opens at its latest year', () => {
    open('RUSSEKST_RN', new Map([['RUSSEKST_RN', [2024]]]));
    expect(q(screen.getByTestId('act-studio').getAttribute('href')!).get('year')).toBe('2024');
  });
  it('removed the links to Study sites', () => {
    open('RUSSEKST_RN');
    expect(screen.queryByText(/in Study sites/)).toBeNull();
    expect(screen.queryByRole('link', { name: /Full results for every year/ })).toBeNull();
  });
});

describe('Atlas compare tray', () => {
  const withFiles = N25.nodes.filter((n) => n.lat != null).slice(0, 5);
  const PY = new Map(withFiles.map((n) => [n.code, [2025]] as [string, number[]]));
  const pick = (code: string) => fireEvent.click(within(screen.getByTestId('top-list')).getByText(code).closest('button')!);
  it('keeps up to three nodes, in the address, and the button opens Studio with cmp filled in', () => {
    view({ priceYears: PY });
    expect(screen.queryByTestId('compare-tray')).toBeNull();
    const codes = [...N25.nodes].sort((a, b) => b.rev - a.rev).slice(0, 12).map((n) => n.code).filter((c) => PY.has(c));
    const four = [...PY.keys()].slice(0, 4);
    for (const c of four) {
      // a node outside the top 12 cannot be clicked in the list, so choose through the table
      const row = within(screen.getByTestId('node-table')).queryByText(c);
      if (row) fireEvent.click(row.closest('th')!.querySelector('button')!); else if (codes.includes(c)) pick(c);
      fireEvent.click(screen.getByTestId('act-compare'));
    }
    const tray = within(screen.getByTestId('compare-tray'));
    expect(tray.getAllByRole('listitem')).toHaveLength(3);
    expect(tray.getByText('Compare 3 of 3')).toBeTruthy();
    // the fourth could not be added
    expect(tray.queryByText(four[3])).toBeNull();
    expect((screen.getByTestId('act-compare') as HTMLButtonElement).disabled).toBe(true);
    const href = tray.getByTestId('compare-open').getAttribute('href')!;
    expect(href.startsWith('#/battery?')).toBe(true);
    expect(q(href).get('cmp')).toBe(four.slice(0, 3).map((c) => `${c}:2025:2`).join(','));
    expect(window.location.hash).toContain('cmp=');
    fireEvent.click(tray.getByRole('button', { name: `Remove ${four[0]} from compare` }));
    expect(within(screen.getByTestId('compare-tray')).getAllByRole('listitem')).toHaveLength(2);
  });
  it('opens with the pins a link from Studio carries', () => {
    window.location.hash = `#/nodes?cmp=${withFiles[0].code}:2025:2,${withFiles[1].code}:2025:2`;
    view({ priceYears: PY });
    expect(within(screen.getByTestId('compare-tray')).getAllByRole('listitem')).toHaveLength(2);
  });
});

describe('Atlas screener', () => {
  const rows = () => within(within(screen.getByTestId('node-table')).getAllByRole('rowgroup')[1]).getAllByRole('row');
  const placed = N25.nodes.find((n) => n.lat != null && n.county == null)!;
  const unit = (o: Partial<BatteryUnit>): BatteryUnit => ({ name: 'Test BESS', owner: 'o', county: 'Pecos', lat: placed.lat!, lon: placed.lon!, mw: 123, mwh: 246, status: 'operating', online: '2025-01', source: 'eia860m', ...o });
  const context = {
    index: { [placed.code]: { lat: placed.lat!, lon: placed.lon!, county: 'Pecos', nearestCity: 'Fort Stockton', cityKm: 12, kind: 'node' as const, precision: 'plant' as const, hub: 'HB_WEST' } },
    places: null,
    batteries: [unit({}), unit({ name: 'Planned', mw: 50, status: 'planned' }), unit({ name: 'Q', mw: 400, status: 'queue', mwh: null, ia: false })],
  };
  it('has the columns of the plan: premium, P50, P90, rank, years in the top quarter and the batteries within 50 miles', () => {
    view({ context, computed: COMPUTED });
    const heads = within(screen.getByTestId('node-table')).getAllByRole('columnheader').map((h) => h.textContent!.replace(/[ ↓↑]+$/, ''));
    expect(heads).toEqual(['#', 'Node', 'Hub', 'County', '$/kW-yr', 'Premium, 12 mo', 'P50', 'P90', 'Rank', 'Years in top 25%', 'MW within 50 mi, operating', 'MW within 50 mi, planned and queued']);
  });
  it('shows each node its own premium, range, rank, years and batteries', () => {
    view({ context, computed: COMPUTED });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter nodes' }), { target: { value: placed.code } });
    const s = SUMMARY.get(placed.code)!;
    const cells = within(rows()[0]).getAllByRole('cell').map((c) => c.textContent);
    expect(cells).toEqual(expect.arrayContaining([fmtSigned(s.premium), usd(placed.da_rev, 1), usd(placed.da_rev * 0.8, 1), `${s.topYears} of ${s.yearsOn}`, '123', '450']));
    expect(rows()[0].textContent).toMatch(/Top \d+%/);
  });
  it('the filter box narrows the rows by county, city or node', () => {
    view({ context });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter nodes' }), { target: { value: 'fort stockton' } });
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain(placed.code);
    expect(rows()[0].textContent).toContain('Pecos');
    expect(rows()[0].textContent).toContain('123');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter nodes' }), { target: { value: 'zzzz' } });
    expect(screen.getByText(/Showing 0 of 0/)).toBeTruthy();
  });
  it('the CSV has the new columns and one row per node shown', () => {
    view({ context, computed: COMPUTED });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter nodes' }), { target: { value: placed.code } });
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    const [name, headers, body] = csv.mock.calls[0];
    expect(name).toBe('ercot_nodes_2025_2h.csv');
    expect(headers).toEqual(expect.arrayContaining(['county', 'nearest_city', 'operating_mw_within_50_mi', 'planned_mw_within_50_mi', 'queue_mw_within_50_mi', 'p50_plan_usd_per_kw_yr', 'p90_plan_usd_per_kw_yr', 'premium_usd_per_kw_month']));
    expect(body[0][headers.indexOf('nearest_city')]).toBe('Fort Stockton');
    expect(body[0][headers.indexOf('operating_mw_within_50_mi')]).toBe(123);
    expect(body[0][headers.indexOf('queue_mw_within_50_mi')]).toBe(400);
    expect(body[0][headers.indexOf('p50_plan_usd_per_kw_yr')]).toBe(placed.da_rev);
    expect(body[0]).toHaveLength(headers.length);
  });
  it('sorts by the battery column', () => {
    view({ context });
    fireEvent.click(within(screen.getByTestId('node-table')).getByRole('button', { name: /^MW within 50 mi, operating/ }));
    expect(rows()[0].textContent).toContain(placed.code);
  });
});

describe('Atlas vocabulary', () => {
  it('shows none of the retired labels', () => {
    view({ batteries: BATTERIES });
    expect(retiredIn(document.body.textContent ?? '')).toEqual([]);
    expect(MONTHS).toHaveLength(12);
  });
});
