// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { StudioView } from './StudioView';
import { buildCoverage } from './model';
import { MONTHS, num, usd } from '../../data/format';
import { money } from '../../data/studio';
import type { PriceIndex } from '../../data/loader';
import type { IndexRun, NodeSelection, NodesFile, Run } from '../../data/types';
import { parseForm } from '../../custom/params';
import { retiredIn } from '../../copy/retired';
import type { RunState } from '../solve';

// The solver pool is mocked: these tests are about what Studio asks it and how it draws the answers.
const state: { current: RunState } = { current: { status: 'idle', progress: 0 } };
const useRunMock = vi.fn((_params: unknown, _whatIf?: unknown) => state.current);
vi.mock('../solve', () => ({ useRun: (p: unknown, w?: unknown) => useRunMock(p, w) }));

// The charts and the cards that existed before are other files' business; their props are what Studio decides.
vi.mock('../../components/Chart', () => ({
  Chart: ({ label, onClick }: { label: string; onClick?: (p: unknown) => void }) => (
    <button type="button" data-testid={`chart-${label.split('.')[0]}`} onClick={() => onClick?.({ data: { date: '2025-07-04' } })} />
  ),
}));
vi.mock('../../components/cards', () => ({
  CumulativeCard: () => <div data-testid="cumulative" />,
  HeatmapCard: () => <div data-testid="heatmap" />,
  TypicalDayCard: () => <div data-testid="typical" />,
  CapturePricesCard: () => <div data-testid="capture" />,
  NodeHubCard: ({ sel }: { sel: { location: string } }) => <div data-testid="nodehub">{sel.location}</div>,
}));
vi.mock('../../components/realism', () => ({ RealismKpis: () => <div data-testid="realism-kpis" />, MonthlyRealismCard: () => <div data-testid="realism-monthly" /> }));
vi.mock('../../v4/StackNote', async (orig) => ({ ...(await orig<typeof import('../../v4/StackNote')>()), StackNote: () => <div data-testid="stack-note" /> }));
const stackSet = { current: null as unknown };
vi.mock('../../v4/useStack', () => ({ useStackSet: () => ({ set: stackSet.current, loading: false }) }));
vi.mock('../scenario/catalog', async (orig) => ({ ...(await orig<typeof import('../scenario/catalog')>()), useCatalog: () => [
  { code: 'HB_HOUSTON', kind: 'hub', years: [2025], builtIn: true },
  { code: 'KEECHI_U1', kind: 'node', zone: 'LZ_SOUTH', years: [2025], builtIn: false },
] }));

