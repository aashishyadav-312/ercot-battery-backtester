// @vitest-environment jsdom
// The what-if lab, compare, my prices and saved scenarios as they sit in Studio (v6 Step 8). The solver pool is mocked: these tests
// are about what Studio asks it and how it draws the answers.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { StudioView } from '../studio/StudioView';
import { buildCoverage } from '../studio/model';
import type { PriceIndex } from '../../data/loader';
import type { IndexRun, NodeSelection, NodesFile, Run } from '../../data/types';
import type { RunState } from '../solve';
import { loadPrices, resetPricesForTests } from '../prices';
import { setOwnPrices } from '../prices/own';
import { SAVED_KEY } from './saved';

type Impl = (params: { location: string; durationH: number } | null, whatIf?: { spreadScale: number; dropTopDays: number }) => RunState;
const impl: { current: Impl } = { current: () => ({ status: 'idle', progress: 0 }) };
const useRunMock = vi.fn((p: unknown, w?: unknown) => impl.current(p as never, w as never));
vi.mock('../solve', () => ({ useRun: (p: unknown, w?: unknown) => useRunMock(p, w) }));

vi.mock('../../components/Chart', async (orig) => ({
  ...(await orig<typeof import('../../components/Chart')>()),
  Chart: ({ label }: { label: string }) => <div data-testid={`chart-${label.split('.')[0]}`} />,
}));
vi.mock('../../components/cards', () => ({
  CumulativeCard: () => <div data-testid="cumulative" />,
  HeatmapCard: () => <div />, TypicalDayCard: () => <div />, CapturePricesCard: () => <div />, NodeHubCard: () => <div />,
}));
vi.mock('../../components/realism', () => ({ RealismKpis: () => <div />, MonthlyRealismCard: () => <div /> }));
vi.mock('../../v4/StackNote', async (orig) => ({ ...(await orig<typeof import('../../v4/StackNote')>()), StackNote: () => <div /> }));
vi.mock('../../v4/useStack', () => ({ useStackSet: () => ({ set: null, loading: false }) }));
vi.mock('../scenario/catalog', async (orig) => ({ ...(await orig<typeof import('../scenario/catalog')>()), useCatalog: () => [
  { code: 'HB_HOUSTON', kind: 'hub', years: [2025], builtIn: true },
  { code: 'HB_WEST', kind: 'hub', years: [2025], builtIn: true },
  { code: 'KEECHI_U1', kind: 'node', zone: 'LZ_SOUTH', years: [2025], builtIn: false },
] }));

afterEach(cleanup);
beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Element.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => {
  history.replaceState(null, '', '#/battery');
  impl.current = () => ({ status: 'idle', progress: 0 });
  useRunMock.mockClear();
  window.localStorage.clear();
  setOwnPrices(null);
  resetPricesForTests();
});

const RESULTS = resolve(process.cwd(), '../results');
const read = <T,>(f: string): T => JSON.parse(readFileSync(resolve(RESULTS, f), 'utf8'));
const INDEX = read<{ runs: IndexRun[] }>('index.json').runs;
const NODES = read<NodeSelection>('node_selection.json');
const ALL_NODES = read<NodesFile>('nodes_2025_2h.json');
const COVERAGE = buildCoverage(read<PriceIndex>('prices/index.json'), {
  format: 'EBP1', generated: '2026-12-01',
  years: { '2025': { through: '2025-12-31', count: 1, bytes: 1, locations: [{ code: 'KEECHI_U1', kind: 'node', zone: 'LZ_SOUTH', bytes: 1 }] } },
});
const RUN = read<Run>(INDEX.find((r) => r.location === 'HB_HOUSTON' && r.year === 2025 && r.duration_h === 2 && r.deg_cost_per_mwh === 10)!.file);

/** A copy of the run with every per-kW revenue figure multiplied by k. */
function scaled(run: Run, k: number): Run {
  const m = run.metrics;
  return {
    ...run,
    metrics: {
      ...m,
      revenue_per_kw_year: m.revenue_per_kw_year * k, revenue_per_kw_period: m.revenue_per_kw_period * k,
      da_rt_revenue_per_kw_year: m.da_rt_revenue_per_kw_year == null ? undefined : m.da_rt_revenue_per_kw_year * k,
      da_rt_revenue_per_kw_period: m.da_rt_revenue_per_kw_period == null ? undefined : m.da_rt_revenue_per_kw_period * k,
    },
    daily: { ...run.daily, revenue: run.daily.revenue.map((v) => v * k) },
  };
}
const done = (run: Run): RunState => ({ status: 'done', progress: 1, result: { run } as never, ms: 10 });

