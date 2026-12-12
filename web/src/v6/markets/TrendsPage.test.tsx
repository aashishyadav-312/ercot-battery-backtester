// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { IndexRun } from '../../data/types';

const row = (location: string, year: number, h: number, deg: number, extra: Partial<IndexRun> = {}): IndexRun => ({
  location, location_type: 'hub', year, duration_h: h, rte: 0.85, deg_cost_per_mwh: deg, file: `${location}_${year}_${h}`, first_day: `${year}-01-01`, last_day: `${year}-12-31`,
  revenue_per_kw_year: 0, annualized: false, days_covered: 365, top10_day_share: null, cycles_per_year: 0, avg_spread_captured: 0, ...extra,
});
const INDEX: IndexRun[] = [
  row('HB_WEST', 2024, 2, 10, { revenue_per_kw_year: 50, da_rt_revenue_per_kw_year: 30, top10_day_share: 0.4 }),
  row('HB_WEST', 2025, 2, 10, { revenue_per_kw_year: 40, da_rt_revenue_per_kw_year: 20, top10_day_share: 0.2 }),
  row('HB_WEST', 2026, 2, 10, { revenue_per_kw_year: 33, da_rt_revenue_per_kw_year: 15, top10_day_share: 0.3, annualized: true }),
  row('HB_WEST', 2025, 4, 10, { revenue_per_kw_year: 60, da_rt_revenue_per_kw_year: 36, top10_day_share: 0.25 }),
  row('HB_HOUSTON', 2025, 2, 10, { revenue_per_kw_year: 45, da_rt_revenue_per_kw_year: 25, top10_day_share: 0.1 }),
];

const RTCB = {
  meta: { before: { start: '2024-12-05', end: '2025-10-24' }, after: { start: '2025-12-05', end: '2026-10-24' }, caveat: '' },
  locations: { HB_WEST: { location_type: 'hub', matched_days: 3, prices: {}, runs: [{
    duration_h: 2, deg_cost_per_mwh: 10, days: 300,
    before: { pf_revenue_per_kw: 30, da_rt_revenue_per_kw: 20, value_of_perfect_foresight_per_kw: 10, capture_rate: 0.66, da_losing_days: 1 },
    after: { pf_revenue_per_kw: 24, da_rt_revenue_per_kw: 12, value_of_perfect_foresight_per_kw: 12, capture_rate: 0.5, da_losing_days: 2 },
    change: { pf_revenue: -0.2, da_rt_revenue: -0.4, capture_rate_pts: -16 }, monthly: {},
  }] } },
};
const CONTEXT = { fleet: { source: 'ERCOT', filter: 'grid batteries', as_of: '2026-09', note: '', monthly: [
  { month: '2025-01', mw: 1000, mwh: 1, units: 1 }, { month: '2025-02', mw: 1500, mwh: 1, units: 1 }, { month: '2025-03', mw: 2000, mwh: 1, units: 1 },
  { month: '2025-04', mw: 2500, mwh: 1, units: 1 }, { month: '2025-05', mw: 3000, mwh: 1, units: 1 }, { month: '2025-06', mw: 3500, mwh: 1, units: 1 },
] } };
const stackRow = (total: number) => ({ energy: total - 4, regup: 1, regdn: 1, rrs: 1, ecrs: 1, nsrs: 0, total });
const STACK = (year: number, mode: string) => ({ meta: { year, durationH: 2, mode, products: [], partialYear: false, monthsCovered: 12, rtcb: 'pre', assumptions: [], sources: [], generated: '2026-01-01' }, nodes: { HB_WEST: stackRow(mode === 'foresight' ? 90 : 60) } });

vi.mock('../../data/loader', async () => {
  const actual = await vi.importActual<typeof import('../../data/loader')>('../../data/loader');
  return {
    ...actual,
    loadRtcb: async () => RTCB,
    loadContext: async () => CONTEXT,
    loadRun: async (file: string) => ({
      meta: { year: Number(file.split('_')[2]), last_day: `${file.split('_')[2]}-12-31` },
      metrics: { annualized: false, monthly_revenue_per_kw: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 } },
    }),
    loadStack: async (year: number, _h: number, mode: string) => { if (year !== 2025) throw new Error('none'); return STACK(year, mode); },
  };
});
vi.mock('../../components/Chart', async () => {
  const actual = await vi.importActual<typeof import('../../components/Chart')>('../../components/Chart');
  const theme = {
    mode: 'light', surface: '#fff', text: '#000', muted: '#666', grid: '#eee', axis: '#ccc', tooltipBg: '#fff', tooltipBorder: '#ccc',
    blue: '#00f', green: '#0f0', cyan: '#0ff', violet: '#80f', orange: '#f80', rose: '#f08', grey: ['#111', '#888', '#ddd'], line2: '#ccc', noData: '#999',
    land: '#eee', landStroke: '#ccc', foresight: '#0f0', plan: '#00f', charge: '#0f0', discharge: '#f80', before: '#888', after: '#00f', selected: '#00f', highlight: '#f80',
  };
  return { ...actual, Chart: ({ build, label }: { build: (t: unknown) => unknown; label: string }) => <div role="img" aria-label={label} data-option={JSON.stringify(build(theme))} /> };
});

