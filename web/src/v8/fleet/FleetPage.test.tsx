// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { resetLiveForTests } from '../../v7/data/live';
import { INDEX_FILE, MONTHS_ON_FILE, makeMonth, wire } from './fixture';
import { CSV_HEADERS } from './model';

vi.mock('../../components/Chart', () => ({
  Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} />,
  axisBase: () => ({ axisLabel: {} }), tooltipBase: () => ({}), legendBase: () => ({}),
}));
import FleetPage from './FleetPage';
import { FleetThrough } from './FleetThrough';

let reduced = false;
window.matchMedia = ((q: string) => ({ matches: reduced && q.includes('prefers-reduced-motion'), media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const FILES: Record<string, unknown> = {};
const json = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

beforeEach(() => {
  resetLiveForTests();
  reduced = false;
  for (const k of Object.keys(FILES)) delete FILES[k];
  FILES['meta.json'] = { generated: '2026-12-12', through: { prices: '2026-12-10' } };
  FILES['fleet/index.json'] = INDEX_FILE;
  MONTHS_ON_FILE.forEach((m, i) => { FILES[`fleet/${m}.json`] = wire(makeMonth(m, i)); });
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    const path = String(url).split('/data/live/')[1]?.split('?')[0];
    return path && path in FILES ? json(FILES[path]) : json({}, 404);
  }));
  window.location.hash = '#/fleet';
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); window.location.hash = ''; });

const open = () => render(<MantineProvider env="test"><FleetPage /></MantineProvider>);
const rowNames = () => screen.getAllByTestId('fleet-row').map((r) => within(r).getAllByRole('link')[0].textContent!.split(/_RN|BESS/)[0]).map((t) => t.slice(0, 5));

