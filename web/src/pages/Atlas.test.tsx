// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { AtlasView } from './Atlas';
import { num, pct, usd } from '../data/format';
import type { NodeRec, NodesFile, Selection, TexasGeo } from '../data/types';
import { retiredIn } from '../copy/retired';
import { summarize, type RangeValues } from '../v7/nodes/summary';
import { fmtSigned } from '../v6/atlas/metrics';
import { topLabel } from '../v7/nodes/rank';

vi.mock('../config/features', async (orig) => ({ ...(await orig<typeof import('../config/features')>()), V5: false })); // these tests describe the shell with V5 off

afterEach(cleanup);
beforeAll(() => {
  // jsdom has no matchMedia; Mantine and the scroll-into-view call ask for it.
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  Element.prototype.scrollIntoView ??= () => {};
  // nor ResizeObserver, which Mantine's Select uses.
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});

// Real results file: every figure checked here is recomputed in the test from the data the page loads.
const read = <T,>(f: string): T => JSON.parse(readFileSync(resolve(process.cwd(), '../results', f), 'utf8'));
const NODES = read<NodesFile>('nodes_2025_2h.json');
const GEO: TexasGeo = {
  source: 'test',
  state: { type: 'Feature', properties: { name: 'Texas' }, geometry: { type: 'Polygon', coordinates: [[[-106, 36], [-94, 36], [-94, 26], [-106, 26], [-106, 36]]] } },
  counties: { type: 'FeatureCollection', features: [] },
};
const SEL: Selection = { location: 'HB_HOUSTON', duration: 2, year: 2025, deg: 10 };
const N24 = read<NodesFile>('nodes_2024_2h.json');
// What the page works out from the two years on file, and a stand-in range (the real resampler is tested in v7/range).
const SUMMARY = summarize([{ year: 2024, file: N24 }, { year: 2025, file: NODES }], 2025);
const RANGES = new Map<string, RangeValues | null>(NODES.nodes.map((n) => [n.code, { p90: n.da_rev * 0.8, p50: n.da_rev, p10: n.da_rev * 1.2 }]));
const COMPUTED = { summary: SUMMARY, ranges: RANGES, progress: 1, years: [2024, 2025] };
const rank1 = NODES.nodes.find((n) => n.rank === 1)!;
const isPlaced = (n: NodeRec) => n.lat != null && n.lon != null;

const view = (sel = SEL, computed?: typeof COMPUTED) => render(<MantineProvider><AtlasView nodes={NODES} geo={GEO} sel={sel} computed={computed} /></MantineProvider>);

