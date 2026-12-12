// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { resetLiveForTests } from '../../v7/data/live';
import { INDEX, makeAsset } from './assetFixture';

vi.mock('../../components/Chart', () => ({ Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} />, axisBase: () => ({ axisLabel: {} }), tooltipBase: () => ({}), legendBase: () => ({}) }));
import AssetPage from './AssetPage';
import { monthlyOption, captureOption, rankOption } from './assetCharts';
import { chartColors } from '../../theme/chartColors';
import { monthRows } from './assetModel';
import { parseAsset } from './assetData';

window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const FILES: Record<string, unknown> = {};
const json = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

beforeEach(() => {
  resetLiveForTests();
  for (const k of Object.keys(FILES)) delete FILES[k];
  FILES['meta.json'] = { generated: '2026-12-12', through: { prices: '2026-12-10' } };
  FILES['fleet/index.json'] = INDEX;
  // The real month file carries `ranked` (rows with a rank); 10 of these 200 rows are unranked, so the tile must say 'of 190'.
  FILES['fleet/2026-09.json'] = { month: '2026-09', ranked: 190, assets: Array.from({ length: 200 }, (_, i) => ({ id: `A${i}`, rank: i < 190 ? i + 1 : null })) };
  FILES['fleet/assets/COY_ESR1.json'] = makeAsset();
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    const path = String(url).split('/data/live/')[1]?.split('?')[0];
    return path && path in FILES ? json(FILES[path]) : json({}, 404);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.location.hash = ''; });

const open = (hash: string) => { window.location.hash = hash; return render(<MantineProvider env="test"><AssetPage /></MantineProvider>); };