describe('FleetPage', () => {
  it('shows the latest month: four tiles, the ranked table and the caveat box', async () => {
    open();
    await screen.findByTestId('fleet-table');
    const tiles = screen.getByTestId('fleet-tiles').textContent!;
    expect(tiles).toContain('$9.00'); // median of 4, 6, 8, 10, 12, 14
    expect(tiles).toContain('65%'); // median capture
    expect(tiles).toContain('530'); // MW reporting
    expect(tiles).toContain('$11.50'); // where the top quarter starts
    expect(tiles).toContain('Up $1.00 from Aug 2026'); // every battery gained a dollar
    expect(screen.getByTestId('fleet-month').getAttribute('value') ?? (screen.getByTestId('fleet-month') as HTMLSelectElement).value).toBe('2026-09');
    expect(screen.getAllByTestId('fleet-row')).toHaveLength(6);
    expect(screen.getByRole('heading', { name: 'Every battery, Sep 2026' })).toBeTruthy();
    expect(screen.getByTestId('fleet-caveats').textContent).toContain('Tolls, hedges');
    expect(screen.getByRole('link', { name: 'Report a wrong match' }).getAttribute('href')).toMatch(/^mailto:/);
    expect(screen.getByTestId('fleet-through').textContent).toContain('Data through Sep 30, 2026');
  });

  it('ranks by estimated total and links each battery to its page', async () => {
    open();
    await screen.findByTestId('fleet-table');
    const first = screen.getAllByTestId('fleet-row')[0];
    expect(first.textContent).toContain('Alpha Storage');
    expect(first.textContent).toContain('$14.00');
    expect(first.textContent).toContain('80%');
    expect(within(first).getByRole('link').getAttribute('href')).toBe('#/fleet/asset?id=ALPHA_BESS1');
    fireEvent.click(first);
    expect(window.location.hash).toBe('#/fleet/asset?id=ALPHA_BESS1');
  });

  it('marks a capture above 110% and a battery with no owner', async () => {
    open();
    await screen.findByTestId('fleet-table');
    const delta = screen.getAllByTestId('fleet-row').find((r) => r.textContent!.includes('Delta Storage'))!;
    expect(delta.textContent).toContain('120%');
    expect(delta.textContent).toContain('check');
    expect(delta.textContent).toContain('Not matched');
  });

  it('filters by zone, length, owner and search, and clears them', async () => {
    open();
    await screen.findByTestId('fleet-table');
    const sel = (name: string) => screen.getByRole('combobox', { name }) as HTMLSelectElement;
    fireEvent.change(sel('Zone'), { target: { value: 'LZ_SOUTH' } });
    expect(screen.getAllByTestId('fleet-row')).toHaveLength(2);
    expect(screen.getByTestId('fleet-table-count').textContent).toContain('Showing 2 of 2 (6 in the fleet)');
    fireEvent.change(sel('Zone'), { target: { value: '' } });
    fireEvent.change(sel('Length'), { target: { value: 'long' } });
    expect(screen.getAllByTestId('fleet-row')).toHaveLength(1);
    fireEvent.change(sel('Length'), { target: { value: '' } });
    fireEvent.change(sel('Owner'), { target: { value: 'Alpha Energy' } });
    expect(screen.getAllByTestId('fleet-row')).toHaveLength(2);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'charlie' } });
    expect(screen.getAllByTestId('fleet-row')).toHaveLength(1);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nobody' } });
    expect(screen.queryAllByTestId('fleet-row')).toHaveLength(0);
    expect(screen.getByText('No battery matches these filters.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getAllByTestId('fleet-row')).toHaveLength(6);
  });

  it('sorts when a heading is clicked and says which way', async () => {
    open();
    await screen.findByTestId('fleet-table');
    fireEvent.click(screen.getByRole('button', { name: 'MW / MWh' }));
    expect(screen.getAllByTestId('fleet-row')[0].textContent).toContain('Charlie Storage'); // 200 MW, largest first
    expect(screen.getByRole('columnheader', { name: /MW \/ MWh/ }).getAttribute('aria-sort')).toBe('descending');
    fireEvent.click(screen.getByRole('button', { name: /MW \/ MWh/ }));
    expect(screen.getAllByTestId('fleet-row')[0].textContent).toContain('Fox Storage');
    expect(rowNames()).toHaveLength(6);
  });

  it('downloads the rows on screen as CSV with the documented columns', async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x'; });
    URL.revokeObjectURL = vi.fn();
    open();
    await screen.findByTestId('fleet-table');
    fireEvent.change(screen.getByRole('combobox', { name: 'Zone' }), { target: { value: 'LZ_SOUTH' } });
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    const text = await blobs[0].text();
    const lines = text.trim().split('\n');
    expect(lines[0]).toBe(CSV_HEADERS.join(','));
    expect(lines).toHaveLength(3); // header plus the two southern batteries
  });

  it('opens another month from the picker, and keeps it in the address', async () => {
    open();
    await screen.findByTestId('fleet-table');
    fireEvent.change(screen.getByTestId('fleet-month'), { target: { value: '2026-07' } });
    expect(screen.getByRole('heading', { name: 'Every battery, Jul 2026' })).toBeTruthy();
    expect(screen.getAllByTestId('fleet-row')).toHaveLength(5); // Fox is not online yet
    expect(window.location.hash).toBe('#/fleet?m=2026-07');
    expect(screen.getAllByTestId('fleet-row')[0].textContent).toContain('new'); // no rank last month
    fireEvent.change(screen.getByTestId('fleet-month'), { target: { value: '2026-09' } });
    expect(window.location.hash).toBe('#/fleet');
  });

  it('opens on the month named in the address', async () => {
    window.location.hash = '#/fleet?m=2026-08';
    open();
    expect(await screen.findByRole('heading', { name: 'Every battery, Aug 2026' })).toBeTruthy();
  });

  it('plays month by month and stops on the last one', async () => {
    window.location.hash = '#/fleet?m=2026-07';
    open();
    await screen.findByTestId('fleet-table');
    vi.useFakeTimers();
    fireEvent.click(screen.getByTestId('fleet-play'));
    expect(screen.getByTestId('fleet-play').textContent).toBe('Pause');
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByTestId('fleet-month-label').textContent).toBe('Aug 2026');
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByTestId('fleet-month-label').textContent).toBe('Sep 2026');
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByTestId('fleet-play').textContent).toBe('Play'); // stopped at the end
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByTestId('fleet-month-label').textContent).toBe('Sep 2026');
    // Play from the end starts again at the first month.
    fireEvent.click(screen.getByTestId('fleet-play'));
    expect(screen.getByTestId('fleet-month-label').textContent).toBe('Jul 2026');
    // Pause holds the month.
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    fireEvent.click(screen.getByTestId('fleet-play'));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(screen.getByTestId('fleet-month-label').textContent).toBe('Aug 2026');
  });

  it('has no play button under reduced motion, only the month slider', async () => {
    reduced = true;
    open();
    await screen.findByTestId('fleet-table');
    expect(screen.queryByTestId('fleet-play')).toBeNull();
    expect(screen.getAllByRole('slider', { name: 'Month' }).length).toBeGreaterThan(0);
  });

  it('flags a month with missing disclosure days', async () => {
    FILES['fleet/2026-09.json'] = wire(makeMonth('2026-09', 2, { fleetDays: 24, daysInMonth: 30 }));
    open();
    expect((await screen.findByTestId('fleet-coverage')).textContent).toContain('24 of its 30 days');
    expect(screen.queryAllByTestId('fleet-days')).toHaveLength(0); // every battery has the fleet's 24 days
  });

  it('shows an unranked battery with a dash, tags its days and keeps it out of the medians', async () => {
    const m = makeMonth('2026-09', 2, { fleetDays: 30, daysInMonth: 30, unranked: ['DELTA_BESS1'] });
    m.assets.find((a) => a.id === 'DELTA_BESS1')!.days = 12;
    FILES['fleet/2026-09.json'] = wire(m);
    open();
    await screen.findByTestId('fleet-table');
    const delta = screen.getAllByTestId('fleet-row').find((r) => r.textContent!.includes('Delta Storage'))!;
    expect(delta.textContent).toContain('unranked');
    expect(delta.textContent).toContain('12 of 30 days');
    expect(screen.getByTestId('fleet-tiles').textContent).toContain('$10.00'); // median of the five ranked batteries
    expect(screen.getByTestId('fleet-tiles').textContent).toContain('6 batteries with data this month, 5 ranked');
    expect(screen.getAllByTestId('fleet-row').at(-1)).toBe(delta); // unranked batteries sort last by rank
  });

  it('puts the index assumptions in the caveat box', async () => {
    open();
    await screen.findByTestId('fleet-table');
    expect(screen.getByTestId('fleet-assumptions').textContent).toContain('metered output at the node price');
  });

  it('says the scorecard is not published when the index is missing, and still shows the caveats', async () => {
    delete FILES['fleet/index.json'];
    open();
    expect((await screen.findByTestId('fleet-missing')).textContent).toContain('not published yet');
    expect(screen.getByTestId('fleet-caveats')).toBeTruthy();
    expect(screen.queryByTestId('fleet-table')).toBeNull();
  });

  it('copes with a month file that is missing', async () => {
    delete FILES['fleet/2026-08.json'];
    open();
    await screen.findByTestId('fleet-table');
    await waitFor(() => expect(screen.getByText(/2 of 3 months loaded, 1 could not be read/)).toBeTruthy());
    expect(screen.getByTestId('fleet-tiles').textContent).not.toContain('from Aug 2026'); // no month before to compare with
  });
});

describe('FleetThrough', () => {
  it('names the end of the latest month and the 60-day lag', () => {
    render(<FleetThrough latest="2026-09" now={new Date('2026-12-12T00:00:00Z')} />);
    const el = screen.getByTestId('fleet-through');
    expect(el.textContent).toContain('Data through Sep 30, 2026');
    expect(el.textContent).toContain('60 days later');
    expect(el.getAttribute('data-stale')).toBeNull(); // 73 days old is normal for a 60-day lag
  });
  it('flags a month that should have been followed by a newer one', () => {
    render(<FleetThrough latest="2026-09" now={new Date('2027-02-01T00:00:00Z')} />);
    expect(screen.getByTestId('fleet-through').getAttribute('data-stale')).toBe('true');
    expect(screen.getByRole('note').textContent).toContain('refresh is due');
  });
});
