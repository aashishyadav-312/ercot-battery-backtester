// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { PriceFile } from '../../custom/prices';
import { usd } from '../../data/format';
import { gridOf, kpis, dailySpreads } from './stats';

const HOUR = 3_600_000;
const MIDNIGHT = Date.UTC(2025, 0, 1, 6); // local midnight, January 1 2025 (standard time)
const day1 = Array.from({ length: 24 }, (_, h) => h);
const day2 = Array.from({ length: 24 }, (_, h) => (h === 3 ? -5 : h === 15 ? 105 : 10));
const RT = [...day1, ...day2];

const file = (rt: number[], da: number[]): PriceFile => ({
  header: {} as never,
  rt: { startMs: MIDNIGHT, stepMs: HOUR, price: Float64Array.from(rt) },
  da: { startMs: MIDNIGHT, stepMs: HOUR, price: Float64Array.from(da) },
});
const FILES: Record<string, PriceFile> = {
  HB_WEST: file(RT, new Array(48).fill(10)),
  HB_NORTH: file(RT.map((v) => v + 5), new Array(48).fill(10)),
  ABC_RN: file(RT.map((v) => v * 2), new Array(48).fill(10)),
};

const loadPrices = vi.fn(async (code: string, _year: number) => {
  if (!FILES[code]) throw new Error(`No prices for ${code} in 2025`);
  return FILES[code];
});
vi.mock('../prices', () => ({
  loadPrices: (code: string, year: number) => loadPrices(code, year),
  loadNodesIndex: async () => null,
  listLocations: async () => [
    { code: 'HB_NORTH', kind: 'hub', years: [2025], builtIn: true },
    { code: 'HB_WEST', kind: 'hub', years: [2025], builtIn: true },
    { code: 'ABC_RN', kind: 'node', zone: 'LZ_NORTH', years: [2025], builtIn: false },
  ],
}));
vi.mock('../../v4/geo/load', () => ({
  loadNodeIndex: async () => ({ ABC_RN: { hub: 'HB_NORTH', county: 'Wise' } }),
}));
// The chart is drawn by echarts; here it just exposes the option it was built with.
vi.mock('../../components/Chart', async () => {
  const actual = await vi.importActual<typeof import('../../components/Chart')>('../../components/Chart');
  const theme = {
    mode: 'light', surface: '#fff', text: '#000', muted: '#666', grid: '#eee', axis: '#ccc', tooltipBg: '#fff', tooltipBorder: '#ccc',
    blue: '#00f', green: '#0f0', cyan: '#0ff', violet: '#80f', orange: '#f80', rose: '#f08', grey: ['#111', '#888', '#ddd'], line2: '#ccc', noData: '#999',
    land: '#eee', landStroke: '#ccc', foresight: '#0f0', plan: '#00f', charge: '#0f0', discharge: '#f80', before: '#888', after: '#00f', selected: '#00f', highlight: '#f80',
  };
  return { ...actual, Chart: ({ build, label }: { build: (t: unknown) => unknown; label: string }) => <div role="img" aria-label={label} data-option={JSON.stringify(build(theme))} /> };
});

import PricesPage from './PricesPage';
import { resetCatalogForTests } from '../scenario/catalog';

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Element.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => { resetCatalogForTests(); loadPrices.mockClear(); });
afterEach(cleanup);

const open = (hash: string) => {
  window.location.hash = hash;
  return render(<MantineProvider env="test"><PricesPage /></MantineProvider>);
};
const option = (name: RegExp | string) => JSON.parse(screen.getByRole('img', { name }).getAttribute('data-option')!);

