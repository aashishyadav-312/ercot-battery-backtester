// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRow } from '../../custom/runner';
import type { DayDetail, RunState } from '../solve';

const STEP = 900_000;
const T0 = Date.UTC(2025, 2, 4, 6, 0);

function fakeDay(date: string): DayDetail {
  const chargeMw = [0, 50, 50, 0, 0, 0, 0, 0];
  const dischargeMw = [0, 0, 0, 0, 0, 50, 50, 0];
  const rt = [20, 10, 12, 30, 40, 100, 90, 50];
  const soc = [0, 12, 24, 24, 24, 12, 0, 0];
  const intervals = rt.map((p, i) => ({
    t: T0 + i * STEP, rt: p, da: 15, chargeMw: chargeMw[i], dischargeMw: dischargeMw[i], socMwh: soc[i],
    revenue: (p * (dischargeMw[i] - chargeMw[i]) - 2 * dischargeMw[i]) * 0.25,
  }));
  const plan = intervals.map(() => ({ chargeMw: 0, dischargeMw: 0, socMwh: 0, revenue: 1 }));
  return { date, intervals, plan, totals: { pf: intervals.reduce((s, x) => s + x.revenue, 0), plan: 8, cycles: 0.5 }, socStartMwh: 0 };
}

const row = (date: string, revenue: number, daRtRevenue: number | null) => ({ date, revenue, daRtRevenue }) as DayRow;
const DAYS = [row('2025-01-01', 100, 80), row('2025-01-02', 900, null), row('2025-01-03', 300, 250), row('2025-01-05', 50, 10)];

const state: { run: RunState } = { run: { status: 'done', progress: 1, result: { days: DAYS } as never } };
const runDay = vi.fn((_p: unknown, date: string, ..._rest: unknown[]) => Promise.resolve(fakeDay(date)));

vi.mock('../solve', async (orig) => ({
  ...(await orig<typeof import('../solve')>()),
  useRun: () => state.run,
  runDay: (p: unknown, date: string, w: unknown, o: unknown) => runDay(p, date, w, o),
}));
vi.mock('../scenario/catalog', () => ({ useCatalog: () => null }));
vi.mock('../../components/Chart', () => ({ Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));
import DayPage from './DayPage';

let reduced = false;
beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: reduced && q.includes('reduce'), media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => {
  reduced = false;
  runDay.mockClear();
  state.run = { status: 'done', progress: 1, result: { days: DAYS } as never };
  window.location.hash = '#/battery/day?loc=HB_WEST&year=2025&dur=2&date=2025-01-03';
});
afterEach(cleanup);

const mount = () => render(<MantineProvider env="test"><DayPage /></MantineProvider>);
const hash = () => new URLSearchParams(window.location.hash.split('?')[1]);

