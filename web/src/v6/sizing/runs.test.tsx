// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { CustomParams } from '../../custom/runner';
import type { RunSource } from '../solve/useRun';
import { NO_WHATIF } from '../solve/whatif';
import { useRuns } from './runs';

const p = (durationH: number): CustomParams => ({ location: 'HB_WEST', startDate: '2025-01-01', endDate: '2025-12-31', powerMw: 100, durationH, rte: 0.85, degCost: 10, soc0Frac: 0 });
const result = (v: number) => ({ run: { metrics: { revenue_per_kw_year: v, cycles_per_year: 300, annualized: false }, daily: { date: ['2025-01-01'] } } }) as never;

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('useRuns', () => {
  it('shows cached runs at once and solves the rest, each in its own lane', async () => {
    vi.useFakeTimers();
    const lanes: string[] = [];
    const src: RunSource = {
      peek: (q) => (q.durationH === 1 ? result(70) : undefined),
      runYear: (q, o) => { lanes.push(o!.lane!); return Promise.resolve(result(q.durationH * 50)); },
    };
    const list = [p(1), p(2), p(4)];
    const { result: r } = renderHook(() => useRuns(list, NO_WHATIF, src));
    expect(r.current.done).toBe(1);
    expect(r.current.results[0]!.pf).toBe(70);
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(r.current.done).toBe(3);
    expect(r.current.results.map((x) => x!.pf)).toEqual([70, 100, 200]);
    expect(new Set(lanes).size).toBe(2);
    expect(r.current.running).toBe(false);
  });

  it('does nothing for no list, and reports a failure', async () => {
    vi.useFakeTimers();
    const src: RunSource = { peek: () => undefined, runYear: () => Promise.reject(new Error('no prices')) };
    const none = renderHook(() => useRuns(null, NO_WHATIF, src));
    expect(none.result.current.total).toBe(0);
    const list = [p(2)];
    const { result: r } = renderHook(() => useRuns(list, NO_WHATIF, src));
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(r.current.error).toBe('no prices');
    expect(r.current.running).toBe(false);
  });
});
