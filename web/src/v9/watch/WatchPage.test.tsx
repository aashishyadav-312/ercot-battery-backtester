// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { resetLiveForTests } from '../../v7/data/live';
import { INDEX, makeAsset } from '../../v8/fleet/assetFixture';
import { SAVED_KEY } from '../../v6/whatif/saved';
import WatchPage from './WatchPage';
import { WatchButton } from './WatchButton';
import { WatchStar } from './WatchStar';
import { DIGEST } from './fixture';
import { WATCH_KEY, resetWatchForTests } from './store';

window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;

const FILES: Record<string, unknown> = {};
const json = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
const stored = () => JSON.parse(window.localStorage.getItem(WATCH_KEY) ?? 'null');

beforeEach(() => {
  resetLiveForTests();
  window.localStorage.clear();
  resetWatchForTests();
  for (const k of Object.keys(FILES)) delete FILES[k];
  FILES['meta.json'] = { generated: '2026-12-14', through: { prices: '2026-12-10' } };
  FILES['digest/latest.json'] = DIGEST;
  FILES["digest/index.json"] = { weeks: [{ date: "2026-12-14" }] };
  FILES['fleet/index.json'] = INDEX;
  FILES['fleet/assets/COY_ESR1.json'] = makeAsset();
  FILES['reports/top.json'] = [
    { code: 'TOP1_RN', hub: 'HB_WEST', county: 'Pecos', p50: 80, pct: 99 }, { code: 'TOP2_RN', hub: 'HB_SOUTH', county: 'Maverick', p50: 70, pct: 95 },
    { code: 'TOP3_RN', hub: 'HB_NORTH', county: null, p50: 60, pct: 90 }, { code: 'TOP4_RN', hub: 'HB_NORTH', county: null, p50: 50, pct: 80 },
  ];
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    const path = String(url).split('/data/live/')[1]?.split('?')[0];
    return path && path in FILES ? json(FILES[path]) : json({}, 404);
  }));
  window.history.replaceState(null, '', '#/watch');
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '#'); });

const open = (hash = '#/watch') => { window.history.replaceState(null, '', hash); return render(<MantineProvider env="test"><WatchPage /></MantineProvider>); };
const seed = (state: object) => { window.localStorage.setItem(WATCH_KEY, JSON.stringify(state)); resetWatchForTests(); };

describe('empty watchlist', () => {
  it('offers three example nodes from the top list, each with a Watch button that adds it', async () => {
    open();
    const ex = await screen.findAllByTestId('watch-example');
    expect(ex).toHaveLength(3);
    expect(ex[0].textContent).toContain('TOP1_RN');
    fireEvent.click(within(ex[0]).getByTestId('watch-button'));
    await waitFor(() => expect(stored().nodes).toEqual(['TOP1_RN']));
    expect(await screen.findByTestId('watch-nodes')).toBeTruthy();
  });
});

