// @vitest-environment jsdom
// V5 Step 5: Project economics with rev=dc uses the Data Center case under the rule it was run with (tcos in the link).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { DEFAULTS, compute } from '../data/economics';
import { usd } from '../data/format';
import { setDcCase } from '../v4/dc/dcCase';

vi.mock('../v4/flag', () => ({ V4: true }));
vi.mock('../config/features', async (orig) => ({ ...(await orig<typeof import('../config/features')>()), V5: true }));
// v6 Step 9: the scenario comes from the address (ScenarioBar) and its revenue from v6/sizing/runs, mocked here with the same row.
vi.mock('../state', () => ({ useApp: () => ({ index: [] }) }));
const REVENUE = { pf: 20, da: 10, cyclesPf: 300, cyclesDa: 250, annualized: false, first: '2025-01-01', last: '2025-12-31' };
vi.mock('../v6/sizing/runs', () => ({
  SOLVE_POWER_MW: 100,
  useCoverage: () => [{ location: 'HB_HOUSTON', year: 2025, first: '2025-01-01', last: '2025-12-31' }],
  useScenarioRevenue: () => ({ status: 'done', progress: 1, stale: false, source: 'preset', revenue: REVENUE }),
  useRuns: (list: unknown[] | null) => ({ results: (list ?? []).map(() => REVENUE), done: list?.length ?? 0, total: list?.length ?? 0, running: false }),
}));
vi.mock('../v6/scenario/ScenarioBar', () => ({ ScenarioBar: () => null }));
vi.mock('./RunHeader', () => ({ PageHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, RunStatus: () => null }));
vi.mock('../components/Chart', () => ({ Chart: () => null, axisBase: () => ({}), tooltipBase: () => ({}), legendBase: () => ({}) }));
vi.mock('../components/Info', () => ({ Info: () => null }));
vi.mock('../data/loader', async (orig) => ({ ...(await orig<typeof import('../data/loader')>()), loadStackIndex: () => Promise.reject(new Error('404')) }));

import Economics from './Economics';

const BASE = '#/research/economics?loc=HB_HOUSTON&dur=2&year=2025&deg=10';
const DC = 61.25;
const verdict = () => screen.getByTestId('econ-verdict').textContent ?? '';
const revenueLine = () => screen.getByLabelText('Revenue source', { selector: 'section' }).textContent ?? '';

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => { setDcCase(null); });
afterEach(() => { cleanup(); window.history.replaceState(null, '', '#/'); });

describe('Economics with a Data Center case', () => {
  it('names the 12CP rule when the link says tcos=12cp', async () => {
    window.history.replaceState(null, '', `${BASE}&rev=dc&dc=${DC}&dcd=2&tcos=12cp`);
    render(<MantineProvider><Economics /></MantineProvider>);
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(compute(DEFAULTS, { durationH: 2, revenuePerKwYr: DC, cyclesPerYear: 300 }).npv, 0)}/kW`));
    expect(revenueLine()).toContain('12CP (proposed)');
    expect(window.location.hash).toContain('tcos=12cp');
  });

  it('says 4CP when tcos is missing, as before', async () => {
    window.history.replaceState(null, '', `${BASE}&rev=dc&dc=${DC}&dcd=2`);
    render(<MantineProvider><Economics /></MantineProvider>);
    await waitFor(() => expect(verdict()).toContain('NPV'));
    expect(revenueLine()).not.toContain('12CP');
    expect(screen.getByRole('alert').textContent).toContain('including the 4CP and reliability values');
  });
});