afterEach(cleanup);
beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Element.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => {
  history.replaceState(null, '', '#/studio');
  state.current = { status: 'idle', progress: 0 };
  stackSet.current = null;
  useRunMock.mockClear();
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
const row = (loc: string, year: number, h: number, deg: number) => INDEX.find((r) => r.location === loc && r.year === year && r.duration_h === h && r.deg_cost_per_mwh === deg)!;
const PRESET = row('HB_HOUSTON', 2025, 2, 10);
const RUN = read<Run>(PRESET.file);

function view(hash = '#/studio') {
  history.replaceState(null, '', hash);
  const loadRun = vi.fn(async (f: string) => read<Run>(f));
  const loadAllNodes = vi.fn(async () => ALL_NODES);
  render(<MantineProvider env="test"><StudioView index={INDEX} nodes={NODES} coverage={COVERAGE} loadRun={loadRun} loadAllNodes={loadAllNodes} /></MantineProvider>);
  return { loadRun };
}
const text = (id: string) => screen.getByTestId(id).textContent;
const input = (id: string) => screen.getByTestId(id) as HTMLInputElement;
const query = () => new URLSearchParams(window.location.hash.split('?')[1]);

describe('a preset loads without the pool', () => {
  it('shows the precomputed result with every figure from its file and never asks the pool to run', async () => {
    const { loadRun } = view();
    await waitFor(() => expect(text('summary-source')).toBe(`Precomputed · ${num(RUN.meta.days_solved)} days · results/${PRESET.file}`));
    expect(loadRun).toHaveBeenCalledWith(PRESET.file);
    expect(useRunMock.mock.calls.every(([p]) => p === null)).toBe(true);
    expect(text('total-pf')).toBe(money(RUN.metrics.revenue_per_kw_period * 100_000));
    expect(text('op-cycles')).toBe(num(RUN.metrics.cycles_per_year, 0));
    expect(screen.queryByTestId('progress')).toBeNull();
    expect(screen.getByTestId('preset-note').textContent).toContain('match a precomputed run');
  });

  it('power scales the dollar totals without a new run', async () => {
    const { loadRun } = view();
    await waitFor(() => screen.getByTestId('total-pf'));
    fireEvent.change(input('power'), { target: { value: '250' } });
    await waitFor(() => expect(text('total-pf')).toBe(money(RUN.metrics.revenue_per_kw_period * 250_000)));
    expect(loadRun).toHaveBeenCalledTimes(1);
    expect(useRunMock.mock.calls.every(([p]) => p === null)).toBe(true);
  });
});

describe('a location without a preset runs on the pool', () => {
  it('asks for the node at the solver power, fills in from a partial result, then shows the final one', async () => {
    state.current = { status: 'partial', progress: 0.4, result: { run: RUN } as never };
    const { loadRun } = view('#/studio?loc=KEECHI_U1&year=2025');
    expect(loadRun).not.toHaveBeenCalled();
    const call = useRunMock.mock.calls.find(([p]) => p !== null)!;
    expect(call[0]).toMatchObject({ location: 'KEECHI_U1', startDate: '2025-01-01', endDate: '2025-12-31', powerMw: 100, durationH: 2, rte: 0.85, degCost: 10, soc0Frac: 0 });
    // partial: charts are there and not dimmed, with a thin progress line
    expect(screen.getByTestId('results').hasAttribute('data-stale')).toBe(false);
    expect(within(screen.getByTestId('progress')).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
    expect(screen.getByTestId('total-pf')).toBeTruthy();
    expect(screen.queryByTestId('summary-source')?.textContent).toContain('Solved in your browser');
    // final
    state.current = { status: 'done', progress: 1, result: { run: RUN } as never, ms: 1200 };
    cleanup();
    view('#/studio?loc=KEECHI_U1&year=2025');
    expect(screen.queryByTestId('progress')).toBeNull();
    expect(text('summary-source')).toMatch(new RegExp(`^Solved in your browser · ${num(RUN.meta.days_solved)} days in 1\\.2 s`));
  });

  it('keeps the last result on screen, dimmed, while a new run is in progress', async () => {
    view();
    await waitFor(() => screen.getByTestId('total-pf'));
    state.current = { status: 'loading', progress: 0.1 };
    fireEvent.click(screen.getByTestId('example-quick')); // 1 hour, no degradation cost: not a preset at 2025... it is a different run
    fireEvent.change(input('rte'), { target: { value: '90' } });
    await waitFor(() => expect(screen.getByTestId('results').hasAttribute('data-stale')).toBe(true));
    expect(screen.getByTestId('total-pf')).toBeTruthy();
    expect(screen.getByTestId('stale').textContent).toContain('dimmed');
    expect(screen.getByTestId('progress')).toBeTruthy();
  });

  it('a failed run says so', () => {
    state.current = { status: 'error', progress: 0, error: 'No prices for KEECHI_U1 in 2025' };
    view('#/studio?loc=KEECHI_U1&year=2025');
    expect(screen.getByRole('alert').textContent).toContain('No prices for KEECHI_U1 in 2025');
  });
});

describe('the results are six sections with anchors', () => {
  it('has a sticky row of anchors and a section for each', async () => {
    view();
    await waitFor(() => screen.getByTestId('total-pf'));
    const anchors = within(screen.getByTestId('anchors')).getAllByRole('button').map((b) => b.textContent);
    expect(anchors).toEqual(['Summary', 'Months', 'Days', 'Operation', 'Plan vs perfect', 'Stack']);
    for (const id of ['summary', 'months', 'days', 'operation', 'plan', 'stack']) expect(document.getElementById(`studio-${id}`), id).toBeTruthy();
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    fireEvent.click(screen.getByTestId('anchor-days'));
    expect(scroll).toHaveBeenCalled();
    expect(window.location.hash.startsWith('#/studio')).toBe(true); // an anchor never touches the route
  });

  it('Summary has the headline; Stack says so in one line when no stack file covers the run', async () => {
    view();
    await waitFor(() => screen.getByTestId('headline'));
    expect(text('headline')).toMatch(/was the best month|Ten days earned|Revenue was spread out/);
    expect(text('stack-none')).toContain('precomputed for hubs and for all nodes');
    expect(screen.queryByTestId('stack-note')).toBeNull();
  });

  it('Stack shows the precomputed stack when a file covers this location and year', async () => {
    stackSet.current = { realistic: new Map(), foresight: new Map([[2025, { nodes: { HB_HOUSTON: { total: 1 } } }]]) };
    view();
    await waitFor(() => screen.getByTestId('stack-note'));
    expect(screen.queryByTestId('stack-none')).toBeNull();
  });

  it('Months charts both strategies; Days has the ten best days, each linking to its Day page, and the calendar opens a day', async () => {
    view();
    await waitFor(() => screen.getByTestId('top-days'));
    expect(screen.getByTestId('chart-Revenue by month')).toBeTruthy();
    const days = RUN.metrics.top10_days;
    const links = within(screen.getByTestId('top-days')).getAllByRole('link');
    expect(links).toHaveLength(10);
    links.forEach((a, i) => {
      const href = a.getAttribute('href')!;
      expect(href.startsWith('#/studio/day?')).toBe(true);
      const q = new URLSearchParams(href.split('?')[1]);
      expect(q.get('date')).toBe(days[i]);
      expect(q.get('loc')).toBe('HB_HOUSTON');
    });
    fireEvent.click(screen.getByTestId('chart-Revenue by day'));
    expect(window.location.hash.startsWith('#/studio/day?')).toBe(true);
    expect(query().get('date')).toBe('2025-07-04');
  });
});

describe('inputs', () => {
  it('has a slider and a number field for duration, efficiency, degradation cost and start charge, and a link to the map', async () => {
    view();
    await waitFor(() => screen.getByTestId('total-pf'));
    for (const name of ['Hours of storage', 'Round-trip efficiency (%)', 'Cost per MWh discharged', 'Start charge (% of energy)']) expect(screen.getByLabelText(name), name).toBeTruthy();
    for (const id of ['duration', 'rte', 'deg', 'soc']) expect(screen.getByTestId(`${id}-slider`).getAttribute('type')).toBe('range');
    expect(screen.getByTestId('rte-slider').getAttribute('min')).toBe('50');
    expect(screen.getByTestId('pick-on-map').getAttribute('href')).toMatch(/^#\/atlas\?/);
    expect(screen.getByRole('combobox', { name: 'Location' })).toBeTruthy();
  });

  it('year pills come from the years the location has', async () => {
    view('#/studio?loc=KEECHI_U1&year=2025');
    const years = within(screen.getByRole('group', { name: 'Year' })).getAllByRole('button').map((b) => b.textContent);
    expect(years).toEqual(['2025']);
  });

  it('three example chips built from data set the scenario', async () => {
    view();
    await waitFor(() => screen.getByTestId('example-node'));
    expect(screen.getByTestId('example-hub').textContent).toMatch(/^Best hub of 20\d\d: .+, 4 hours$/);
    fireEvent.click(screen.getByTestId('example-quick'));
    expect(query().get('dur')).toBe('1');
    expect(query().get('deg')).toBe('0');
    expect(input('duration').value).toContain('1');
  });

  it('the address always holds the full scenario, and reloading reproduces the page', async () => {
    view();
    await waitFor(() => screen.getByTestId('total-pf'));
    fireEvent.change(input('rte'), { target: { value: '90' } });
    fireEvent.click(screen.getByTestId('dur-4'));
    await waitFor(() => expect(query().get('dur')).toBe('4'));
    for (const k of ['loc', 'year', 'from', 'to', 'mw', 'dur', 'rte', 'deg', 'soc', 'strat']) expect(query().has(k), k).toBe(true);
    const form = parseForm(query().toString(), COVERAGE);
    expect(form).toMatchObject({ location: 'HB_HOUSTON', durationH: 4, rtePct: 90 });
    const hash = window.location.hash;
    cleanup();
    view(hash);
    expect(input('duration').value).toContain('4');
    expect(input('rte').value).toContain('90');
  });

  it('uses the shared vocabulary', async () => {
    view();
    await waitFor(() => screen.getByTestId('total-pf'));
    expect(retiredIn(document.body.textContent ?? '')).toEqual([]);
  });
});

describe('Compare presets stays', () => {
  it('ranks every precomputed location for the same battery and loads one on click', async () => {
    const { loadRun } = view();
    await waitFor(() => screen.getByTestId('total-pf'));
    const want = INDEX.filter((r) => r.year === 2025 && r.duration_h === 2 && r.deg_cost_per_mwh === 10).sort((a, b) => b.revenue_per_kw_year - a.revenue_per_kw_year);
    const rows = within(screen.getByTestId('compare-table')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(want.length);
    expect(rows[0].textContent).toContain(usd(want[0].revenue_per_kw_year, 1));
    await act(async () => { fireEvent.click(within(screen.getByTestId('cmp-HB_WEST')).getByRole('button')); });
    await waitFor(() => expect(loadRun).toHaveBeenLastCalledWith(row('HB_WEST', 2025, 2, 10).file));
    expect(screen.getByTestId('nodehub').textContent).toBe('HB_WEST');
    void MONTHS;
  });
});