function view(hash: string) {
  history.replaceState(null, '', hash);
  render(
    <MantineProvider env="test">
      <StudioView index={INDEX} nodes={NODES} coverage={COVERAGE} loadRun={async (f) => read<Run>(f)} loadAllNodes={async () => ALL_NODES} />
    </MantineProvider>,
  );
}
const text = (id: string) => screen.getByTestId(id).textContent;
const query = () => new URLSearchParams(window.location.hash.split('?')[1]);
const input = (id: string) => screen.getByTestId(id) as HTMLInputElement;
const calls = () => useRunMock.mock.calls.filter(([p]) => p !== null) as [{ location: string; durationH: number }, { spreadScale: number; dropTopDays: number }][];

describe('what if', () => {
  it('reads ws and wd from the address and gives them to the run, with the base run beside it', () => {
    impl.current = (_p, w) => done(w && (w.spreadScale !== 1 || w.dropTopDays !== 0) ? scaled(RUN, 0.5) : RUN);
    view('#/battery?loc=KEECHI_U1&year=2025&ws=70&wd=5');
    const c = calls();
    expect(c.some(([, w]) => w.spreadScale === 0.7 && w.dropTopDays === 5)).toBe(true);
    expect(c.some(([, w]) => w.spreadScale === 1 && w.dropTopDays === 0)).toBe(true); // the base run
    expect(input('whatif-spread').value).toContain('70');
    expect(input('whatif-drop').value).toContain('5');
    expect(screen.getByTestId('whatif-banner').textContent).toContain('What-if on past prices, not a forecast.');
  });

  it('writes the controls to the address and removes them on Reset', async () => {
    view('#/battery?loc=KEECHI_U1&year=2025');
    expect(screen.queryByTestId('whatif-banner')).toBeNull();
    expect(calls().every(([, w]) => w.spreadScale === 1 && w.dropTopDays === 0)).toBe(true);
    fireEvent.change(screen.getByTestId('whatif-spread-slider'), { target: { value: '60' } });
    fireEvent.change(screen.getByTestId('whatif-drop-slider'), { target: { value: '12' } });
    await waitFor(() => expect(query().get('ws')).toBe('60'));
    expect(query().get('wd')).toBe('12');
    expect(query().get('loc')).toBe('KEECHI_U1');
    expect(screen.getByTestId('whatif-banner')).toBeTruthy();
    fireEvent.click(screen.getByTestId('whatif-reset'));
    await waitFor(() => expect(query().has('ws')).toBe(false));
    expect(query().has('wd')).toBe(false);
    expect(screen.queryByTestId('whatif-banner')).toBeNull();
  });

  it('keeps ws and wd inside their limits', () => {
    view('#/battery?loc=KEECHI_U1&year=2025&ws=500&wd=99');
    expect(calls().some(([, w]) => w.spreadScale === 1.5 && w.dropTopDays === 30)).toBe(true);
  });

  it('puts a chip on each tile with the change from the base', async () => {
    impl.current = (_p, w) => done(w && w.spreadScale !== 1 ? scaled(RUN, 0.5) : RUN);
    view('#/battery?loc=KEECHI_U1&year=2025&ws=70');
    await waitFor(() => screen.getByTestId('chip-pf'));
    expect(text('chip-pf')).toBe('-50% vs base');
    expect(text('chip-da')).toBe('-50% vs base');
    expect(text('chip-cycles')).toBe('same as base');
  });

  it('shows no chip while the base run is still on its way', () => {
    impl.current = (_p, w) => (w && w.spreadScale === 1 ? { status: 'loading', progress: 0.2 } : done(scaled(RUN, 0.5)));
    view('#/battery?loc=KEECHI_U1&year=2025&ws=70');
    expect(screen.queryByTestId('chip-pf')).toBeNull();
    expect(screen.getByTestId('total-pf')).toBeTruthy();
  });

  it('draws the base next to the what-if on the monthly and cumulative charts', async () => {
    impl.current = (_p, w) => done(w && w.dropTopDays ? scaled(RUN, 0.7) : RUN);
    view('#/battery?loc=KEECHI_U1&year=2025&wd=10');
    await waitFor(() => screen.getByTestId('chart-Cumulative revenue, what-if and base'));
    expect(screen.queryByTestId('cumulative')).toBeNull();
    expect(screen.getByTestId('chart-Revenue by month')).toBeTruthy();
  });
});

