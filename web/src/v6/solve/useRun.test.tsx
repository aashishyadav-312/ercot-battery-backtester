// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomParams } from '../../custom/runner';
import type { CustomRunResult, RunOptions, RunState } from './pool';
import { RUN_DEBOUNCE_MS, useRunWith, type RunSource } from './useRun';
import { NO_WHATIF } from './whatif';

const P: CustomParams = { location: 'HB_WEST', startDate: '2025-01-01', endDate: '2025-12-31', powerMw: 100, durationH: 2, rte: 0.85, degCost: 10, soc0Frac: 0 };
const fake = (tag: string) => ({ tag }) as unknown as CustomRunResult;

/** A source whose runs finish only when the test says so. */
function controlled() {
  const calls: { params: CustomParams; opts: RunOptions; finish: (r: CustomRunResult) => void }[] = [];
  const cache = new Map<string, CustomRunResult>();
  const source: RunSource = {
    peek: (p) => cache.get(JSON.stringify(p)),
    runYear: (params, opts = {}) =>
      new Promise((resolve) => {
        calls.push({
          params,
          opts,
          finish: (r) => {
            cache.set(JSON.stringify(params), r);
            opts.onProgress?.({ status: 'done', progress: 1, result: r, ms: 5 });
            resolve(r);
          },
        });
      }),
  };
  return { source, calls };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useRun', () => {
  it('waits 300 ms after the last change and runs once', () => {
    const { source, calls } = controlled();
    const { rerender, result } = renderHook(({ p }) => useRunWith(source, p), { initialProps: { p: P } });
    expect(result.current.status).toBe('loading');
    rerender({ p: { ...P, durationH: 3 } });
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS - 50));
    rerender({ p: { ...P, durationH: 4 } });
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS - 1));
    expect(calls).toHaveLength(0);
    act(() => vi.advanceTimersByTime(1));
    expect(calls).toHaveLength(1);
    expect(calls[0].params.durationH).toBe(4);
  });

  it('a new object with the same values does not re-run', () => {
    const { source, calls } = controlled();
    const { rerender } = renderHook(({ p }) => useRunWith(source, p, { ...NO_WHATIF }), { initialProps: { p: P } });
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS));
    rerender({ p: { ...P } });
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS));
    expect(calls).toHaveLength(1);
  });

  it('keeps the last result on screen while the next one runs, and cancels the one before', async () => {
    const { source, calls } = controlled();
    const { rerender, result } = renderHook(({ p }) => useRunWith(source, p), { initialProps: { p: P } });
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS));
    const first = fake('first');
    await act(async () => calls[0].finish(first));
    expect(result.current).toMatchObject({ status: 'done', result: first });

    rerender({ p: { ...P, durationH: 4 } });
    expect(result.current).toMatchObject({ status: 'loading', result: first });
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS));
    // a partial result of the new run does not replace the full one on screen
    act(() => calls[1].opts.onProgress!({ status: 'partial', progress: 0.5, result: fake('half') }));
    expect(result.current).toMatchObject({ status: 'loading', progress: 0.5, result: first });

    rerender({ p: { ...P, durationH: 1 } });
    expect(calls[1].opts.signal!.aborted).toBe(true);
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS));
    const third = fake('third');
    await act(async () => calls[2].finish(third));
    expect(result.current).toMatchObject({ status: 'done', result: third });
    expect(calls.map((c) => c.opts.lane)).toEqual(Array(3).fill(calls[0].opts.lane));
  });

  it('shows partial results while there is nothing else to show', () => {
    const { source, calls } = controlled();
    const { result } = renderHook(() => useRunWith(source, P));
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS));
    const half = fake('half');
    act(() => calls[0].opts.onProgress!({ status: 'partial', progress: 0.5, result: half }));
    expect(result.current).toEqual<RunState>({ status: 'partial', progress: 0.5, result: half });
  });

  it('answers from memory at once, without waiting', async () => {
    const { source, calls } = controlled();
    const { rerender, result } = renderHook(({ p }) => useRunWith(source, p), { initialProps: { p: P } });
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS));
    const first = fake('first');
    await act(async () => calls[0].finish(first));
    rerender({ p: { ...P, durationH: 4 } });
    rerender({ p: { ...P } });
    expect(result.current).toMatchObject({ status: 'done', result: first });
    expect(calls[1]).toBeUndefined();
  });

  it('reports an error and keeps the last result', async () => {
    const source: RunSource = { peek: () => undefined, runYear: () => Promise.reject(new Error('no prices')) };
    const { result } = renderHook(() => useRunWith(source, P));
    await act(async () => vi.advanceTimersByTime(RUN_DEBOUNCE_MS));
    expect(result.current).toMatchObject({ status: 'error', error: 'no prices' });
  });

  it('null params mean idle', () => {
    const { source, calls } = controlled();
    const { result } = renderHook(() => useRunWith(source, null));
    act(() => vi.advanceTimersByTime(RUN_DEBOUNCE_MS));
    expect(result.current.status).toBe('idle');
    expect(calls).toHaveLength(0);
  });
});
