// @vitest-environment jsdom
// v11 Step 3: Economics (now opened at Battery > Deal) has one revenue source, energy from the backtest. The full stack, day-ahead plan
// and range-across-years choices, and the toll equivalent tile, are gone.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { DEFAULTS, compute } from '../data/economics';
import { usd } from '../data/format';

vi.mock('../state', () => ({ useApp: () => ({ index: [] }) }));
const ENERGY = 20; // $/kW-yr, low enough that NPV is negative at the default cost
const REVENUE = { pf: ENERGY, cyclesPf: 300, annualized: false, first: '2025-01-01', last: '2025-12-31' };
vi.mock('../v6/sizing/runs', () => ({
  SOLVE_POWER_MW: 100,
  useCoverage: () => [{ location: 'HB_HOUSTON', year: 2025, first: '2025-01-01', last: '2025-12-31' }],
  useScenarioRevenue: () => ({ status: 'done', progress: 1, stale: false, source: 'preset', revenue: REVENUE }),
  useRuns: (list: unknown[] | null) => ({ results: (list ?? []).map(() => REVENUE), done: list?.length ?? 0, total: list?.length ?? 0, running: false }),
}));
vi.mock('../v6/scenario/ScenarioBar', () => ({ ScenarioBar: () => null }));
vi.mock('./RunHeader', () => ({ PageHeader: ({ title, children }: { title: string; children: React.ReactNode }) => <div><h1>{title}</h1>{children}</div>, RunStatus: () => null }));
vi.mock('../components/Chart', () => ({ Chart: () => null, axisBase: () => ({}), tooltipBase: () => ({}), legendBase: () => ({}) }));
vi.mock('../components/Info', () => ({ Info: () => null }));

import Economics from './Economics';

const HASH = '#/battery/deal?loc=HB_HOUSTON&dur=2&year=2025&deg=10';
const npvAt = (revenuePerKwYr: number) => compute(DEFAULTS, { durationH: 2, revenuePerKwYr, cyclesPerYear: 300 }).npv;
const wrap = () => render(<MantineProvider><Economics /></MantineProvider>);

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => window.history.replaceState(null, '', HASH));
afterEach(cleanup);

describe('revenue source', () => {
  it('is energy from the backtest, with no switch, and the page is called Deal', () => {
    wrap();
    expect(screen.getByRole('heading', { name: 'Deal' })).toBeTruthy();
    const line = screen.getByLabelText('Revenue source', { selector: 'section' }).textContent!;
    expect(line).toContain(`${usd(ENERGY, 1)}/kW-yr`);
    expect(screen.getByTestId('econ-verdict').textContent).toContain(`NPV ${usd(npvAt(ENERGY), 0)}/kW`);
    expect(screen.queryByTestId('rev-pill')).toBeNull();
    for (const gone of ['Full stack', 'Energy', 'Range across years', 'Day-ahead plan', 'Perfect foresight']) expect(screen.queryByLabelText(gone)).toBeNull();
  });

  it('has no toll equivalent tile', () => {
    wrap();
    expect(screen.queryByText('Toll equivalent')).toBeNull();
    expect(document.body.textContent).not.toContain('tolling offer');
  });

  it('does not suggest a full-stack switch when NPV is negative', () => {
    wrap();
    expect(npvAt(ENERGY)).toBeLessThan(0);
    expect(screen.getByTestId('econ-verdict').textContent).not.toContain('Full stack');
  });

  it('ignores the old rev, src and Data Center parameters, so a link that has them opens the same page', () => {
    window.history.replaceState(null, '', `${HASH}&rev=stack&src=da&dc=88.5`);
    wrap();
    expect(screen.getByTestId('econ-verdict').textContent).toContain(`NPV ${usd(npvAt(ENERGY), 0)}/kW`);
  });
});
