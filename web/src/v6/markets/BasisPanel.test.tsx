// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { PriceFile } from '../../custom/prices';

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

import { BasisPanel } from './BasisPanel';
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
  return render(<MantineProvider env="test"><BasisPanel /></MantineProvider>);
};
const option = (name: RegExp | string) => JSON.parse(screen.getByRole('img', { name }).getAttribute('data-option')!);

describe('basis panel (Market > Constraints)', () => {
  it('is absent for a hub with no second location', async () => {
    open('#/market/constraints?loc=HB_WEST&dur=1&year=2025');
    await waitFor(() => screen.getByTestId('second-location'));
    expect(screen.queryByTestId('basis-section')).toBeNull();
    expect(loadPrices).not.toHaveBeenCalledWith('HB_NORTH', 2025);
  });

  it('appears when b is set, with the correlation and the monthly mean', async () => {
    open('#/market/constraints?loc=HB_WEST&dur=1&year=2025&b=HB_NORTH');
    const section = await screen.findByTestId('basis-section');
    await waitFor(() => expect(within(section).getByTestId('basis-correlation').textContent).toContain('1.00'));
    expect(within(section).getByTestId('basis-correlation').textContent).toContain('48 matching intervals');
    // HB_NORTH is five dollars higher in every interval, so WEST minus NORTH is -5.
    expect(option(/Basis by month/).series[0].data[0]).toBe(-5);
  });

  it('a node opens against the hub of its load zone, and the visitor can clear it', async () => {
    open('#/market/constraints?loc=ABC_RN&dur=1&year=2025');
    const section = await screen.findByTestId('basis-section');
    expect(section.textContent).toContain('Basis: ABC_RN minus HB_NORTH');
    fireEvent.click(screen.getByRole('button', { name: 'Clear comparison' }));
    expect(window.location.hash).toContain('b=');
    await waitFor(() => expect(screen.queryByTestId('basis-section')).toBeNull());
  });

  it('says so when the second location has no prices', async () => {
    open('#/market/constraints?loc=HB_WEST&dur=1&year=2025&b=NOPE_RN');
    expect(await screen.findByText('No prices for NOPE_RN this year')).toBeTruthy();
  });
});