describe('Atlas shows the loaded numbers', () => {
  it('lede counts every node, the placed ones and the rest', () => {
    view();
    const placed = NODES.nodes.filter(isPlaced).length;
    const t = screen.getByTestId('atlas-lede').textContent!;
    expect(t).toContain(`${num(NODES.nodes.length)} ERCOT resource nodes have complete ${NODES.meta.year} prices`);
    expect(t).toContain(`${num(placed)} of them are placed`);
    expect(t).toContain(`The other ${num(NODES.nodes.length - placed)} are listed`);
  });

  it('opens on the rank-1 node, with its figures and "Open report" first', () => {
    view();
    const card = screen.getByTestId('node-card');
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe(rank1.code);
    expect(screen.getByTestId('node-value').textContent).toBe(usd(rank1.rev, 1));
    expect(screen.getByTestId('stat-capture').textContent).toBe(pct(rank1.capture));
    expect(screen.getByTestId('geo-note').textContent).toMatch(/under review/);
    // nothing is worked out yet: an ellipsis, never a made-up number
    expect(screen.getByTestId('stat-premium').textContent).toBe('…');
    expect(screen.getByTestId('stat-p50').textContent).toBe('…');
    // the first action is the report, at this battery length
    const actions = within(screen.getByTestId('node-actions'));
    expect(actions.getAllByRole('link')[0].textContent).toBe('Open report');
    expect(screen.getByTestId('act-report').getAttribute('href')).toBe(`#/nodes/report?loc=${rank1.code}&rd=2`);
    // twelve monthly bars, each with its value as text
    const months = within(card).getByRole('list', { name: /by month/ });
    expect(within(months).getAllByRole('listitem')).toHaveLength(12);
    expect(months.textContent).toContain(usd(rank1.monthly[1], 2));
  });

  it('the node card shows premium, range, rank and years from the data once they are worked out', () => {
    view(SEL, COMPUTED);
    const s = SUMMARY.get(rank1.code)!;
    expect(screen.getByTestId('stat-premium').textContent).toBe(`${fmtSigned(s.premium)}/mo`);
    expect(screen.getByTestId('stat-p50').textContent).toBe(usd(rank1.da_rev, 1));
    expect(screen.getByTestId('stat-pct').textContent).toBe(topLabel(s.percentile));
    expect(screen.getByTestId('stat-years').textContent).toBe(`${s.topYears} of ${s.yearsOn}`);
    // the same numbers feed the map metrics
    fireEvent.change(screen.getByRole('combobox', { name: 'Map metric' }), { target: { value: 'premium' } });
    expect(screen.getByTestId('node-value').textContent).toBe(fmtSigned(s.premium));
    expect(screen.queryByTestId('atlas-waiting')).toBeNull();
  });

  it('says what it is waiting for while premium or ranges are not ready', () => {
    view();
    fireEvent.change(screen.getByRole('combobox', { name: 'Map metric' }), { target: { value: 'p50' } });
    expect(screen.getByTestId('atlas-waiting').textContent).toMatch(/Working out the range/);
    fireEvent.change(screen.getByRole('combobox', { name: 'Map metric' }), { target: { value: 'premium' } });
    expect(screen.getByTestId('atlas-waiting').textContent).toMatch(/Reading every year/);
  });

  it('opens on the node an old #/map?loc= link named', () => {
    const n = NODES.nodes.find((x) => x.code === 'RUSSEKST_RN')!;
    view({ ...SEL, location: n.code });
    expect(within(screen.getByTestId('node-card')).getByRole('heading', { level: 2 }).textContent).toBe(n.code);
  });

  it('the top-12 list is the keyboard path: it follows the metric and zone, and selects a node', () => {
    view();
    const list = () => within(screen.getByTestId('top-list')).getAllByRole('button');
    const byRev = [...NODES.nodes].sort((a, b) => b.rev - a.rev).slice(0, 12);
    expect(list().map((b) => b.textContent)).toEqual(byRev.map((n, i) => expect.stringContaining(`${i + 1}${n.code}`)));
    expect(list()[0].textContent).toContain(usd(byRev[0].rev, 1));

    fireEvent.change(screen.getByRole('combobox', { name: 'Map metric' }), { target: { value: 'capture' } });
    const byCap = [...NODES.nodes].sort((a, b) => b.capture! - a.capture! || a.rank - b.rank).slice(0, 12);
    expect(list()[0].textContent).toContain(byCap[0].code);
    expect(list()[0].textContent).toContain(pct(byCap[0].capture));
    expect(screen.getByTestId('node-value').textContent).toBe(pct(rank1.capture));

    fireEvent.click(within(screen.getByRole('group', { name: 'Load zone' })).getByRole('button', { name: 'West' }));
    const west = NODES.nodes.filter((n) => n.lz === 'LZ_WEST').sort((a, b) => b.capture! - a.capture! || a.rank - b.rank)[0];
    expect(list()[0].textContent).toContain(west.code);

    fireEvent.click(list()[0]);
    expect(within(screen.getByTestId('node-card')).getByRole('heading', { level: 2 }).textContent).toBe(west.code);
    expect(list()[0].getAttribute('aria-pressed')).toBe('true');
  });

  it('counts the nodes waiting for a location, and lists them in the table', () => {
    view();
    const unplaced = NODES.nodes.filter((n) => !isPlaced(n));
    expect(screen.getByTestId('unplaced-title').textContent).toBe(`${num(unplaced.length)} nodes are waiting for a location`);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only nodes not on the map' }));
    const body = within(screen.getByTestId('node-table')).getAllByRole('rowgroup')[1];
    const rows = within(body).getAllByRole('row');
    expect(rows.length).toBe(Math.min(25, unplaced.length));
    for (const row of rows) expect(row.textContent).toContain('not on map');
    expect(screen.getByText(new RegExp(`Showing ${Math.min(25, unplaced.length)} of ${unplaced.length}\\.`))).toBeTruthy();
  });

  it('the table rows open the report, and sort by the new columns', () => {
    view(SEL, COMPUTED);
    const table = within(screen.getByTestId('node-table'));
    fireEvent.click(table.getByRole('button', { name: /^Premium, 12 mo/ }));
    const body = within(screen.getByTestId('node-table')).getAllByRole('rowgroup')[1];
    const first = within(body).getAllByRole('row')[0];
    const best = [...NODES.nodes].sort((a, b) => SUMMARY.get(b.code)!.premium! - SUMMARY.get(a.code)!.premium!)[0];
    expect(first.textContent).toContain(best.code);
    expect(first.textContent).toContain(fmtSigned(SUMMARY.get(best.code)!.premium));
    expect(within(first).getByTestId('row-report').getAttribute('href')).toBe(`#/nodes/report?loc=${best.code}&rd=2`);
    // columns the plan asks for
    for (const name of [/^Premium, 12 mo/, /^P50/, /^P90/, /^Rank/, /^Years in top 25%/, /operating/, /planned and queued/]) expect(table.getByRole('button', { name })).toBeTruthy();
    // P50 sorts by the range
    fireEvent.click(table.getByRole('button', { name: /^P50/ }));
    const topP50 = [...NODES.nodes].sort((a, b) => RANGES.get(b.code)!.p50 - RANGES.get(a.code)!.p50)[0];
    expect(within(within(screen.getByTestId('node-table')).getAllByRole('rowgroup')[1]).getAllByRole('row')[0].textContent).toContain(topP50.code);
  });

  it('a click on a row (not on a link) opens its report', () => {
    window.location.hash = '#/nodes';
    view(SEL, COMPUTED);
    const body = within(screen.getByTestId('node-table')).getAllByRole('rowgroup')[1];
    const row = within(body).getAllByRole('row')[0];
    fireEvent.click(within(row).getAllByRole('cell')[3]);
    expect(window.location.hash).toMatch(/^#\/nodes\/report\?loc=.+&rd=2$/);
  });

  it('labels the map with the placed and total counts', () => {
    view();
    const placed = NODES.nodes.filter(isPlaced).length;
    expect(screen.getByRole('img', { name: new RegExp(`${placed} of ${NODES.nodes.length} resource nodes placed`) })).toBeTruthy();
  });
});

describe('Atlas uses the shared vocabulary', () => {
  it('shows none of the retired labels', async () => {
    view();
    await new Promise((r) => setTimeout(r, 50));
    expect(retiredIn(document.body.textContent ?? '')).toEqual([]);
  });
});