describe('AssetPage', () => {
  it('renders the head, the four tiles and the lede from the battery file', async () => {
    open('#/fleet/asset?id=COY_ESR1');
    expect((await screen.findByTestId('asset-title')).textContent).toBe('Coyote Flats BESS');
    const meta = screen.getByTestId('asset-meta').textContent!;
    expect(meta).toContain('Owner LLC');
    expect(meta).toContain('Ector County');
    expect(meta).toContain('100 MW / 200 MWh (2 h)');
    expect(meta).toContain('Online May 2024');
    expect(meta).toContain('Resource COY_ESR1');
    expect(screen.getByTestId('asset-node').getAttribute('href')).toBe('#/nodes/report?loc=COY_RN&rd=2');
    const tiles = screen.getAllByTestId('asset-tile').map((t) => t.textContent);
    expect(tiles).toHaveLength(4);
    expect(tiles[0]).toContain('$36.00');
    expect(tiles[1]).toContain('$50.00');
    expect(tiles[2]).toContain('60%');
    await waitFor(() => expect(screen.getAllByTestId('asset-tile')[3].textContent).toContain('#12 of 190'));
    expect(screen.getAllByTestId('asset-tile')[3].textContent).toContain('Up 2 places since last month');
    expect(screen.getByTestId('asset-lede').textContent).toContain('rank 12');
  });

  it('links replayable days to the Day replay with the asset, and leaves older and unposted days as plain cells', async () => {
    open('#/fleet/asset?id=COY_ESR1');
    await screen.findByTestId('asset-calendar');
    const link = document.querySelector('a[data-date="2026-08-20"]')!;
    const q = new URLSearchParams(link.getAttribute('href')!.split('?')[1]);
    expect(q.get('asset')).toBe('COY_ESR1');
    expect(q.get('loc')).toBe('COY_RN');
    expect(q.get('date')).toBe('2026-08-20');
    expect(q.get('dur')).toBe('2');
    expect(document.querySelector('span[data-date="2026-07-09"]')?.hasAttribute('data-empty')).toBe(true);
    // The June month has no daily file entries and is outside the three-month window: no links at all.
    expect(document.querySelector('a[data-date^="2026-06"]')).toBeNull();
    expect(document.querySelectorAll('[data-testid="asset-calendar"] a')).toHaveLength(31 - 2 + 31 + 30);
    expect(document.querySelector('span[data-date="2026-08-15"]')).toBeNull(); // a loss day is still a replay link
    expect(document.querySelector('a[data-date="2026-08-15"]')?.hasAttribute('data-loss')).toBe(true);
  });

  it('offers the best recent day and says what the estimate leaves out', async () => {
    open('#/fleet/asset?id=COY_ESR1');
    const best = await screen.findByTestId('asset-best-day');
    expect(new URLSearchParams(best.getAttribute('href')!.split('?')[1]).get('date')).toBe('2026-07-31');
    expect(screen.getByTestId('asset-caveat').textContent).toContain('Not included: tolls, hedges');
    expect(screen.getByTestId('asset-caveat').textContent).toContain('estimate');
  });

  it('warns about a month with unposted days', async () => {
    const raw = makeAsset();
    Object.assign((raw.months as Record<string, unknown>[])[3], { daysCovered: 24, daysInMonth: 31 });
    FILES['fleet/assets/COY_ESR1.json'] = raw;
    open('#/fleet/asset?id=COY_ESR1');
    expect((await screen.findByTestId('asset-coverage')).textContent).toContain('Jul 2026 (77%)');
  });

  it('shows a page for a battery without a node and does not link its days', async () => {
    FILES['fleet/assets/COY_ESR1.json'] = makeAsset({ node: null, owner: null, matched: false, mwh: null });
    open('#/fleet/asset?id=COY_ESR1');
    await screen.findByTestId('asset-calendar');
    expect(screen.getByTestId('asset-meta').textContent).toContain('not matched');
    expect(document.querySelectorAll('[data-testid="asset-calendar"] a')).toHaveLength(0);
    expect(screen.queryByTestId('asset-best-day')).toBeNull();
  });

  it('says so when the battery has no file, and when the address has no battery', async () => {
    open('#/fleet/asset?id=NOPE_1');
    expect((await screen.findByTestId('asset-missing')).textContent).toContain('No page for NOPE_1 yet');
    cleanup();
    open('#/fleet/asset');
    expect((await screen.findByTestId('asset-missing')).textContent).toContain('Pick a battery');
    cleanup();
    open('#/fleet/asset?id=../x');
    expect((await screen.findByTestId('asset-missing')).textContent).toContain('Pick a battery');
  });

  it('handles a battery with no published month yet', async () => {
    FILES['fleet/assets/COY_ESR1.json'] = makeAsset({ months: [], daily: {} });
    open('#/fleet/asset?id=COY_ESR1');
    expect((await screen.findByTestId('asset-nomonths')).textContent).toContain('No month');
  });
});

describe('asset charts', () => {
  const rows = monthRows(parseAsset(makeAsset())!);
  const t = chartColors('light');
  it('draws energy and ancillary bars with the node opportunity as a line', () => {
    const o = monthlyOption(rows)(t) as { series: { name: string; type: string; data: unknown[] }[] };
    expect(o.series.map((s) => [s.name, s.type])).toEqual([['Energy (estimated)', 'bar'], ['Ancillary services (estimated)', 'bar'], ['What the node offered (energy)', 'line']]);
    expect(o.series[2].data).toEqual([40, 40, 40, 40, 40, 50]);
    expect((o.series[0].data[5] as { value: number }).value).toBe(30);
  });
  it('puts rank 1 at the top and marks 100% on the capture chart', () => {
    const r = rankOption(rows)(t) as { yAxis: { inverse: boolean; min: number } };
    expect(r.yAxis.inverse).toBe(true);
    expect(r.yAxis.min).toBe(1);
    const c = captureOption(rows)(t) as { series: { markLine: { data: { yAxis: number }[] } }[] };
    expect(c.series[0].markLine.data[0].yAxis).toBe(1);
  });
});
