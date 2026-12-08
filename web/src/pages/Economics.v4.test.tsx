// @vitest-environment jsdom
// v4 Step 9: the Revenue pill on Project economics (Energy | Full stack | Data Center site).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { fixtureFile } from '../v4/fixture';
import type { StackMode } from '../v4/stack';
import { DEFAULTS, compute } from '../data/economics';
import { usd } from '../data/format';
import { setDcCase } from '../v4/dc/dcCase';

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
beforeEach(() => { stackAvailable = true; setDcCase(null); window.history.replaceState(null, '', HASH); });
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

describe('Data Center site', () => {
  it('is hidden when the user did not come from Data Center mode', async () => {
    wrap();
    await screen.findByLabelText('Full stack');
    expect(screen.queryByLabelText('Data Center site')).toBeNull();
  });

  it('uses the current Data Center case total and keeps it in the URL', async () => {
    setDcCase({ perKwYr: 88.5, label: '50 MW / 100 MWh at Houston hub, 2025' });
    wrap();
    fireEvent.click(await screen.findByLabelText('Data Center site'));
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(88.5), 0)}/kW`));
    expect(verdict()).toContain('Data Center site revenue');
    expect(window.location.hash).toContain('rev=dc');
    expect(window.location.hash).toContain('dc=88.5');
    expect(screen.getByLabelText('Revenue source', { selector: 'section' }).textContent).toContain('50 MW / 100 MWh at Houston hub, 2025');
  });

  it('carries the case duration in the URL and costs the battery at it, with a one-line note', async () => {
    setDcCase({ perKwYr: 88.5, label: '50 MW / 200 MWh at Houston hub, 2025', durationH: 4 });
    wrap();
    fireEvent.click(await screen.findByLabelText('Data Center site'));
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(88.5, 4), 0)}/kW`));
    expect(npvAt(88.5, 4)).not.toBeCloseTo(npvAt(88.5, 2), 0); // the duration changes the answer
    expect(window.location.hash).toContain('dcd=4');
    const line = screen.getByLabelText('Revenue source', { selector: 'section' }).textContent!;
    expect(line).toContain('battery duration is the case');
    expect(line).toContain('4h'); // the scenario text shows the duration in use
  });

  it('opens from a link with the duration, and goes back to Energy when the duration is changed', async () => {
    window.history.replaceState(null, '', `${HASH}&rev=dc&dc=88.5&dcd=4`);
    const { rerender } = wrap();
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(88.5, 4), 0)}/kW`));
    // The user picks another duration in the scenario bar, which writes the address.
    window.history.replaceState(null, '', HASH.replace('dur=2', 'dur=1') + '&rev=dc&dc=88.5&dcd=4');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    rerender(<MantineProvider><Economics /></MantineProvider>);
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(ENERGY, 1), 0)}/kW`)); // back on Energy, costed at the new 1 h
    expect(window.location.hash).not.toContain('rev=dc');
    expect(window.location.hash).not.toContain('dcd');
    expect((screen.getByLabelText('Energy') as HTMLInputElement).checked).toBe(true);
  });

  it('opens from a link that carries the case', async () => {
    window.history.replaceState(null, '', `${HASH}&rev=dc&dc=61.25`);
    wrap();
    await waitFor(() => expect(verdict()).toContain(`NPV ${usd(npvAt(61.25), 0)}/kW`));
    expect((screen.getByLabelText('Data Center site') as HTMLInputElement).checked).toBe(true);
  });
});
