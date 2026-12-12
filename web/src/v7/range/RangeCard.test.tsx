// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { DayRow } from '../../custom/runner';
import type { RangeReport } from './monthly';

const files = vi.hoisted(() => ({ map: new Map<string, unknown>() }));
const solve = vi.hoisted(() => ({ calls: [] as { params: any; opts: any }[], year: undefined as ((p: any) => unknown) | undefined }));

vi.mock('../data/live', () => ({
  useLive: (path: string | null) => {
    if (path === null) return { loading: false };
    return files.map.has(path) ? { data: files.map.get(path), loading: false } : { error: `${path}: HTTP 404`, loading: false };
  },
}));
vi.mock('../../v6/solve', () => ({
  runYear: (params: any, opts: any) => {
    solve.calls.push({ params, opts });
    return Promise.resolve().then(() => solve.year!(params)).then((days) => ({ days }));
  },
}));

import { RangeCard, pastYears } from './RangeCard';

// docs/PLAN_V7.md test vector: P90 44.20, P50 52.30, P10 62.40.
const VEC: Record<string, (number | null)[]> = {
  2024: [3.1, 2.0, 4.5, 1.2, 6.0, 8.4, 12.5, 20.1, 9.0, 3.3, 2.2, 1.9],
  2025: [1.0, 6.5, 2.0, 0.8, 3.1, 4.4, 6.0, 9.9, 5.5, 2.0, 1.4, 1.1],
  2026: [2.2, 1.5, 3.0, 1.0, 2.6, 3.9, 7.1, 11.0, 4.2, 1.8, 0.9, null],
};
const both = (v: (number | null)[]) => ({ pf: v, plan: v });
const nodeReport = (): RangeReport => ({
  code: 'COYOTE', kind: 'node', hub: 'HB_WEST', through: '2026-11-30',
  years: { 2024: { 2: both(VEC[2024]) }, 2025: { 2: both(VEC[2025]) }, 2026: { 2: both(VEC[2026]) } },
  range: { 2: { pf: [44.2, 52.3, 62.4], plan: [44.2, 52.3, 62.4], years: [2024, 2025, 2026], months: 35 } },
});
const hubReport = (): RangeReport => ({
  code: 'HB_WEST', kind: 'hub', through: '2026-11-30',
  years: { 2022: { 2: both(VEC[2024]) }, 2023: { 2: both(VEC[2025]) }, 2024: { 2: both(VEC[2024]) }, 2025: { 2: both(VEC[2025]) }, 2026: { 2: both(VEC[2026]) } },
});

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Days whose monthly $/kW is `scale` times the vector for that year (100 MW). */
function daysFor(year: number, scale: number): DayRow[] {
  const out: DayRow[] = [];
  VEC[year].forEach((v, m) => {
    if (v === null) return;
    const n = daysIn(year, m + 1);
    for (let d = 1; d <= n; d++) {
      const rev = (v * scale * 100000) / n;
      out.push({ date: `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, revenue: rev, grossRevenue: rev, degradationCost: 0, energyChargedMwh: 0, energyDischargedMwh: 0, cycles: 1, usedMilp: false, intervals: 288, daRtRevenue: rev, daDaRevenue: rev, daCycles: 1 });
    }
  });
  return out;
}

const mount = (dur: 1 | 2 | 4 = 2) => render(<MantineProvider><RangeCard code="COYOTE" dur={dur} /></MantineProvider>);
const matchMedia = (reduce: boolean) => { window.matchMedia = ((q: string) => ({ matches: reduce && q.includes('reduce'), media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never; };

beforeEach(() => {
  files.map.clear();
  files.map.set('reports/nodes/COYOTE.json', nodeReport());
  files.map.set('reports/nodes/HB_WEST.json', hubReport());
  solve.calls = [];
  solve.year = (p) => daysFor(Number(p.startDate.slice(0, 4)), 0.8);
  window.location.hash = '#/nodes/report?loc=COYOTE&rd=2';
  matchMedia(true);
  (globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

describe('RangeCard from the file', () => {
  it('shows the file range for both strategies, equal to 2 decimals, and runs nothing', () => {
    mount();
    for (const id of ['plan', 'pf']) {
      const row = screen.getByTestId(`range-row-${id}`);
      expect([row.dataset.p90, row.dataset.p50, row.dataset.p10].map(Number)).toEqual([44.2, 52.3, 62.4]);
    }
    expect(solve.calls).toHaveLength(0);
    expect(screen.queryByTestId('range-banner')).toBeNull();
  });

  it('draws 100 dots per row, with P90, P50 and P10 markers and the past years as ticks', () => {
    mount();
    for (const id of ['plan', 'pf']) {
      const row = screen.getByTestId(`row-${id}`);
      expect(within(row).getAllByTestId('dot')).toHaveLength(100);
      for (const m of ['p90', 'p50', 'p10']) expect(within(row).getByTestId(`marker-${id}-${m}`)).toBeTruthy();
    }
    expect(screen.getByTestId('past-plan-2024')).toBeTruthy();
    expect(screen.getByTestId('past-plan-2025')).toBeTruthy();
    // 2026 has no December yet: a partial year is not ticked.
    expect(screen.queryByTestId('past-plan-2026')).toBeNull();
    expect(screen.getAllByText(/P90 \(downside\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/P10 \(upside\)/).length).toBeGreaterThan(0);
  });

  it('adds a lighter hub row when the hub history starts before the node\'s', () => {
    mount();
    const hub = screen.getByTestId('row-hub');
    expect(hub.textContent).toContain('Hub HB_WEST');
    expect(hub.textContent).toContain('2022 to 2026');
    expect(within(hub).getAllByTestId('dot')).toHaveLength(100);
  });

  it('has no hub row when the node has as much history as its hub', () => {
    files.map.set('reports/nodes/HB_WEST.json', { ...hubReport(), years: nodeReport().years });
    mount();
    expect(screen.queryByTestId('row-hub')).toBeNull();
  });

  it('says what is the method under the chart', () => {
    mount();
    expect(screen.getByTestId('range-method').textContent).toContain('2024 to 2026');
    expect(screen.getByTestId('range-method').textContent).toMatch(/RTC\+B/);
    expect(screen.getByTestId('range-method').textContent).toMatch(/not a forecast/);
  });

  it('says so when there is not enough history, and when the node has no report', () => {
    files.map.set('reports/nodes/COYOTE.json', { ...nodeReport(), years: { 2025: { 2: both(VEC[2025]) } } });
    mount();
    expect(screen.getByTestId('range-none').textContent).toMatch(/Not enough history for a range/);
    cleanup();
    files.map.delete('reports/nodes/COYOTE.json');
    mount();
    expect(screen.getByTestId('range-missing')).toBeTruthy();
  });

  it('reads the duration it is given', () => {
    files.map.set('reports/nodes/COYOTE.json', { ...nodeReport(), years: { 2024: { 4: both(VEC[2024]) } } });
    mount(4);
    expect(screen.getByTestId('range-none')).toBeTruthy();
  });
});

describe('More batteries nearby', () => {
  it('reruns every year on file with the spread cut and shows the shifted range', async () => {
    window.location.hash = '#/nodes/report?loc=COYOTE&rd=2&rs=20';
    mount();
    expect(screen.getByTestId('range-banner').textContent).toBe('What-if on past prices: daily spreads cut by 20%. Not a forecast.');
    await waitFor(() => expect(solve.calls).toHaveLength(3));
    expect(solve.calls.map((c) => c.params.startDate)).toEqual(['2024-01-01', '2025-01-01', '2026-01-01']);
    expect(solve.calls.map((c) => c.params.endDate)).toEqual(['2024-12-31', '2025-12-31', '2026-11-30']);
    for (const c of solve.calls) {
      expect(c.params.location).toBe('COYOTE');
      expect(c.params.durationH).toBe(2);
      expect(c.params.rte).toBe(0.85);
      expect(c.params.degCost).toBe(10);
      expect(c.opts.whatIf).toEqual({ spreadScale: 0.8, dropTopDays: 0 });
    }
    const lanes = new Set(solve.calls.map((c) => c.opts.lane));
    expect(lanes.size).toBe(3);
    await waitFor(() => expect(Number(screen.getByTestId('range-row-plan').dataset.p50)).toBeCloseTo(52.3 * 0.8, 1));
    const row = screen.getByTestId('range-row-plan');
    expect(Number(row.dataset.p90)).toBeCloseTo(44.2 * 0.8, 1);
    expect(Number(row.dataset.p10)).toBeCloseTo(62.4 * 0.8, 1);
    // The hub row is the reference and does not move.
    expect(screen.getByTestId('row-hub')).toBeTruthy();
  });

  it('shows per-year progress while the years run', async () => {
    window.location.hash = '#/nodes/report?loc=COYOTE&rd=2&rs=10';
    let release: (() => void) | undefined;
    solve.year = (p) => new Promise((r) => { release = () => r(daysFor(Number(p.startDate.slice(0, 4)), 0.9)); });
    mount();
    expect(await screen.findByTestId('range-progress')).toBeTruthy();
    expect(screen.getByTestId('range-year-2024')).toBeTruthy();
    expect(screen.getByTestId('range-year-2026')).toBeTruthy();
    // The old answer stays up (faded) while the years run.
    expect(screen.getByTestId('range-row-plan').dataset.p50).toBe('52.3');
    await act(async () => { release?.(); });
  });

  it('writes the choice into the address and keeps the other parameters', async () => {
    mount();
    fireEvent.click(screen.getByText('20% less'));
    expect(window.location.hash).toBe('#/nodes/report?loc=COYOTE&rd=2&rs=20');
    await waitFor(() => expect(screen.getByTestId('range-banner')).toBeTruthy());
    fireEvent.click(screen.getByText('As is'));
    expect(window.location.hash).toBe('#/nodes/report?loc=COYOTE&rd=2');
  });

  it('treats a value that is not 0, 10, 20 or 30 as 0', () => {
    window.location.hash = '#/nodes/report?loc=COYOTE&rd=2&rs=45';
    mount();
    expect(screen.queryByTestId('range-banner')).toBeNull();
    expect(solve.calls).toHaveLength(0);
  });

  it('shows a message and keeps the old range when a year fails', async () => {
    window.location.hash = '#/nodes/report?loc=COYOTE&rd=2&rs=30';
    solve.year = () => { throw new Error('no prices'); };
    mount();
    expect((await screen.findByRole('alert')).textContent).toMatch(/no prices/);
    expect(screen.getByTestId('range-row-plan').dataset.p50).toBe('52.3');
  });
});

describe('motion', () => {
  const cy = (c: Element) => Number(c.getAttribute('cy'));
  const ty = (c: Element) => Number((c as HTMLElement).dataset.ty);

  it('draws every dot in place with reduced motion', () => {
    matchMedia(true);
    mount();
    for (const c of screen.getAllByTestId('dot')) {
      expect(cy(c)).toBe(ty(c));
      expect(c.getAttribute('opacity')).toBe('1');
    }
  });

  it('starts the dots above their places when motion is allowed, so they can fall', () => {
    matchMedia(false);
    mount();
    const dots = screen.getAllByTestId('dot');
    expect(dots.length).toBeGreaterThan(100);
    // Every dot starts at or above its place and the later ones start hidden.
    expect(dots.every((c) => cy(c) <= ty(c))).toBe(true);
    expect(dots.some((c) => cy(c) < ty(c))).toBe(true);
  });
});

describe('pastYears', () => {
  it('sums complete years and leaves out a year with a month missing', () => {
    const p = pastYears(VEC);
    expect(p.map((y) => y.year)).toEqual([2024, 2025]);
    expect(p[0].value).toBeCloseTo(VEC[2024].reduce((a, b) => (a as number) + (b as number), 0) as number, 10);
  });
});
