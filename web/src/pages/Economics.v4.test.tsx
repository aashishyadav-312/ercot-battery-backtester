// @vitest-environment jsdom
// v4 Step 9: the Revenue pill on Project economics (Energy | Full stack).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { fixtureFile } from '../v4/fixture';
import type { StackMode } from '../v4/stack';
import { DEFAULTS, compute } from '../data/economics';
import { usd } from '../data/format';

vi.mock('../v4/flag', () => ({ V4: true }));
// v6 Step 9: the scenario comes from the address (ScenarioBar) and its revenue from v6/sizing/runs, mocked here with the same row.
vi.mock('../state', () => ({ useApp: () => ({ index: [] }) }));
const ENERGY = 20; // $/kW-yr, low enough that NPV is negative at the default cost
const REVENUE = { pf: ENERGY, da: 10, cyclesPf: 300, cyclesDa: 250, annualized: false, first: '2025-01-01', last: '2025-12-31' };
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

let stackAvailable = true;
vi.mock('../data/loader', async (orig) => ({
  ...(await orig<typeof import('../data/loader')>()),
  loadStackIndex: () => (stackAvailable
    ? Promise.resolve(JSON.parse(readFileSync(resolve(process.cwd(), 'fixtures/v4/stack/index.json'), 'utf8')))
    : Promise.reject(new Error('404'))),
  loadStack: (y: number, d: number, m: StackMode) => Promise.resolve(fixtureFile(y, d, m)),
}));

import Economics from './Economics';

const HASH = '#/research/economics?loc=HB_HOUSTON&dur=2&year=2025&deg=10';
const stackTotal = fixtureFile(2025, 2, 'foresight').nodes.HB_HOUSTON.total;
const npvAt = (revenuePerKwYr: number, durationH = 2) => compute(DEFAULTS, { durationH, revenuePerKwYr, cyclesPerYear: 300 }).npv;
const verdict = () => screen.getByTestId('econ-verdict').textContent ?? '';
const wrap = () => render(<MantineProvider><Economics /></MantineProvider>);

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => { stackAvailable = true; window.history.replaceState(null, '', HASH); });
afterEach(cleanup);

describe('Revenue pill', () => {
  it('starts on Energy with the same numbers and URL as before', async () => {
    wrap();
    await screen.findByLabelText('Full stack'); // the pill appears once the stack index has loaded
    expect(verdict()).toContain(`NPV ${usd(npvAt(ENERGY), 0)}/kW`);
    expect((screen.getByLabelText('Energy') as HTMLInputElement).checked).toBe(true);
    expect(window.location.hash).toBe(HASH.slice(HASH.indexOf('#')));
    expect(screen.getByLabelText('Revenue source', { selector: 'section' }).textContent).toContain(`${usd(ENERGY, 1)}/kW-yr`);
  });

  it('recomputes NPV on Full stack and writes it to the URL, then back to Energy', async () => {
    wrap();
    fireEvent.click(await screen.findByLabelText('Full stack'));
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(stackTotal), 0)}/kW`));
    expect(verdict()).toContain('full stack revenue');
    expect(window.location.hash).toContain('rev=stack');
    const line = screen.getByLabelText('Revenue source', { selector: 'section' }).textContent!;
    expect(line).toContain(`${usd(stackTotal, 1)}/kW-yr`);
    expect(line).toContain('Full stack');
    fireEvent.click(screen.getByLabelText('Energy'));
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(ENERGY), 0)}/kW`));
    expect(window.location.hash).not.toContain('rev=');
  });

  it('opens on Full stack from the URL (round trip)', async () => {
    window.history.replaceState(null, '', `${HASH}&rev=stack`);
    wrap();
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(stackTotal), 0)}/kW`));
    expect((screen.getByLabelText('Full stack') as HTMLInputElement).checked).toBe(true);
  });

  it('uses the realistic stack file for the day-ahead plan', async () => {
    window.history.replaceState(null, '', `${HASH}&rev=stack&src=da`);
    wrap();
    const real = fixtureFile(2025, 2, 'realistic').nodes.HB_HOUSTON.total;
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(compute(DEFAULTS, { durationH: 2, revenuePerKwYr: real, cyclesPerYear: 250 }).npv, 0)}/kW`));
  });

  it('suggests Full stack when NPV is negative on Energy and a stack option exists', async () => {
    wrap();
    await screen.findByLabelText('Full stack');
    expect(npvAt(ENERGY)).toBeLessThan(0);
    expect(verdict()).toContain('Full stack revenue is available');
  });

  it('is hidden when there is no stack data, and a stack URL falls back to Energy', async () => {
    stackAvailable = false;
    window.history.replaceState(null, '', `${HASH}&rev=stack`);
    wrap();
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(ENERGY), 0)}/kW`));
    expect(screen.queryByLabelText('Full stack')).toBeNull();
    expect(screen.queryByLabelText('Data Center site')).toBeNull();
    expect(verdict()).not.toContain('Full stack revenue is available');
  });
});

describe('An old Data Center link', () => {
  it('opens Energy: Data Center mode is gone, so the case in the link is ignored', async () => {
    window.history.replaceState(null, '', `${HASH}&rev=dc&dc=88.5&dcd=4&tcos=12cp`);
    wrap();
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(ENERGY), 0)}/kW`));
    expect(screen.queryByLabelText('Data Center site')).toBeNull();
    expect((screen.getByLabelText('Energy') as HTMLInputElement).checked).toBe(true);
  });
});
