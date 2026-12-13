// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { Range, ScoreRow } from './model';
import type { TrackState } from './hooks';

vi.mock('../../components/Chart', async () => {
  const actual = await vi.importActual<typeof import('../../components/Chart')>('../../components/Chart');
  const theme = {
    mode: 'light', surface: '#fff', text: '#000', muted: '#666', grid: '#eee', axis: '#ccc', tooltipBg: '#fff', tooltipBorder: '#ccc',
    blue: '#00f', green: '#0f0', cyan: '#0ff', violet: '#80f', orange: '#f80', rose: '#f08', grey: ['#111', '#888', '#ddd'], line2: '#ccc', noData: '#999',
    land: '#eee', landStroke: '#ccc', foresight: '#0f0', plan: '#00f', charge: '#0f0', discharge: '#f80', before: '#888', after: '#00f', selected: '#00f', highlight: '#f80',
  };
  return { ...actual, Chart: ({ build, label }: { build: (t: unknown) => unknown; label: string }) => <div role="img" aria-label={label} data-option={JSON.stringify(build(theme))} /> };
});
vi.mock('../../state', () => ({ useApp: () => ({ index: null, error: null }) }));
vi.mock('../../v6/scenario/useScenario', () => ({ useScenario: () => ({ form: { durationH: 2, strategy: 'pf', degCost: 10, location: 'HB_WEST', startDate: '2026-01-01' } }) }));
let state: TrackState = { status: 'loading' };
vi.mock('./hooks', async () => ({ ...(await vi.importActual<typeof import('./hooks')>('./hooks')), useTrack: () => state }));

import TrackPage from './TrackPage';

const cell = (month: string, hub: string, dur: number, strategy: 'pf' | 'plan', actual: number): ScoreRow => {
  const range: Range = [10, 20, 40];
  return { month, hub, dur, strategy, range, actual, inside: actual >= 10 && actual <= 40, below: actual < 10, above: actual > 40 };
};
const BACKTEST = ['2025-11', '2025-12', '2026-01', '2026-02'].flatMap((m, i) => [1, 2, 4].flatMap((d) => ['HB_WEST', 'HB_NORTH'].map((h) => cell(m, h, d, 'pf', i === 1 ? 5 : 25))));
const READY = (scores: ScoreRow[] = []): TrackState => ({
  status: 'ready',
  index: { hubs: ['HB_WEST', 'HB_NORTH'], durations: [1, 2, 4], published: [{ month: '2027-01', file: '2027-01.json', published: '2026-12-13', url: 'https://example.test/commits' }], backtestLabel: 'Backtest' },
  next: {
    ref: { month: '2027-01', file: '2027-01.json', published: '2026-12-13', url: 'https://example.test/commits' },
    month: { month: '2027-01', published: '2026-12-13', units: '$/kW for the month', methodLines: ['Step one.', 'Step two.', 'Step three.'], hubs: { HB_WEST: { 2: { pf: [1, 2, 6] } }, HB_NORTH: { 2: { pf: [2, 3, 4] } } } },
  },
  backtest: BACKTEST,
  scores,
});

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const mount = () => render(<MantineProvider env="test"><TrackPage /></MantineProvider>);
const chart = (name: RegExp) => JSON.parse(screen.getByRole('img', { name }).getAttribute('data-option')!);