describe('Day replay page', () => {
  it('asks runDay for the date in the address, with the address scenario', async () => {
    mount();
    await waitFor(() => expect(runDay).toHaveBeenCalled());
    const [params, date] = runDay.mock.calls[0] as unknown as [{ location: string; durationH: number; startDate: string }, string];
    expect(date).toBe('2025-01-03');
    expect(params).toMatchObject({ location: 'HB_WEST', durationH: 2, startDate: '2025-01-01' });
    expect(await screen.findByTestId('day-summary')).toBeTruthy();
  });

  it('builds the one-line summary and the readout from the result', async () => {
    mount();
    const summary = await screen.findByTestId('day-summary');
    const total = fakeDay('2025-01-03').totals.pf;
    expect(summary.textContent).toContain('charges 12:15 AM to 12:45 AM');
    expect(summary.textContent).toContain('discharges 1:15 AM to 1:45 AM');
    expect(summary.textContent).toContain(`$${Math.round(total).toLocaleString('en-US')}`);
    const readout = screen.getByTestId('day-readout');
    expect(readout.textContent).toContain('At 12:00 AM');
    fireEvent.change(screen.getByRole('slider', { name: 'Time of day' }), { target: { value: '5' } });
    expect(screen.getByTestId('day-readout').textContent).toContain('At 1:15 AM');
    expect(screen.getByTestId('day-readout').textContent).toContain('$100.00');
    expect(screen.getByTestId('day-readout').textContent).toContain('12.0 MWh');
  });

  it('marks the open day in the year strip', async () => {
    mount();
    await screen.findByTestId('day-summary');
    const open = document.querySelectorAll('button[data-date][aria-current="date"]');
    expect(open).toHaveLength(1);
    expect(open[0].getAttribute('data-date')).toBe('2025-01-03');
    expect(document.querySelectorAll('button[data-date]')).toHaveLength(365);
    // Days without a result in this fake run are dashed and cannot be opened.
    expect(document.querySelector('button[data-date="2025-01-04"]')?.hasAttribute('disabled')).toBe(true);
  });

  it('opens a day when its strip cell is clicked', async () => {
    mount();
    await screen.findByTestId('day-summary');
    fireEvent.click(document.querySelector('button[data-date="2025-01-02"]')!);
    expect(hash().get('date')).toBe('2025-01-02');
    expect(hash().get('loc')).toBe('HB_WEST');
    await waitFor(() => expect(runDay.mock.calls.at(-1)?.[1]).toBe('2025-01-02'));
  });

  it('lists the ten best days as links, best first', async () => {
    mount();
    await screen.findByTestId('day-summary');
    const links = screen.getAllByRole('link').filter((a) => a.closest('nav[aria-label="Best days"]'));
    expect(links.map((a) => new URLSearchParams(a.getAttribute('href')!.split('?')[1]).get('date'))).toEqual(['2025-01-02', '2025-01-03', '2025-01-01', '2025-01-05']);
  });

  it('Previous and Next change the address, jumping over a day with no prices', async () => {
    mount();
    await screen.findByTestId('day-summary');
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    expect(hash().get('date')).toBe('2025-01-05');
    await waitFor(() => expect(runDay.mock.calls.at(-1)?.[1]).toBe('2025-01-05'));
    expect(screen.getByRole('button', { name: 'Next day' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(hash().get('date')).toBe('2025-01-03');
    await waitFor(() => expect(runDay.mock.calls.at(-1)?.[1]).toBe('2025-01-03'));
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(hash().get('date')).toBe('2025-01-02');
  });

  it('opens the best day of the year when the address has no date', async () => {
    window.location.hash = '#/battery/day?loc=HB_WEST&year=2025';
    mount();
    await waitFor(() => expect(hash().get('date')).toBe('2025-01-02'));
    expect(hash().get('loc')).toBe('HB_WEST');
    await waitFor(() => expect(runDay.mock.calls.at(-1)?.[1]).toBe('2025-01-02'));
  });

  it('shows the strip while the year is still solving, and waits for it before choosing a best day', async () => {
    window.location.hash = '#/battery/day?loc=HB_WEST&year=2025';
    state.run = { status: 'partial', progress: 0.3, result: { days: DAYS.slice(0, 2) } as never };
    mount();
    expect(document.querySelectorAll('button[data-date]:not([disabled])')).toHaveLength(2);
    expect(screen.getByRole('status').textContent).toContain('30%');
    expect(runDay).not.toHaveBeenCalled();
    expect(hash().get('date')).toBeNull();
  });

  it('switches to the day-ahead plan through the address and shows both totals', async () => {
    mount();
    await screen.findByTestId('day-summary');
    const total = fakeDay('2025-01-03').totals;
    const table = screen.getByRole('table');
    expect(table.textContent).toContain(`$${Math.round(total.pf).toLocaleString('en-US')}`);
    expect(table.textContent).toContain('$8');
    expect(table.textContent).toContain(`−$${Math.round(total.pf - 8).toLocaleString('en-US')}`);
    fireEvent.click(screen.getByLabelText('Day-ahead plan'));
    expect(hash().get('strat')).toBe('da');
    expect(hash().get('date')).toBe('2025-01-03');
    await waitFor(() => expect(screen.getByTestId('day-summary').textContent).toContain('Following the day-ahead plan'));
  });

  it('has a play button, and none when the visitor asks for reduced motion', async () => {
    mount();
    await screen.findByTestId('day-summary');
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
    cleanup();
    reduced = true;
    mount();
    await screen.findByTestId('day-summary');
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    expect(screen.getByRole('slider', { name: 'Time of day' })).toBeTruthy();
  });

  it('plays the cursor across the day', async () => {
    const frames: ((now: number) => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const perf = vi.spyOn(performance, 'now').mockReturnValue(0);
    try {
      mount();
      await screen.findByTestId('day-summary');
      fireEvent.click(screen.getByRole('button', { name: 'Play' }));
      expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
      await act(async () => { frames.shift()!(5_000); });
      // Eight intervals in the fake day: half way through ten seconds is interval 4.
      expect((screen.getByRole('slider', { name: 'Time of day' }) as HTMLInputElement).value).toBe('4');
      await act(async () => { frames.shift()!(11_000); });
      expect((screen.getByRole('slider', { name: 'Time of day' }) as HTMLInputElement).value).toBe('7');
      expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
    } finally {
      perf.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('links to the year in Battery and to Prices, carrying the scenario', async () => {
    mount();
    await screen.findByTestId('day-summary');
    const studio = screen.getByRole('link', { name: 'Open the year in Battery' }).getAttribute('href')!;
    const prices = screen.getByRole('link', { name: 'Prices for this location' }).getAttribute('href')!;
    expect(studio.startsWith('#/battery?')).toBe(true);
    expect(prices.startsWith('#/market?')).toBe(true);
    expect(new URLSearchParams(studio.split('?')[1]).get('loc')).toBe('HB_WEST');
    expect(new URLSearchParams(prices.split('?')[1]).get('loc')).toBe('HB_WEST');
  });

  it('says plainly when a day cannot be replayed', async () => {
    runDay.mockImplementationOnce(() => Promise.reject(new Error('No prices for 2025-01-03')));
    mount();
    expect(await screen.findByText(/No prices for 2025-01-03/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the best day instead.' })).toBeTruthy();
  });
});