describe('Prices page', () => {
  it('asks for the prices of the address location and year, and shows the KPI row from them', async () => {
    open('#/markets?loc=HB_WEST&dur=1&year=2025');
    await waitFor(() => expect(screen.getByTestId('price-kpis').textContent).toContain(usd(596 / 48, 2)));
    expect(loadPrices).toHaveBeenCalledWith('HB_WEST', 2025);
    const k = kpis(gridOf(FILES.HB_WEST.rt), 1);
    const tiles = screen.getByTestId('price-kpis').textContent!;
    for (const v of [usd(k.mean, 2), usd(k.median, 2), usd(k.p5, 2), usd(k.p95, 2), usd(k.meanSpread, 0)]) expect(tiles).toContain(v);
    expect(tiles).toContain('2.1%'); // one of 48 intervals is below zero
  });

  it('sizes the spread to the scenario battery length and says what it is', async () => {
    open('#/markets?loc=HB_WEST&dur=2&year=2025');
    await waitFor(() => expect(screen.getByTestId('spread-explainer').textContent).toContain('2 hours'));
    expect(screen.getByTestId('spread-explainer').textContent).toContain('before losses');
    const spreads = dailySpreads(gridOf(FILES.HB_WEST.rt), 2);
    const line = option(/Daily spread through the year/);
    expect(line.series[0].data).toEqual(spreads.map((d) => [d.date, d.spread]));
  });

  it('switches the heatmap between real-time, day-ahead and the difference', async () => {
    open('#/markets?loc=HB_WEST&dur=1&year=2025');
    await waitFor(() => screen.getByRole('img', { name: /Price by hour and month/ }));
    const cell = (o: { series: { data: number[][] }[] }, h: number) => o.series[0].data.find((c) => c[0] === h && c[1] === 0)![2];
    expect(cell(option(/Price by hour and month/), 3)).toBe(-1);
    fireEvent.click(screen.getByLabelText('Day-ahead'));
    expect(cell(option(/Price by hour and month/), 3)).toBe(10);
    fireEvent.click(screen.getByLabelText('Real-time minus day-ahead'));
    expect(cell(option(/Price by hour and month/), 3)).toBe(-11);
  });

  it('clips the duration curve at the 99th percentile and calls out the high-price shares', async () => {
    open('#/markets?loc=HB_WEST&dur=1&year=2025');
    await waitFor(() => screen.getByRole('img', { name: /Price duration curve/ }));
    expect(option(/Price duration curve/).yAxis.max).toBeUndefined();
    const card = screen.getByRole('region', { name: 'Price duration curve' });
    expect(card.textContent).toContain('2.08% of intervals were above $100');
    expect(card.textContent).toContain('0.00% of intervals were above $1,000');
    fireEvent.click(screen.getByLabelText('Clipped at 99th percentile'));
    expect(option(/Price duration curve/).yAxis.max).toBeCloseTo(23 + (105 - 23) * 0.53, 8);
  });

  it('counts the hours below zero by month', async () => {
    open('#/markets?loc=HB_WEST&dur=1&year=2025');
    await waitFor(() => screen.getByRole('img', { name: /Hours below \$0/ }));
    expect(option(/Hours below \$0/).series[0].data.slice(0, 2)).toEqual([1, 0]);
  });
});

describe('basis section', () => {
  it('is absent for a hub with no second location', async () => {
    open('#/markets?loc=HB_WEST&dur=1&year=2025');
    await waitFor(() => screen.getByRole('img', { name: /Price by hour and month/ }));
    expect(screen.queryByTestId('basis-section')).toBeNull();
    expect(loadPrices).not.toHaveBeenCalledWith('HB_NORTH', 2025);
  });

  it('appears when b is set, with the correlation and the monthly mean', async () => {
    open('#/markets?loc=HB_WEST&dur=1&year=2025&b=HB_NORTH');
    const section = await screen.findByTestId('basis-section');
    await waitFor(() => expect(within(section).getByTestId('basis-correlation').textContent).toContain('1.00'));
    expect(within(section).getByTestId('basis-correlation').textContent).toContain('48 matching intervals');
    // HB_NORTH is five dollars higher in every interval, so WEST minus NORTH is -5.
    expect(option(/Basis by month/).series[0].data[0]).toBe(-5);
  });

  it('a node opens against the hub of its load zone, and the visitor can clear it', async () => {
    open('#/markets?loc=ABC_RN&dur=1&year=2025');
    const section = await screen.findByTestId('basis-section');
    expect(section.textContent).toContain('Basis: ABC_RN minus HB_NORTH');
    fireEvent.click(screen.getByRole('button', { name: 'Clear comparison' }));
    expect(window.location.hash).toContain('b=');
    await waitFor(() => expect(screen.queryByTestId('basis-section')).toBeNull());
  });

  it('says so when the second location has no prices', async () => {
    open('#/markets?loc=HB_WEST&dur=1&year=2025&b=NOPE_RN');
    expect(await screen.findByText('No prices for NOPE_RN this year')).toBeTruthy();
  });
});