import { TrendCards } from './TrendsPage';

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

const mount = (over: Partial<Parameters<typeof TrendCards>[0]> = {}) =>
  render(<MantineProvider env="test"><TrendCards index={INDEX} location="HB_WEST" durationH={2} degCost={10} strategy="pf" {...over} /></MantineProvider>);
const chart = (name: RegExp) => JSON.parse(screen.getByRole('img', { name }).getAttribute('data-option')!);
const card = (title: string) => screen.getByRole('region', { name: title });
const series = (o: { series: { name: string; data: (number | null)[] }[] }, name: string) => o.series.find((s) => s.name === name)!.data;

describe('Trends', () => {
  it('revenue by year starts from the scenario battery, with one bar per hub and year', async () => {
    mount();
    await waitFor(() => screen.getByRole('img', { name: /Revenue by year/ }));
    const o = chart(/Revenue by year/);
    expect(series(o, 'West')).toEqual([50, 40, 33]);
    expect(series(o, 'Houston')).toEqual([null, 45, null]);
    expect(card('Revenue by year at the five hubs').textContent).toContain('2026 is year to date');
  });

  it('its controls change the length and the strategy', async () => {
    mount();
    await waitFor(() => screen.getByRole('img', { name: /Revenue by year/ }));
    fireEvent.click(within(card('Revenue by year at the five hubs')).getByLabelText('Day-ahead plan'));
    expect(series(chart(/Revenue by year/), 'West')).toEqual([30, 20, 15]);
    fireEvent.change(within(card('Revenue by year at the five hubs')).getByLabelText('Length'), { target: { value: '4' } });
    expect(series(chart(/Revenue by year/), 'West')).toEqual([null, 36, null]);
  });

  it('starts from the nearest length the results have when the scenario battery is not one of them', async () => {
    mount({ durationH: 3.4 });
    await waitFor(() => screen.getByRole('img', { name: /Revenue by year/ }));
    expect(series(chart(/Revenue by year/), 'West')).toEqual([null, 60, null]);
  });

  it('shows the fleet against monthly revenue for the chosen place', async () => {
    mount();
    await waitFor(() => screen.getByRole('img', { name: /Revenue and the battery fleet/ }));
    const o = chart(/Revenue and the battery fleet/);
    expect(series(o, 'Monthly revenue ($/kW)')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(series(o, 'ERCOT battery fleet (GW)')).toEqual([1, 1.5, 2, 2.5, 3, 3.5]);
  });

  it('before and after RTC+B reads the matched-day run, and says so when a place has none', async () => {
    mount();
    await waitFor(() => screen.getByRole('img', { name: /Before and after RTC\+B/ }));
    const o = chart(/Before and after RTC\+B/);
    expect(series(o, 'Before RTC+B')).toEqual([30, 20]);
    expect(series(o, 'After RTC+B')).toEqual([24, 12]);
    expect(card('Before and after RTC+B').textContent).toContain('from 66% to 50%');
    fireEvent.change(within(card('Before and after RTC+B')).getByLabelText('Place'), { target: { value: 'HB_NORTH' } });
    expect(card('Before and after RTC+B').textContent).toContain('has no 2h run for HB_NORTH');
  });

  it('the revenue stack follows the place picker and builds its bars from the stack files', async () => {
    mount();
    await waitFor(() => screen.getByRole('img', { name: /Revenue stack by year/ }));
    const o = chart(/Revenue stack by year/);
    expect(series(o, 'Energy')).toEqual([56]);
    expect(o.series.find((s: { name: string }) => s.name === 'Upper bound (perfect foresight)').data).toEqual([90]);
    fireEvent.change(within(card('Revenue stack by year')).getByLabelText('Place'), { target: { value: 'HB_NORTH' } });
    await waitFor(() => expect(card('Revenue stack by year').textContent).toContain('No revenue stack for HB_NORTH'));
  });

  it('has no top-ten-day chart any more (v7 removed it; the same fact is in Battery > Days)', async () => {
    mount();
    await waitFor(() => screen.getByRole('img', { name: /Revenue by year at the five hubs/ }));
    expect(screen.queryByRole('img', { name: /Share of the year earned/ })).toBeNull();
  });

  it('a node scenario adds its own place to the pickers', async () => {
    mount({ location: 'KEECHI_U1' });
    await waitFor(() => screen.getByRole('img', { name: /Before and after RTC\+B/ }));
    const options = [...within(card('Before and after RTC+B')).getByLabelText('Place').querySelectorAll('option')].map((o) => o.getAttribute('value'));
    expect(options).toEqual(['HB_HOUSTON', 'HB_NORTH', 'HB_SOUTH', 'HB_WEST', 'HB_PAN', 'KEECHI_U1']);
  });
});
