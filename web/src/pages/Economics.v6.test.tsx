// @vitest-environment jsdom
// v6 Step 9: Best length, Range across years, toll equivalent, capacity fade and the what-if on Economics.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { DEFAULTS, compute, tollPerKwMonth } from '../data/economics';
import { usd } from '../data/format';
import type { CustomParams } from '../custom/runner';

vi.mock('../v4/flag', () => ({ V4: false }));
vi.mock('../state', () => ({ useApp: () => ({ index: [] }) }));
vi.mock('./RunHeader', () => ({ PageHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('../components/Chart', () => ({ Chart: () => null, axisBase: () => ({}), tooltipBase: () => ({}), legendBase: () => ({}) }));
vi.mock('../components/Info', () => ({ Info: () => null }));
vi.mock('../v6/scenario/ScenarioBar', () => ({ ScenarioBar: () => null }));

// Revenue by duration: bigger batteries earn more per kW, with falling returns. By year: 2024 low, 2025 high, 2026 in between.
const BY_DUR: Record<number, number> = { 0.5: 40, 1: 75, 2: 120, 3: 150, 4: 170, 6: 185, 8: 190 };
const BY_YEAR: Record<string, number> = { '2024': 90, '2025': 140, '2026': 110 };
const rev = (pf: number, annualized = false) => ({ pf, da: pf / 2, cyclesPf: 300, cyclesDa: 250, annualized, first: '', last: '' });
const COVERAGE = [
  { location: 'HB_WEST', year: 2024, first: '2024-01-01', last: '2024-12-31' },
  { location: 'HB_WEST', year: 2025, first: '2025-01-01', last: '2025-12-31' },
  { location: 'HB_WEST', year: 2026, first: '2026-01-01', last: '2026-10-30' },
];
const calls: { list: CustomParams[] | null; whatIf: unknown }[] = [];
const scenarioCalls: unknown[] = [];
vi.mock('../v6/sizing/runs', () => ({
  SOLVE_POWER_MW: 100,
  useCoverage: () => COVERAGE,
  useScenarioRevenue: (_f: unknown, whatIf: unknown) => { scenarioCalls.push(whatIf); return { status: 'done', progress: 1, stale: false, source: 'solved', revenue: rev(BY_DUR[2]) }; },
  useRuns: (list: CustomParams[] | null, whatIf: unknown) => {
    calls.push({ list, whatIf });
    const sizing = !!list && list.length === 7;
    const results = (list ?? []).map((p) => (sizing ? rev(BY_DUR[p.durationH]) : rev(BY_YEAR[p.startDate.slice(0, 4)], p.startDate.startsWith('2026'))));
    return { results, done: results.length, total: results.length, running: false };
  },
}));

import Economics from './Economics';

const HASH = '#/battery/economics?loc=HB_WEST&mw=100&dur=2&rte=85&deg=10&soc=0&year=2025&from=2025-01-01&to=2025-12-31&strat=pf';
const npv = (revenue: number, d = 2) => compute(DEFAULTS, { durationH: d, revenuePerKwYr: revenue, cyclesPerYear: 300 }).npv;
const wrap = () => render(<MantineProvider><Economics /></MantineProvider>);

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => { calls.length = 0; scenarioCalls.length = 0; window.history.replaceState(null, '', HASH); });
afterEach(cleanup);

describe('Best length', () => {
  it('runs all seven lengths, names the best and sets dur with Use this length', async () => {
    wrap();
    const sizing = calls.find((c) => c.list?.length === 7)!;
    expect(sizing.list!.map((p) => p.durationH)).toEqual([0.5, 1, 2, 3, 4, 6, 8]);
    expect(new Set(sizing.list!.map((p) => p.location))).toEqual(new Set(['HB_WEST']));
    const npvs = Object.entries(BY_DUR).map(([d, r]) => ({ d: Number(d), v: npv(r, Number(d)) }));
    const best = npvs.reduce((a, b) => (b.v > a.v ? b : a));
    expect(screen.getByTestId("best-length-line").textContent).toContain(`Highest NPV: ${best.d} h, ${usd(best.v, 0)}/kW.`);
    fireEvent.click(screen.getByRole('button', { name: 'Use this length' }));
    await waitFor(() => expect(window.location.hash).toContain(`dur=${best.d}`));
  });
});

describe('Range across years', () => {
  it('is offered, writes rev=range, and orders low, middle and high', async () => {
    wrap();
    fireEvent.click(screen.getByLabelText('Range across years'));
    await waitFor(() => expect(window.location.hash).toContain('rev=range'));
    const years = calls.filter((c) => c.list?.length === 3).at(-1)!;
    expect(years.list!.map((p) => [p.startDate, p.endDate])).toEqual(COVERAGE.map((c) => [c.first, c.last]));
    const table = await screen.findByTestId('range-table');
    expect(within(table).getByTestId('range-low').textContent).toContain('2024');
    expect(within(table).getByTestId('range-mid').textContent).toContain('2026 YTD, annualized');
    expect(within(table).getByTestId('range-high').textContent).toContain('2025');
    expect(within(table).getByTestId('range-low').textContent).toContain(usd(npv(90), 0));
    // The tiles use the middle case.
    expect(screen.getByTestId('econ-verdict').textContent).toContain(`NPV ${usd(npv(110), 0)}/kW`);
    expect(screen.getByTestId('range-card').textContent).toContain('not a probability');
  });
});

describe('Toll equivalent and fade', () => {
  it('shows year-one revenue over 12 and lowers NPV with fade', async () => {
    wrap();
    const yr1 = BY_DUR[2] * (1 - DEFAULTS.haircut);
    expect(screen.getAllByText('Toll equivalent').map((e) => e.closest('[data-interactive]')).find(Boolean)!.textContent).toContain(usd(tollPerKwMonth(yr1), 2));
    const before = npv(BY_DUR[2]);
    expect(screen.getByTestId('econ-verdict').textContent).toContain(`NPV ${usd(before, 0)}/kW`);
    fireEvent.change(screen.getByLabelText('Capacity fade', { exact: false }), { target: { value: '2' } });
    const after = compute({ ...DEFAULTS, fade: 0.02 }, { durationH: 2, revenuePerKwYr: BY_DUR[2], cyclesPerYear: 300 }).npv;
    await waitFor(() => expect(screen.getByTestId('econ-verdict').textContent).toContain(`NPV ${usd(after, 0)}/kW`));
    fireEvent.change(screen.getByLabelText('Capacity fade', { exact: false }), { target: { value: '0' } }); // leave the module-level inputs as found
  });
});

describe('What-if', () => {
  it('passes ws and wd to every run and says so beside the revenue source', () => {
    window.history.replaceState(null, '', `${HASH}&ws=70&wd=5`);
    wrap();
    const want = { spreadScale: 0.7, dropTopDays: 5 };
    expect(scenarioCalls.at(-1)).toEqual(want);
    expect(calls.filter((c) => c.list).every((c) => JSON.stringify(c.whatIf) === JSON.stringify(want))).toBe(true);
    expect(screen.getByTestId('econ-whatif').textContent).toBe('What-if on past prices, not a forecast: daily spreads at 70%, the 5 best days removed.');
  });
  it('says nothing without one', () => {
    wrap();
    expect(screen.queryByTestId('econ-whatif')).toBeNull();
  });
});
