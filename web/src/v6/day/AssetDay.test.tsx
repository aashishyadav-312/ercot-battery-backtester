// @vitest-environment jsdom
// Day replay with `asset=<ID>` (V8 Step 4): the optimal day from the solver, the battery's actual output over it.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayDetail } from '../solve';
import { resetLiveForTests } from '../../v7/data/live';
import { INDEX, makeAsset, makeOutput } from '../../v8/fleet/assetFixture';
import { dayChartOption } from './dayChart';
import { chartColors } from '../../theme/chartColors';

const STEP = 900_000;
// 2026-07-03 00:00 Central is 05:00 UTC: interval 192 of the July output file.
const T0 = Date.UTC(2026, 6, 3, 5, 0);

function fakeDay(date: string): DayDetail {
  const base = Date.parse(`${date}T05:00:00Z`);
  const chargeMw = [0, 50, 50, 0, 0, 0, 0, 0];
  const dischargeMw = [0, 0, 0, 0, 0, 50, 50, 0];
  const rt = [20, 10, 12, 30, 40, 100, 90, 50];
  const soc = [0, 12, 24, 24, 24, 12, 0, 0];
  const intervals = rt.map((p, i) => ({ t: base + i * STEP, rt: p, da: 15, chargeMw: chargeMw[i], dischargeMw: dischargeMw[i], socMwh: soc[i], revenue: (p * (dischargeMw[i] - chargeMw[i])) * 0.25 }));
  const plan = intervals.map(() => ({ chargeMw: 0, dischargeMw: 0, socMwh: 0, revenue: 1 }));
  return { date, intervals, plan, totals: { pf: 6000, plan: 8, cycles: 0.5 }, socStartMwh: 0 };
}

const runDay = vi.fn((_p: unknown, date: string, ..._rest: unknown[]) => Promise.resolve(fakeDay(date)));
const useRun = vi.fn((_p: unknown, _w?: unknown) => ({ status: 'idle', progress: 0 }) as never);
vi.mock('../solve', async (orig) => ({
  ...(await orig<typeof import('../solve')>()),
  useRun: (p: unknown, w: unknown) => useRun(p, w),
  runDay: (p: unknown, date: string, w: unknown, o: unknown) => runDay(p, date, w, o),
}));
vi.mock('../scenario/catalog', () => ({ useCatalog: () => null }));
vi.mock('../../components/Chart', () => ({ Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} />, axisBase: () => ({ axisLabel: {} }), tooltipBase: () => ({}) }));
import DayPage from './DayPage';

beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});

const FILES: Record<string, unknown> = {};
const json = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
const ADDR = '#/battery/day?loc=COY_RN&mw=100&dur=2&rte=85&deg=0&year=2026&from=2026-01-01&to=2026-12-31&strat=pf&asset=COY_ESR1';

beforeEach(() => {
  resetLiveForTests();
  runDay.mockClear();
  useRun.mockClear();
  for (const k of Object.keys(FILES)) delete FILES[k];
  FILES['meta.json'] = { generated: '2026-12-12', through: { prices: '2026-12-10' } };
  FILES['fleet/index.json'] = INDEX;
  FILES['fleet/assets/COY_ESR1.json'] = makeAsset();
  // Output: at interval 192 + k the battery does 10 * k MW and holds 5 * k MWh.
  FILES['fleet/output/2026-07/COY_ESR1.json'] = makeOutput('2026-07', (i) => (i < 192 ? [0, 0] : i < 200 ? [10 * (i - 192), 5 * (i - 192)] : [null, null]));
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    const path = String(url).split('/data/live/')[1]?.split('?')[0];
    return path && path in FILES ? json(FILES[path]) : json({}, 404);
  }));
  window.location.hash = `${ADDR}&date=2026-07-03`;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.location.hash = ''; });

const mount = () => render(<MantineProvider env="test"><DayPage /></MantineProvider>);
const hash = () => new URLSearchParams(window.location.hash.split('?')[1]);