describe('compare', () => {
  it('has one column for the main scenario and one for each cmp entry, with the shared inputs', () => {
    impl.current = (p) => done(scaled(RUN, p?.location === 'HB_WEST' ? 1.2 : p?.location === 'KEECHI_U1' ? 0.8 : 1));
    view('#/battery?loc=HB_HOUSTON&year=2025&deg=10&cmp=HB_WEST:2025:2,KEECHI_U1:2025:4&ws=80');
    const head = within(screen.getByTestId('compare-table')).getAllByRole('columnheader');
    expect(head).toHaveLength(1 + 3); // the figure column, then main and the two others
    expect(screen.getByTestId('compare-col-0').textContent).toContain('Main scenario');
    expect(screen.getByTestId('compare-col-1').textContent).toContain('2 h');
    expect(screen.getByTestId('compare-col-2').textContent).toContain('4 h');
    const west = calls().find(([p]) => p.location === 'HB_WEST')!;
    expect(west[0]).toMatchObject({ durationH: 2, degCost: 10, startDate: '2025-01-01', endDate: '2025-12-31' });
    expect(west[1]).toEqual({ spreadScale: 0.8, dropTopDays: 0 });
    expect(calls().find(([p]) => p.location === 'KEECHI_U1')![0].durationH).toBe(4);
    // the rows
    const pf = within(screen.getByTestId('compare-table')).getAllByRole('row').map((r) => r.textContent);
    expect(pf).toHaveLength(1 + 6 + 1); // header, six figures, days covered
    expect(screen.getByTestId('cmp-pf-HB_WEST:2025:2').textContent).not.toBe(screen.getByTestId('cmp-pf-main').textContent);
  });

  it('adds the current scenario, up to three, without duplicates', async () => {
    view('#/battery?loc=HB_HOUSTON&year=2025');
    const add = () => screen.getByTestId('add-compare') as HTMLButtonElement;
    expect(screen.queryByTestId('compare-table')).toBeNull();
    fireEvent.click(add());
    await waitFor(() => expect(query().get('cmp')).toBe('HB_HOUSTON:2025:2'));
    expect(add().disabled).toBe(true); // same scenario twice
    expect(text('cmp-why')).toContain('already');
    fireEvent.click(screen.getByTestId('dur-4'));
    fireEvent.click(add());
    fireEvent.click(screen.getByTestId('dur-1'));
    fireEvent.click(add());
    await waitFor(() => expect(query().get('cmp')).toBe('HB_HOUSTON:2025:2,HB_HOUSTON:2025:4,HB_HOUSTON:2025:1'));
    fireEvent.change(input('duration'), { target: { value: '3' } });
    await waitFor(() => expect(add().disabled).toBe(true));
    expect(text('cmp-why')).toContain('holds 3');
  });

  it('removes one, and makes another the main scenario while the old main takes its place', async () => {
    view('#/battery?loc=HB_HOUSTON&year=2025&cmp=HB_WEST:2025:2,KEECHI_U1:2025:4');
    fireEvent.click(screen.getByTestId('make-main-1'));
    await waitFor(() => expect(query().get('loc')).toBe('KEECHI_U1'));
    expect(query().get('dur')).toBe('4');
    expect(query().get('cmp')).toBe('HB_WEST:2025:2,HB_HOUSTON:2025:2');
    fireEvent.click(screen.getByTestId('remove-0'));
    await waitFor(() => expect(query().get('cmp')).toBe('HB_HOUSTON:2025:2'));
    fireEvent.click(screen.getByTestId('remove-0'));
    await waitFor(() => expect(query().has('cmp')).toBe(false));
    expect(screen.queryByTestId('compare-table')).toBeNull();
  });

  it('says so when a scenario has no prices', () => {
    view('#/battery?loc=HB_HOUSTON&year=2025&cmp=NOWHERE_X:2025:2');
    expect(screen.getByRole('alert').textContent).toContain('No prices for NOWHERE_X in 2025');
  });
});

