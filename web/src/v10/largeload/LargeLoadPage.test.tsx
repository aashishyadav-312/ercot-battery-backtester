// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { RESERVE_FLOORS, SPEEDS } from './config';
import { LL_COSTS } from '../config/largeload';

vi.mock('../../components/Chart', () => ({
  Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} />,
  axisBase: () => ({ axisLabel: {} }), tooltipBase: () => ({}), legendBase: () => ({}),
}));

/** Two days of 15-minute prices from 2025-01-01 UTC at $30, a 3 h spike (idx 40..51) and a 1.5 h spike (idx 100..105) at $1,000. */
const rt = () => {
  const price = new Float64Array(192).fill(30);
  for (let i = 40; i < 52; i++) price[i] = 1000;
  for (let i = 100; i < 106; i++) price[i] = 1000;
  return { startMs: Date.UTC(2025, 0, 1), stepMs: 900_000, price };
};
const loadPrices = vi.fn(async () => ({ rt: rt(), da: rt(), header: {} }));
const runYear = vi.fn();
const runDay = vi.fn();
const loadFourCp = vi.fn();
const loadStack = vi.fn();

vi.mock('../../v6/prices', () => ({ loadPrices: (...a: unknown[]) => (loadPrices as (...x: unknown[]) => unknown)(...a) }));
vi.mock('../../v6/solve', () => ({ NO_WHATIF: {}, runYear: (...a: unknown[]) => runYear(...a), runDay: (...a: unknown[]) => runDay(...a) }));
vi.mock('../../data/loader', () => ({ loadFourCp: (...a: unknown[]) => loadFourCp(...a), loadStack: (...a: unknown[]) => loadStack(...a) }));
vi.mock('../../v6/scenario/catalog', async (orig) => {
  const real = await orig<typeof import('../../v6/scenario/catalog')>();
  const list = [
    { code: 'HB_NORTH', kind: 'hub', years: [2025], builtIn: true },
    { code: 'LZ_NORTH', kind: 'zone', years: [2025], builtIn: true },
    { code: 'COYOTE_ESS1', kind: 'node', zone: 'LZ_NORTH', years: [2025], builtIn: false, county: 'Ector' },
  ];
  return { ...real, useCatalog: () => list };
});
import LargeLoadPage from './LargeLoadPage';
import { useEventPlayer } from './YearStrip';

