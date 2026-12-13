// @vitest-environment jsdom
// v6 Step 9: Best length, capacity fade and the what-if on Economics (v11 Step 3 removed Range across years and the toll equivalent).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { DEFAULTS, compute } from '../data/economics';
import { usd } from '../data/format';
import type { CustomParams } from '../custom/runner';

vi.mock('../v4/flag', () => ({ V4: false }));
vi.mock('../state', () => ({ useApp: () => ({ index: [] }) }));
vi.mock('./RunHeader', () => ({ PageHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('../components/Chart', () => ({ Chart: () => null, axisBase: () => ({}), tooltipBase: () => ({}), legendBase: () => ({}) }));
vi.mock('../components/Info', () => ({ Info: () => null }));
vi.mock('../v6/scenario/ScenarioBar', () => ({ ScenarioBar: () => null }));

// Revenue by duration: bigger batteries earn more per kW, with falling returns.
const BY_DUR: Record<number, number> = { 0.5: 40, 1: 75, 2: 120, 3: 150, 4: 170, 6: 185, 8: 190 };
const rev = (pf: number) => ({ pf, cyclesPf: 300, annualized: false, first: '', last: '' });
const COVERAGE = [{ location: 'HB_WEST', year: 2025, first: '2025-01-01', last: '2025-12-31' }];
const calls: { list: CustomParams[] | null; whatIf: unknown }[] = [];
const scenarioCalls: unknown[] = [];
vi.mock('../v6/sizing/runs', () => ({
  SOLVE_POWER_MW: 100,
  useCoverage: () => COVERAGE,
  useScenarioRevenue: (_f: unknown, whatIf: unknown) => { scenarioCalls.push(whatIf); return { status: 'done', progress: 1, stale: false, source: 'solved', revenue: rev(BY_DUR[2]) }; },
  useRuns: (list: CustomParams[] | null, whatIf: unknown) => {
    calls.push({ list, whatIf });
    const results = (list ?? []).map((p) => rev(BY_DUR[p.durationH]));
    return { results, done: results.length, total: results.length, running: false };
  },
}));

import Economics from './Economics';

const HASH = '#/battery/deal?loc=HB_WEST&mw=100&dur=2&rte=85&deg=10&soc=0&year=2025&from=2025-01-01&to=2025-12-31&strat=pf';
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

describe('Capacity fade', () => {
  it('lowers NPV', async () => {
    wrap();
    const before = npv(BY_DUR[2]);
    expect(screen.getByTestId('econ-verdict').textContent).toContain(`NPV ${usd(before, 0)}/kW`);
    fireEvent.change(screen.getByLabelText('Capacity fade', { exact: false }), { target: { value: '2' } });
    const after = compute({ ...DEFAULTS, fade: 0.02 }, { durationH: 2, revenuePerKwYr: BY_DUR[2], cyclesPerYear: 300 }).npv;
    await waitFor(() => expect(screen.getByTestId('econ-verdict').textContent).toContain(`NPV ${usd(after, 0)}/kW`));
    fireEvent.change(screen.getByLabelText('Capacity fade', { exact: false }), { target: { value: '0' } }); // leave the module-level inputs as found
  });
});

describe('What-if', () => {
  it('passes ws to every run and says so beside the revenue source', () => {
    window.history.replaceState(null, '', `${HASH}&ws=70`);
    wrap();
    const want = { spreadScale: 0.7 };
    expect(scenarioCalls.at(-1)).toEqual(want);
    expect(calls.filter((c) => c.list).every((c) => JSON.stringify(c.whatIf) === JSON.stringify(want))).toBe(true);
    expect(screen.getByTestId('econ-whatif').textContent).toBe('What-if on past prices, not a forecast: daily spreads at 70%.');
  });
  it('says nothing without one', () => {
    wrap();
    expect(screen.queryByTestId('econ-whatif')).toBeNull();
  });
});