describe('nodes', () => {
  it('shows spread, month to date, rank and nearby batteries from the digest', async () => {
    seed({ nodes: ['AAA_RN', 'BBB_RN', 'CCC_RN'], assets: [], runs: [] });
    open();
    const rows = await screen.findAllByTestId('watch-node-row');
    expect(rows).toHaveLength(3);
    await waitFor(() => expect(within(rows[0]).getByTestId('watch-spread').textContent).toContain('$66.0'));
    expect(within(rows[0]).getByTestId('watch-spread').textContent).toContain('+10% vs 4 weeks');
    expect(within(rows[0]).getByTestId('watch-mtd').textContent).toContain('$8.80');
    expect(within(rows[0]).getByTestId('watch-mtd').textContent).toContain('vs $8.00 a year ago');
    expect(within(rows[0]).getByTestId('watch-rank').textContent).toContain('Top 8%');
    expect(within(rows[0]).getByTestId('watch-rank').textContent).toContain('Up 4 points');
    expect(within(rows[0]).getByTestId('watch-added').textContent).toContain('1');
    expect(within(rows[1]).getByTestId('watch-spread').textContent).toContain('−25% vs 4 weeks');
    expect(within(rows[1]).getByTestId('watch-rank').textContent).toContain('Down 14.6 points');
    expect(within(rows[1]).getByTestId('watch-added').textContent).toContain('2');
    // A node with no numbers shows dashes, not zeros.
    expect(within(rows[2]).getByTestId('watch-spread').textContent).toBe('–');
    expect(within(rows[0]).getByRole('link', { name: 'AAA_RN' }).getAttribute('href')).toBe('#/nodes/report?loc=AAA_RN&rd=2');
  });

  it('says so when the site has no digest yet, and still lists the nodes', async () => {
    delete FILES['digest/latest.json'];
    seed({ nodes: ['AAA_RN'], assets: [], runs: [] });
    open();
    expect(await screen.findByTestId('watch-no-digest')).toBeTruthy();
    expect(screen.getAllByTestId('watch-node-row')).toHaveLength(1);
  });

  it('compares two ticked nodes in Battery and stops at three', async () => {
    seed({ nodes: ['AAA_RN', 'BBB_RN', 'CCC_RN', 'DDD_RN'], assets: [], runs: [] });
    open();
    await screen.findAllByTestId('watch-node-row');
    expect(screen.queryByTestId('watch-compare')).toBeNull();
    for (const c of ['AAA_RN', 'BBB_RN']) fireEvent.click(screen.getByLabelText(`Compare ${c}`));
    const link = await screen.findByTestId('watch-compare');
    const q = new URLSearchParams(link.getAttribute('href')!.split('?')[1]);
    expect(q.get('loc')).toBe('AAA_RN');
    expect(q.get('cmp')).toMatch(/^BBB_RN:\d{4}:2$/);
    fireEvent.click(screen.getByLabelText('Compare CCC_RN'));
    expect((screen.getByLabelText('Compare DDD_RN') as HTMLInputElement).disabled).toBe(true);
  });

  it('removes a node from the list', async () => {
    seed({ nodes: ['AAA_RN'], assets: [], runs: [] });
    open();
    fireEvent.click(await screen.findByLabelText('Stop watching AAA_RN'));
    await waitFor(() => expect(stored().nodes).toEqual([]));
  });
});

describe('batteries', () => {
  it('shows the latest month and rank change', async () => {
    seed({ nodes: [], assets: ['COY_ESR1'], runs: [] });
    open();
    const row = await screen.findByTestId('watch-asset-row');
    await waitFor(() => expect(row.textContent).toContain('Coyote Flats BESS'));
    expect(row.textContent).toContain('Sep 2026');
    expect(row.textContent).toContain('$36.00');
    expect(row.textContent).toContain('#12');
    expect(row.textContent).toContain('Up 2 places');
    expect(within(row).getByRole('link').getAttribute('href')).toBe('#/fleet/asset?id=COY_ESR1');
  });
});