let reduced = false;
window.matchMedia = ((q: string) => ({ matches: reduced && q.includes('prefers-reduced-motion'), media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
window.scrollTo = (() => {}) as never;

beforeEach(() => {
  reduced = false;
  runYear.mockReset(); runDay.mockReset(); loadFourCp.mockReset(); loadStack.mockReset();
  // Earnings fall as the floor rises: $/kW-yr = 60 minus half the floor.
  runYear.mockImplementation(async (_p: unknown, o: { reserve: { floorFrac: number } }) => ({
    run: { metrics: { revenue_per_kw_year: 60 - o.reserve.floorFrac * 50 } },
    days: [{ servedMwh: 100 - o.reserve.floorFrac * 50, shortMwh: o.reserve.floorFrac * 0 + (50 - o.reserve.floorFrac * 50) }],
  }));
  loadFourCp.mockResolvedValue({
    year: 2025, status: 'official', complete: true, daily_peaks: [], sources: {}, notes: [],
    intervals: [{ month: 6, label: 'x', interval_ending_local: '2025-01-01T16:00', start_utc: '2025-01-01T21:45:00Z', end_utc: '2025-01-01T22:00:00Z', resolution_minutes: 15 }],
  });
  runDay.mockResolvedValue({ intervals: Array.from({ length: 16 }, (_, i) => ({ t: Date.UTC(2025, 0, 1, 20) + i * 900_000, dischargeMw: 50, chargeMw: 0 })) });
  loadStack.mockRejectedValue(new Error('none'));
  window.location.hash = '#/battery/large-load?loc=COYOTE_ESS1&trig=p500&year=2025';
});
afterEach(() => { cleanup(); vi.useRealTimers(); window.location.hash = ''; });

const open = () => render(<MantineProvider env="test"><LargeLoadPage /></MantineProvider>);
const text = (id: string) => screen.getByTestId(id).textContent ?? '';

describe('LargeLoadPage', () => {
  it('reads curtailment from the node\'s load zone and sizes the battery from the events', async () => {
    open();
    await screen.findByTestId('tiles-curtail');
    expect(loadPrices).toHaveBeenCalledWith('LZ_NORTH', 2025);
    // 3 h + 1.5 h curtailed, 2 events, longest 3 h, energy short (100 - 25) x 4.5 h = 337.5 MWh
    expect(text('tile-hours')).toContain('5 in 2025'); // 4.5 h, shown to the hour
    expect(text('tile-events')).toContain('2');
    expect(text('tile-longest')).toContain('3.0');
    expect(text('tile-short')).toContain('338');
    // 95% of two events needs the 3 h one: 75 MW x 3 h = 225 MWh beats backup 4 h x 0.5 x 100 MW = 200 MWh
    expect(text('tile-power')).toContain('75');
    expect(text('tile-energy')).toContain('225');
    expect(text('tile-cost')).toContain(`$${Math.round((225 * 1000 * LL_COSTS.battery.lowUsdPerKwh) / 1_000_000)}M`);
    expect(text('ll-frame')).toContain('A battery bridges hours, not months');
    expect(text('ll-frame')).not.toContain('{');
  });

  it('shows what the battery earns at every reserve floor and counts 4CP charges avoided', async () => {
    open();
    const table = await screen.findByTestId('earn-table', undefined, { timeout: 4000 });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(1 + RESERVE_FLOORS.length));
    const rows = within(table).getAllByRole('row').slice(1).map((r) => r.textContent!);
    expect(rows[0]).toContain('0%');
    // floor 0: $60/kW-yr x 75,000 kW = $4.5M energy, plus 4CP: 50 MW held x 1000 x $17.14 = $0.857M => $5.4M
    expect(rows[0]).toContain('$5.4M');
    expect(runYear).toHaveBeenCalledTimes(RESERVE_FLOORS.length);
    expect(runYear.mock.calls[0][1].mustServe.mw).toBe(75);
    expect(runYear.mock.calls[0][1].mustServe.windows).toHaveLength(2);
  });

  it('names the cheapest option from the verdict and puts the wait on the same yearly scale', async () => {
    open();
    const v = await screen.findByTestId('verdict', undefined, { timeout: 4000 });
    expect(['battery', 'generators', 'wait']).toContain(v.getAttribute('data-cheapest'));
    expect(text('verdict-headline')).toMatch(/cheapest|Waiting/);
    expect(within(v).getByTestId('bar-wait').textContent).toContain('per MW a year');
    expect(text('verdict-bridge')).toContain('bridges hours, not months');
  });

  it('puts every input in the address as it changes', async () => {
    open();
    await screen.findByTestId('tiles-curtail');
    fireEvent.change(within(screen.getByTestId('ll-lmw')).queryByRole('textbox') ?? screen.getByTestId('ll-lmw'), { target: { value: '200' } });
    await waitFor(() => expect(window.location.hash).toContain('lmw=200'));
    fireEvent.click(screen.getByTestId('ll-rf-50'));
    expect(window.location.hash).toContain('rf=50');
    expect(window.location.hash).toContain('loc=COYOTE_ESS1');
    fireEvent.click(screen.getByTestId('ll-as'));
    expect(window.location.hash).toContain('as=1');
  });

  it('lists every rule with its source in the collapsed rules box', async () => {
    open();
    const box = await screen.findByTestId('rules-box');
    expect(box.hasAttribute('open')).toBe(false);
    expect(within(box).getByTestId('rule-sb6Threshold').querySelector('a')?.getAttribute('href')).toContain('capitol.texas.gov');
    expect(within(box).getByTestId('rule-battery').textContent).toContain('assumption');
  });

  it('says so when nothing reaches the trigger, and when there is nothing to cover', async () => {
    window.location.hash = '#/battery/large-load?loc=COYOTE_ESS1&trig=p9000&year=2025';
    open();
    expect(await screen.findByTestId('strip-none')).toBeTruthy();
    cleanup();
    window.location.hash = '#/battery/large-load?loc=COYOTE_ESS1&lmw=100&fmw=100&bh=0&year=2025';
    open();
    expect(await screen.findByTestId('ll-nothing')).toBeTruthy();
  });
});

describe('the year strip', () => {
  it('steps through events with the slider and reports whether the battery covers each', async () => {
    window.location.hash = '#/battery/large-load?loc=COYOTE_ESS1&trig=p500&year=2025&bh=0';
    open();
    const scrub = await screen.findByTestId('strip-scrub');
    expect(text('strip-readout')).toContain('Event 1 of 2');
    fireEvent.change(scrub, { target: { value: '1' } });
    expect(text('strip-readout')).toContain('Event 2 of 2');
    expect(text('strip-readout')).toMatch(/covers it and ends at \d+% charge/);
    expect(text('strip-covered')).toContain('covers all 2 events');
    expect(text('gauge-soc')).toMatch(/%$/);
  });

  it('shows an event the battery cannot cover in the down colour', async () => {
    window.location.hash = '#/battery/large-load?loc=COYOTE_ESS1&trig=p500&year=2025&bh=0&cov=0.5';
    open();
    const scrub = await screen.findByTestId('strip-scrub');
    fireEvent.change(scrub, { target: { value: '0' } });
    expect(text('strip-readout')).toContain('runs out');
    expect(screen.getByTestId('strip-readout').hasAttribute('data-short')).toBe(true);
    expect(text('strip-covered')).toContain('1 outlast it');
    expect(document.querySelector('[data-short]')).toBeTruthy();
  });

  it('under reduced motion has a slider and no play button', async () => {
    reduced = true;
    open();
    await screen.findByTestId('strip-scrub');
    expect(screen.queryByTestId('strip-play')).toBeNull();
  });
});

describe('useEventPlayer', () => {
  it('walks the events at the speed chosen and stops after the last one', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useEventPlayer(3, false));
    const ms = SPEEDS.find((s) => s.id === result.current.speed)!.ms;
    expect(result.current.index).toBe(0);
    act(() => result.current.toggle());
    expect(result.current.playing).toBe(true);
    expect(result.current.phase).toBe('start');
    act(() => { vi.advanceTimersByTime(ms); });
    expect(result.current.index).toBe(1);
    act(() => { vi.advanceTimersByTime(ms * 2); });
    expect(result.current.index).toBe(2);
    expect(result.current.playing).toBe(true); // the last event gets its time on screen
    act(() => { vi.advanceTimersByTime(ms); });
    expect(result.current.playing).toBe(false);
    expect(result.current.phase).toBe('end');
  });

  it('plays again from the first event after the last, and does not move under reduced motion', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useEventPlayer(2, false));
    act(() => result.current.setIndex(1));
    act(() => result.current.toggle());
    expect(result.current.index).toBe(0);
    const still = renderHook(() => useEventPlayer(2, true));
    act(() => still.result.current.toggle());
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(still.result.current.index).toBe(0);
  });
});
