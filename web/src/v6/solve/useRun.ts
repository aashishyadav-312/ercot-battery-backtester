// React hook over the solver pool: re-solves 300 ms after the inputs settle, cancels the run before
// it, and keeps showing the last finished result (status 'loading') while a new one runs, so the page
// never goes blank. With nothing to show yet, partial results fill in as chunks finish.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CustomParams } from '../../custom/runner';
import { isAbort, type CustomRunResult, type RunOptions, type RunState } from './pool';
import { NO_WHATIF, type WhatIf } from './whatif';

export const RUN_DEBOUNCE_MS = 300;

export interface RunSource {
  runYear(params: CustomParams, opts?: RunOptions): Promise<CustomRunResult>;
  peek(params: CustomParams, whatIf?: WhatIf): CustomRunResult | undefined;
}

const IDLE: RunState = { status: 'idle', progress: 0 };

export function useRunWith(source: RunSource, params: CustomParams | null, whatIf: WhatIf = NO_WHATIF, debounceMs = RUN_DEBOUNCE_MS): RunState {
  const lane = `useRun:${useId()}`;
  // Re-run only when a value changes, not when the caller passes a new object with the same values.
  const key = params ? JSON.stringify([params, whatIf.spreadScale, whatIf.dropTopDays]) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const input = useMemo(() => (params ? { params, whatIf } : null), [key]);
  const [state, setState] = useState<RunState>(IDLE);
  /** The last finished result, shown while the next one runs. */
  const shown = useRef<CustomRunResult | undefined>(undefined);

  useEffect(() => {
    if (!input) {
      setState(shown.current ? { status: 'idle', progress: 0, result: shown.current } : IDLE);
      return;
    }
    const cached = source.peek(input.params, input.whatIf);
    if (cached) {
      shown.current = cached;
      setState({ status: 'done', progress: 1, result: cached, ms: 0 });
      return;
    }
    setState({ status: 'loading', progress: 0, result: shown.current });
    const controller = new AbortController();
    const timer = setTimeout(() => {
      source
        .runYear(input.params, {
          whatIf: input.whatIf,
          lane,
          signal: controller.signal,
          onProgress: (s) => {
            if (controller.signal.aborted) return;
            if (s.status === 'done') shown.current = s.result;
            if (s.status === 'error') return; // reported by the catch below
            // Keep the last full result on screen rather than a partial one.
            if ((s.status === 'partial' || s.status === 'loading') && shown.current) setState({ status: 'loading', progress: s.progress, result: shown.current });
            else setState(s);
          },
        })
        .catch((err) => {
          if (controller.signal.aborted || isAbort(err)) return;
          setState({ status: 'error', progress: 0, result: shown.current, error: err instanceof Error ? err.message : String(err) });
        });
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [input, source, lane, debounceMs]);

  return state;
}