describe('saved runs', () => {
  it('brings over the old saved scenarios once, clears the old key, and lets a run be reopened, renamed and deleted', async () => {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify([{ id: '1', name: 'HB_WEST · 2025 · 2 h', query: 'loc=HB_WEST&dur=2&year=2025', savedAt: '2026-11-01T00:00:00.000Z' }]));
    seed({ nodes: ['AAA_RN'], assets: [], runs: [] });
    window.localStorage.setItem(SAVED_KEY, JSON.stringify([{ id: '1', name: 'HB_WEST · 2025 · 2 h', query: 'loc=HB_WEST&dur=2&year=2025', savedAt: '2026-11-01T00:00:00.000Z' }]));
    open();
    const run = await screen.findByTestId('watch-run');
    expect(within(run).getByTestId('watch-run-open').getAttribute('href')).toBe('#/battery?loc=HB_WEST&dur=2&year=2025');
    expect(window.localStorage.getItem(SAVED_KEY)).toBeNull();
    expect(stored().runs).toHaveLength(1);
    fireEvent.click(within(run).getByText('Rename'));
    const input = screen.getByLabelText('Run name');
    fireEvent.change(input, { target: { value: 'West, 2 h' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(stored().runs[0].name).toBe('West, 2 h'));
    fireEvent.click(await screen.findByTestId('watch-run-delete'));
    await waitFor(() => expect(stored().runs).toEqual([]));
  });
});

describe('this week', () => {
  it('lists the three brief lists from the digest', async () => {
    seed({ nodes: ['AAA_RN'], assets: [], runs: [] });
    open();
    const week = await screen.findByTestId('watch-week');
    await waitFor(() => expect(week.textContent).toContain('Biggest movers'));
    expect(week.textContent).toContain('Week of Dec 7 to Dec 13');
    expect(week.textContent).toContain('BBB_RN fell 14.6 points');
    expect(week.textContent).toContain('Sun Storage: 200 MW, Pecos County, Planned');
    expect(week.textContent).toContain('COY_ESR1 led September at $36.00 per kW');
  });
});

describe('a shared address', () => {
  it('merges straight into an empty list and tidies the address', async () => {
    open('#/watch?n=AAA_RN,BBB_RN&a=COY_ESR1');
    await waitFor(() => expect(stored()).toMatchObject({ nodes: ['AAA_RN', 'BBB_RN'], assets: ['COY_ESR1'] }));
    expect(window.location.hash).toBe('#/watch');
  });

  it('asks first when the list is not empty, then adds on yes', async () => {
    seed({ nodes: ['CCC_RN'], assets: [], runs: [] });
    open('#/watch?n=AAA_RN,CCC_RN');
    const banner = await screen.findByTestId('watch-incoming');
    expect(banner.textContent).toContain('1 node');
    expect(stored().nodes).toEqual(['CCC_RN']);
    fireEvent.click(screen.getByTestId('watch-incoming-add'));
    await waitFor(() => expect(stored().nodes).toEqual(['CCC_RN', 'AAA_RN']));
    await waitFor(() => expect(screen.queryByTestId('watch-incoming')).toBeNull());
  });

  it('puts the list in the link it copies', async () => {
    seed({ nodes: ['AAA_RN'], assets: ['COY_ESR1'], runs: [] });
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    open();
    fireEvent.click(await screen.findByTestId('watch-copy'));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect((writeText.mock.calls[0] as unknown as [string])[0]).toContain('#/watch?n=AAA_RN&a=COY_ESR1');
  });
});

describe('WatchButton and WatchStar', () => {
  it('toggle together, and the star counts', () => {
    render(<MantineProvider env="test"><WatchStar /><WatchButton kind="node" id="AAA_RN" /><WatchButton kind="asset" id="COY_ESR1" /></MantineProvider>);
    const [nodeBtn, assetBtn] = screen.getAllByTestId('watch-button');
    expect(screen.getByTestId('watch-star').getAttribute('aria-label')).toBe('Watchlist, nothing watched yet');
    fireEvent.click(nodeBtn);
    expect(nodeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('watch-count').textContent).toBe('1');
    fireEvent.click(assetBtn);
    expect(screen.getByTestId('watch-count').textContent).toBe('2');
    expect(screen.getByTestId('watch-star').getAttribute('aria-label')).toBe('Watchlist, 2 watched');
    fireEvent.click(nodeBtn);
    expect(nodeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(stored()).toMatchObject({ nodes: [], assets: ['COY_ESR1'] });
  });

  it('keeps working for the visit when storage refuses, and says so', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    render(<MantineProvider env="test"><WatchStar /><WatchButton kind="node" id="AAA_RN" /></MantineProvider>);
    act(() => { fireEvent.click(screen.getByTestId('watch-button')); });
    expect(screen.getByTestId('watch-count').textContent).toBe('1');
    expect(document.body.textContent).toContain('lasts for this visit only');
    set.mockRestore();
  });
});
