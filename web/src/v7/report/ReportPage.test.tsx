// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resetLiveForTests } from '../data/live';
import { UNITS, makeReport } from './fixture';
import { PRINT_ROWS } from './config';

vi.mock('../../components/Chart', () => ({ Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} />, axisBase: () => ({ axisLabel: {} }), tooltipBase: () => ({}), legendBase: () => ({}) }));
vi.mock('../range/RangeCard', () => ({ RangeCard: ({ code, dur }: { code: string; dur: number }) => <div data-testid="range-card" data-code={code} data-dur={dur} /> }));
import ReportPage from './ReportPage';

window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const FILES: Record<string, unknown> = {};
const json = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

beforeEach(() => {
  resetLiveForTests();
  for (const k of Object.keys(FILES)) delete FILES[k];
  FILES['meta.json'] = { generated: '2026-12-12', through: { prices: '2026-12-10' } };
  FILES['assets/batteries.json'] = { generated: '2026-11-30', source: 's', asOf: '2026-11-30', sources: [{ id: 'eia860m', name: 'EIA-860M monthly inventory', url: 'https://eia.example', asOf: '2026-10-31' }, { id: 'ercot-gis', name: 'ERCOT GIS report', url: 'https://ercot.example', asOf: '2026-11-30' }], units: UNITS };
  FILES['reports/nodes/COYOTE_ESS1.json'] = makeReport();
  FILES['reports/nodes/HB_WEST.json'] = makeReport({ code: 'HB_WEST', kind: 'hub', hub: null, lz: null, county: null, pct: {}, premium: {} });
  FILES['reports/index.json'] = { codes: ['COYOTE_ESS1', 'HB_WEST'], durations: [1, 2, 4] };
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    const path = String(url).split('/data/live/')[1]?.split('?')[0];
    return path && path in FILES ? json(FILES[path]) : json({}, 404);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.location.hash = ''; delete (window as unknown as { goatcounter?: unknown }).goatcounter; });

const open = (hash: string) => { window.location.hash = hash; return render(<MantineProvider env="test"><ReportPage /></MantineProvider>); };

describe('ReportPage', () => {
  it('renders the head, verdict, four tiles and the range card from a report', async () => {
    open('#/nodes/report?loc=COYOTE_ESS1&rd=2');
    expect((await screen.findByTestId('report-title')).textContent).toBe('COYOTE_ESS1');
    expect(screen.getByTestId('report-meta').textContent).toContain('Hub HB_WEST');
    expect(screen.getByTestId('report-meta').textContent).toContain('Ector County');
    expect(screen.getByTestId('verdict-headline').textContent).toBe('Top 10% of ERCOT nodes for 2-hour batteries in each of 2024, 2025 and 2026 YTD.');
    await waitFor(() => expect(screen.getByTestId('verdict-nearby').textContent).toContain('250 MW operating'));
    const tiles = screen.getAllByTestId('report-tile').map((t) => t.textContent);
    expect(tiles).toHaveLength(4);
    expect(tiles[0]).toContain('$52.3');
    expect(tiles[1]).toContain('$44.2');
    expect(tiles[2]).toContain('+$');
    expect(tiles[3]).toContain('Top 7%');
    expect(screen.getByTestId('range-card').getAttribute('data-code')).toBe('COYOTE_ESS1');
    expect(screen.getByTestId('range-card').getAttribute('data-dur')).toBe('2');
  });

  it('ends with the Monday email sign-up', async () => {
    open('#/nodes/report?loc=COYOTE_ESS1&rd=2');
    await screen.findByTestId('report-title');
    expect(screen.getByTestId('subscribe-box').getAttribute('data-where')).toBe('report');
    expect(screen.getByTestId('subscribe-form').getAttribute('action')).toContain('embed-subscribe');
  });

  it('names the place a search came from, and keeps it when the length changes', async () => {
    open('#/nodes/report?loc=COYOTE_ESS1&rd=2&np=Odessa&nd=6.2');
    expect((await screen.findByTestId('report-near')).textContent).toBe('Nearest node to Odessa, 6.2 miles away.');
    fireEvent.click(screen.getByRole('button', { name: '1 h' }));
    expect(window.location.hash).toBe('#/nodes/report?loc=COYOTE_ESS1&rd=1&np=Odessa&nd=6.2');
  });

  it('puts the chosen length in the address and gives the range card the same length', async () => {
    open('#/nodes/report?loc=COYOTE_ESS1&rd=2');
    await screen.findByTestId('report-title');
    fireEvent.click(screen.getByRole('button', { name: '4 h' }));
    expect(window.location.hash).toBe('#/nodes/report?loc=COYOTE_ESS1&rd=4');
  });

  it('links Run in Battery and the best day with the node and length', async () => {
    open('#/nodes/report?loc=COYOTE_ESS1&rd=4');
    await screen.findByTestId('report-title');
    expect(screen.getByTestId('report-run').getAttribute('href')).toBe('#/battery?loc=COYOTE_ESS1&dur=4&year=2026&deg=10');
    expect(screen.getByTestId('report-day').getAttribute('href')).toBe('#/battery/day?loc=COYOTE_ESS1&dur=4&year=2026&deg=10');
    expect(screen.getByTestId('report-call').getAttribute('href')).toContain('calendar');
  });

  it('V11: "Check a deal" opens the Deal page with the node and the length', async () => {
    open('#/nodes/report?loc=COYOTE_ESS1&rd=4');
    await screen.findByTestId('report-title');
    expect(screen.getByTestId('report-deal').getAttribute('href')).toBe('#/battery/deal?loc=COYOTE_ESS1&rd=4');
  });

  it('shows the premium count, the batteries table and the sources', async () => {
    open('#/nodes/report?loc=COYOTE_ESS1');
    expect((await screen.findByTestId('premium-count')).textContent).toMatch(/Above the hub in \d+ of 35 months/);
    const table = await screen.findByTestId('battery-table');
    expect(table.textContent).toContain('Coyote Flats BESS');
    expect(table.textContent).toContain('Queue, IA signed');
    expect(table.textContent).not.toContain('Far away');
    expect(screen.getByTestId('nearby-map').getAttribute('aria-label')).toContain('2 operating, 1 planned, 2 in the queue');
    expect(screen.getByTestId('report-sources').textContent).toContain('as of Oct 31, 2026');
  });

  it('says why a hub has no premium and no rank, and shows no batteries', async () => {
    open('#/nodes/report?loc=HB_WEST&rd=2');
    expect((await screen.findByTestId('verdict-headline')).textContent).toContain('not ranked');
    expect(screen.getByTestId('premium-none').textContent).toContain('no premium of its own');
    expect(screen.getByTestId('batteries-hub')).toBeTruthy();
    expect(screen.queryByTestId('battery-table')).toBeNull();
  });

  it('offers the nearest node with a report when there is none', async () => {
    open('#/nodes/report?loc=NO_SUCH_NODE');
    const box = await screen.findByTestId('report-missing');
    expect(box.textContent).toContain('No report for NO_SUCH_NODE yet');
    expect(box.querySelector('a[href^="#/battery"]')).toBeTruthy();
  });

  it('asks for a node when the address names none', async () => {
    open('#/nodes/report');
    expect(await screen.findByTestId('report-choose')).toBeTruthy();
  });

  it('says so when the batteries file is missing, and keeps the rest of the report', async () => {
    delete FILES['assets/batteries.json'];
    open('#/nodes/report?loc=COYOTE_ESS1');
    expect(await screen.findByTestId('batteries-none')).toBeTruthy();
    expect(screen.getByTestId('verdict-headline')).toBeTruthy();
    expect(screen.queryByTestId('verdict-nearby')).toBeNull();
  });

  it('counts the view, the CSV and the print in GoatCounter', async () => {
    const count = vi.fn();
    (window as unknown as { goatcounter: unknown }).goatcounter = { count };
    window.print = vi.fn();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    open('#/nodes/report?loc=COYOTE_ESS1');
    await screen.findByTestId('report-title');
    fireEvent.click(screen.getByTestId('report-csv'));
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    fireEvent.click(screen.getByTestId('report-print'));
    expect(document.documentElement.hasAttribute('data-report-printing')).toBe(true);
    vi.advanceTimersByTime(400);
    vi.useRealTimers();
    window.dispatchEvent(new Event('afterprint'));
    expect(document.documentElement.hasAttribute('data-report-printing')).toBe(false);
    const paths = count.mock.calls.map((c) => (c[0] as { path: string }).path);
    expect(paths).toEqual(expect.arrayContaining(['report-view', 'report-csv', 'report-print']));
    expect(window.print).toHaveBeenCalled();
  });
});