describe('Track record page', () => {
  it('shows a placeholder while loading and an alert when the files are missing', () => {
    state = { status: 'loading' };
    mount();
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    cleanup();
    state = { status: 'missing', reason: 'track/index.json: HTTP 404' };
    mount();
    expect(screen.getByText(/not published on this site yet/)).toBeTruthy();
    expect(screen.getByText(/HTTP 404/)).toBeTruthy();
  });

  it('shows the published range, its date and commit link, and the three method lines', () => {
    state = READY();
    mount();
    expect(screen.getByRole('region', { name: 'Range for Jan 2027' })).toBeTruthy();
    const o = chart(/Range for Jan 2027/);
    expect(o.series.find((s: { name: string }) => s.name === 'base').data).toEqual([1, 2]);
    expect(screen.getByRole('link', { name: /commit history/ }).getAttribute('href')).toBe('https://example.test/commits');
    expect(screen.getByText(/Published Dec 13, 2026/)).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(expect.arrayContaining(['Step one.', 'Step two.', 'Step three.']));
  });

  it('says plainly that no published month has been scored yet, and keeps the backtest apart', () => {
    state = READY();
    mount();
    expect(screen.getByTestId('none-scored').textContent).toContain('The first, Jan 2027, is scored once the month is over');
    const tiles = screen.getAllByTestId('hit-tiles');
    expect(tiles).toHaveLength(1);
    expect(tiles[0].textContent).toContain('not published in advance');
    expect(tiles[0].textContent).toContain('Inside the range');
  });

  it('adds a row of tiles for months published in advance once they are scored', () => {
    state = READY([cell('2027-01', 'HB_WEST', 2, 'pf', 25)]);
    mount();
    expect(screen.queryByTestId('none-scored')).toBeNull();
    const tiles = screen.getAllByTestId('hit-tiles');
    expect(tiles).toHaveLength(2);
    expect(tiles[0].textContent).toContain('Published in advance');
  });

  it('reads every miss at the chosen length from the backtest rows', () => {
    state = READY();
    mount();
    const tiles = screen.getByTestId('hit-tiles');
    // 4 months x 2 hubs at 2 h, one bad month: 6 of 8 inside.
    expect(within(tiles).getByText('75%')).toBeTruthy();
    expect(tiles.textContent).toContain('Held less often than it should');
  });

  it('warns beside next month\'s range when its record ran high, and reads the published months once there are any', () => {
    state = READY();
    mount();
    expect(screen.queryByTestId('track-caution')).toBeNull(); // 75% inside is within 5 points of the 80% target: no warning
    cleanup();
    state = { ...READY(), backtest: BACKTEST.map((r) => (r.month === '2026-01' ? cell(r.month, r.hub, r.dur, 'pf', 5) : r)) } as TrackState;
    mount();
    const warn = screen.getByTestId('track-caution');
    expect(warn.textContent).toContain('This method has run high');
    expect(warn.textContent).toContain('In the backtest at this length and strategy, the month came in below P90 in 50%');
    cleanup();
    state = READY(['2027-01', '2027-02'].flatMap((m) => ['HB_WEST', 'HB_NORTH'].map((h) => cell(m, h, 2, 'pf', 25))));
    mount();
    expect(screen.queryByTestId('track-caution')).toBeNull(); // the published months all held, so the backtest no longer speaks
  });

  it('draws every month at once with reduced motion and one at a time otherwise', () => {
    vi.useFakeTimers();
    state = READY();
    mount();
    const o0 = chart(/Range and actual result for each past month/);
    expect(o0.series.find((s: { name: string }) => s.name === 'base').data.filter((v: unknown) => v !== null)).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(130 * 2); });
    const o2 = chart(/Range and actual result for each past month/);
    expect(o2.series.find((s: { name: string }) => s.name === 'base').data.filter((v: unknown) => v !== null).length).toBeGreaterThanOrEqual(1);
    act(() => { vi.advanceTimersByTime(130 * 10); });
    const all = chart(/Range and actual result for each past month/);
    expect(all.series.find((s: { name: string }) => s.name === 'base').data.filter((v: unknown) => v !== null)).toHaveLength(4);
    expect(all.series.find((s: { name: string }) => s.name === 'Actual, outside').data.filter((d: unknown[]) => d[1] !== null)).toHaveLength(1);
  });

  it('switching length changes the range and the tiles (the sample month only has a 2 h range)', () => {
    state = READY();
    mount();
    expect(chart(/Range for Jan 2027/).series[0].data).toEqual([1, 2]);
    fireEvent.click(screen.getByLabelText('1h'));
    expect(chart(/Range for Jan 2027/).series[0].data).toEqual([]);
    expect(screen.getByTestId('hit-tiles').textContent).toContain('1h');
  });

  it('with reduced motion every month is drawn at once', () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
    try {
      state = READY();
      mount();
      const o = chart(/Range and actual result for each past month/);
      expect(o.series.find((s: { name: string }) => s.name === 'base').data.filter((v: unknown) => v !== null)).toHaveLength(4);
    } finally {
      window.matchMedia = real;
    }
  });
});