describe('my prices', () => {
  const csv = (n: number) => 'price_usd_per_mwh\n' + Array.from({ length: n }, (_, i) => String(20 + (i % 24))).join('\n');
  const upload = async (body: string) => {
    const file = new File([body], 'mine.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', { value: async () => body });
    await act(async () => { fireEvent.change(screen.getByTestId('own-file'), { target: { files: [file] } }); });
  };

  it('runs an upload as My prices and keeps the file out of the address', async () => {
    view('#/battery?loc=HB_HOUSTON&year=2025');
    await upload(csv(8760));
    await waitFor(() => expect(query().get('loc')).toBe('MY_PRICES'));
    expect(query().get('from')).toBe('2025-01-01');
    expect(window.location.href).not.toContain('20,21');
    const c = calls().filter(([p]) => p.location.startsWith('MY_PRICES'));
    expect(c.length).toBeGreaterThan(0);
    expect(c.at(-1)![0].location).toMatch(/^MY_PRICES~\d+$/); // the revision keeps a second upload from reusing the first one's results
    expect(text('own-info')).toContain('8,760 hourly rows read as 2025');
    expect(await loadPrices(c.at(-1)![0].location, 2025)).toMatchObject({ header: { year: 2025, location: 'MY_PRICES' } });
    expect(text('own-prices')).toContain('not in the address');
  });

  it('gives a clear error for a wrong row count and for a value that is not a number, and changes nothing', async () => {
    view('#/battery?loc=HB_HOUSTON&year=2025');
    await upload(csv(500));
    expect(text('own-error')).toContain('Found 500 price rows');
    await upload('x\n' + Array.from({ length: 8760 }, (_, i) => (i === 7 ? 'oops' : '5')).join('\n'));
    expect(text('own-error')).toContain('Row 9 is not a number: "oops"');
    expect(query().get('loc')).toBe('HB_HOUSTON');
  });

  it('is kept out of the comparison, and Clear returns to the default place', async () => {
    view('#/battery?loc=HB_HOUSTON&year=2025');
    await upload(csv(35040));
    await waitFor(() => expect((screen.getByTestId('add-compare') as HTMLButtonElement).disabled).toBe(true));
    expect(text('cmp-why')).toContain('My prices');
    fireEvent.click(screen.getByTestId('own-clear'));
    await waitFor(() => expect(query().get('loc')).toBe('HB_HOUSTON'));
  });
});

describe('saved scenarios', () => {
  it('saves the address under an automatic name, lists it, reloads it and deletes it', async () => {
    view('#/battery?loc=HB_WEST&year=2025&dur=4&ws=90');
    fireEvent.click(screen.getByTestId('save-scenario'));
    expect(JSON.parse(window.localStorage.getItem(SAVED_KEY)!)).toHaveLength(1);
    expect(screen.getByTestId('saved-menu').textContent).toContain('Saved (1)');
    // change the page, then load the saved one back
    fireEvent.click(screen.getByTestId('whatif-reset'));
    await waitFor(() => expect(query().has('ws')).toBe(false));
    fireEvent.click(screen.getByTestId('saved-menu'));
    expect(screen.getByTestId('saved-load').textContent).toContain('2025 · 4 h · spreads 90%');
    await act(async () => { fireEvent.click(screen.getByTestId('saved-load')); });
    await waitFor(() => expect(query().get('ws')).toBe('90'));
    expect(query().get('dur')).toBe('4');
    fireEvent.click(screen.getByTestId('saved-menu'));
    fireEvent.click(screen.getByTestId('saved-delete'));
    expect(JSON.parse(window.localStorage.getItem(SAVED_KEY)!)).toHaveLength(0);
  });

  it('keeps 20 and no more', () => {
    view('#/battery?loc=HB_WEST&year=2025');
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `x${i}`, name: `n${i}`, query: `loc=A&dur=${i}`, savedAt: '2026-01-01T00:00:00Z' }));
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(many));
    cleanup();
    view('#/battery?loc=HB_WEST&year=2025');
    fireEvent.click(screen.getByTestId('save-scenario'));
    const list = JSON.parse(window.localStorage.getItem(SAVED_KEY)!);
    expect(list).toHaveLength(20);
    expect(list[0].query).toContain('HB_WEST');
    expect(list.some((s: { id: string }) => s.id === 'x19')).toBe(false);
  });
});