describe('Day replay for a battery', () => {
  it('replays the asset: no year run, the asset bar, the optimal day for its node and size', async () => {
    mount();
    expect((await screen.findByTestId('asset-bar')).textContent).toContain('Replaying Coyote Flats BESS at node COY_RN: 100 MW, 2 h');
    await screen.findByTestId('day-summary');
    const [params, date] = runDay.mock.calls[0] as unknown as [{ location: string; powerMw: number; durationH: number; rtePct?: number; degCost: number }, string];
    expect(date).toBe('2026-07-03');
    expect(params).toMatchObject({ location: 'COY_RN', powerMw: 100, durationH: 2 });
    expect(useRun.mock.calls.every(([p]) => p === null)).toBe(true);
    expect(screen.queryByText(/Solving the year/)).toBeNull();
  });

  it('shows the actual output in the readout and the Actual (estimate) total beside the optimal ones', async () => {
    mount();
    await screen.findByTestId('actual-readout');
    expect(screen.getByTestId('actual-readout').textContent).toContain('0 MW');
    fireEvent.change(screen.getByRole('slider', { name: 'Time of day' }), { target: { value: '5' } });
    expect(screen.getByTestId('actual-readout').textContent).toContain('50 MW');
    expect(screen.getByTestId('actual-readout').textContent).toContain('25.0 MWh stored');
    const row = screen.getByTestId('actual-row').textContent!;
    expect(row).toContain('$3,000'); // July 3: energy 1000 x 3
    expect(row).toContain('$0.03'); // per kW: 3,000 over 100,000 kW
    const note = screen.getByTestId('actual-note').textContent!;
    expect(note).toContain('50% of the perfect-foresight total');
    expect(note).toContain('ancillary services added an estimated $100');
    expect(note).toContain('discharged 150.0 MWh and charged 175.0 MWh');
    expect(screen.queryByTestId('no-actual')).toBeNull();
  });

  it('keeps the asset when stepping to a neighbouring day, and only steps over days it can replay', async () => {
    window.location.hash = `${ADDR}&date=2026-07-08`;
    mount();
    await screen.findByTestId('day-summary');
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    expect(hash().get('date')).toBe('2026-07-10'); // the 9th is not posted
    expect(hash().get('asset')).toBe('COY_ESR1');
    expect(hash().get('loc')).toBe('COY_RN');
    await waitFor(() => expect(runDay.mock.calls.at(-1)?.[1]).toBe('2026-07-10'));
  });

  it('opens the best recent day when the address has no date', async () => {
    window.location.hash = ADDR;
    mount();
    await waitFor(() => expect(hash().get('date')).toBe('2026-07-31'));
    expect(hash().get('asset')).toBe('COY_ESR1');
  });

  it('says why a day has no actual line: a gap in the posting, and a day outside the output window', async () => {
    window.location.hash = `${ADDR}&date=2026-07-04`; // no data from interval 200 on in this fixture
    mount();
    expect((await screen.findByTestId('no-actual')).textContent).toContain('has not posted');
    expect(screen.queryByTestId('actual-readout')).toBeNull();
    expect(screen.queryByTestId('actual-row')).not.toBeNull(); // the estimate for the day still comes from the battery file
    cleanup();
    window.location.hash = `${ADDR}&date=2026-05-10`;
    mount();
    expect((await screen.findByTestId('no-actual')).textContent).toContain('latest 3 published months');
    expect(runDay).toHaveBeenCalled(); // the optimal day is still drawn
  });

  it('falls back to a plain replay when the battery file is missing', async () => {
    delete FILES['fleet/assets/COY_ESR1.json'];
    mount();
    expect((await screen.findByText('Battery not found')).textContent).toBeTruthy();
    expect(screen.queryByTestId('asset-bar')).toBeNull();
    await waitFor(() => expect(useRun.mock.calls.some(([p]) => p !== null)).toBe(true));
  });

  it('is the ordinary replay without asset=', async () => {
    window.location.hash = '#/battery/day?loc=HB_WEST&year=2026&dur=2&date=2026-07-03';
    mount();
    await screen.findByTestId('day-summary');
    expect(screen.queryByTestId('asset-bar')).toBeNull();
    expect(screen.queryByTestId('actual-row')).toBeNull();
    expect(screen.queryByTestId('actual-readout')).toBeNull();
    expect(useRun.mock.calls.some(([p]) => p !== null)).toBe(true);
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('fleet/'));
  });

  it('can leave the battery: the plain-replay link drops asset and keeps the scenario', async () => {
    mount();
    const plain = await screen.findByTestId('asset-plain');
    const q = new URLSearchParams(plain.getAttribute('href')!.split('?')[1]);
    expect(q.has('asset')).toBe(false);
    expect(q.get('loc')).toBe('COY_RN');
    expect(q.get('date')).toBe('2026-07-03');
  });
});

describe('Day chart with the actual line', () => {
  const view = (() => {
    const d = fakeDay('2026-07-03');
    return { mode: 'pf' as const, t: d.intervals.map((i) => i.t), rt: d.intervals.map((i) => i.rt), da: d.intervals.map((i) => i.da), chargeMw: d.intervals.map((i) => i.chargeMw), dischargeMw: d.intervals.map((i) => i.dischargeMw), socMwh: d.intervals.map((i) => i.socMwh), revenue: [], cumulative: [], total: 0, stepMs: STEP };
  })();
  const t = chartColors('light');
  it('adds two dashed series and grows the axes to hold telemetry past the rated size', () => {
    const o = dayChartOption(t, view, 100, 200, null, { netMw: [0, 130, null, -20, 0, 0, 0, 0], socMwh: [0, 100, null, 250, 0, 0, 0, 0] }) as { series: { name: string; data: unknown[] }[]; yAxis: { max?: number; min?: number }[] };
    expect(o.series.map((s) => s.name)).toEqual(expect.arrayContaining(['Actual output', 'Actual charge']));
    expect(o.series.find((s) => s.name === 'Actual output')!.data[2]).toBeNull();
    expect(o.yAxis[1]).toMatchObject({ min: -130, max: 130 });
    expect(o.yAxis[2].max).toBe(250);
    expect(T0).toBeGreaterThan(0);
  });
  it('is unchanged without actual output', () => {
    const o = dayChartOption(t, view, 100, 200, null) as { series: { name: string }[]; yAxis: { max?: number }[] };
    expect(o.series.map((s) => s.name)).toEqual(['Real-time', 'Day-ahead', 'Charging', 'Discharging', 'State of charge']);
    expect(o.yAxis[1].max).toBe(100);
  });
});