describe('print stylesheet', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/v7/report/Report.module.css'), 'utf8');
  const print = css.slice(css.indexOf('@media print'));
  it('hides the ticker, header, tabs and footer while the report is open, and the buttons', () => {
    expect(print).toMatch(/section\[aria-label='Live hub prices'\]/);
    for (const el of ['header', 'footer', 'nav']) expect(print).toContain(`html[data-report-print]) ${el}`);
    expect(print).toMatch(/\.noPrint \{ display: none/);
    expect(print).toContain('@page');
  });
  it('has one print layout, written twice: for the sheet and for the screen while the Print button waits', () => {
    const between = (a: string, b: string) => css.slice(css.indexOf(a) + a.length, css.indexOf(b));
    const screen = between('/* print layout: screen copy begin */', '/* print layout: screen copy end */').replaceAll(':global(html[data-report-printing]) ', '');
    const sheet = between('/* print layout: print copy begin */', '/* print layout: print copy end */');
    const norm = (x: string) => x.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
    expect(norm(screen).length).toBeGreaterThan(300);
    expect(norm(screen)).toBe(norm(sheet));
  });
  it('prints as many table rows as PRINT_ROWS says', () => {
    expect(css).toContain(`tr:nth-child(n+${PRINT_ROWS + 1})`);
  });
  it('marks the page while it is open', async () => {
    const view = open('#/nodes/report?loc=COYOTE_ESS1');
    expect(document.documentElement.hasAttribute('data-report-print')).toBe(true);
    view.unmount();
    expect(document.documentElement.hasAttribute('data-report-print')).toBe(false);
  });
  it('V8: links the operating batteries nearby to their Fleet page and shows the latest estimate; no scorecard, no column', async () => {
    open('#/nodes/report?loc=COYOTE_ESS1&rd=2');
    await screen.findByTestId('battery-table');
    expect(screen.queryAllByTestId('fleet-cell')).toHaveLength(0);
    cleanup();
    FILES['fleet/index.json'] = { months: ['2026-08', '2026-09'], latest: '2026-09' };
    FILES['fleet/2026-09.json'] = { month: '2026-09', assets: [{ id: 'COYOTE_ESR1', name: 'Coyote Flats BESS', lat: UNITS[0]!.lat, lon: UNITS[0]!.lon, perKw: 3.456, capture: 0.624 }] };
    open('#/nodes/report?loc=COYOTE_ESS1&rd=2');
    const link = await screen.findByRole('link', { name: '$3.46/kW-month, 62% capture' });
    expect(link.getAttribute('href')).toBe('#/fleet/asset?id=COYOTE_ESR1');
    expect(screen.getByRole('columnheader', { name: 'Latest month (Sep 2026)' })).toBeTruthy();
  });
});
