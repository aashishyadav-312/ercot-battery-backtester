// Runs behind Economics (v6 Step 9): the scenario's own revenue (a precomputed file when the inputs match one, else the solver
// pool, the same rule Studio uses), price coverage for every location, and a batch of runs (the durations of Best length, the
// years of the range). Every run goes through the pool, so a run Studio already made, or one made a minute ago, comes from memory.
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadPriceIndex, loadRun } from '../../data/loader';
import { presetFor } from '../../data/studio';
import type { IndexRun } from '../../data/types';
import { FORM_DEFAULTS, toParams, type Coverage, type CustomForm } from '../../custom/params';
import type { CustomParams } from '../../custom/runner';
import { getSolver, useRun, type WhatIf } from '../solve';
import { NO_WHATIF, isBaseWhatIf } from '../solve/whatif';
import { isAbort } from '../solve/pool';
import type { RunSource } from '../solve/useRun';
import { loadNodesIndex } from '../prices';
import { buildCoverage } from '../studio/model';
import { runRevenue, type RunRevenue } from './sizing';

/** Runs are solved at this power; revenue per kW does not depend on it. */
export const SOLVE_POWER_MW = FORM_DEFAULTS.powerMw;

/** First and last day with prices for every location-year (built-in files, then node files when they exist). Null while loading. */
export function useCoverage(): Coverage[] | null {
  const [cov, setCov] = useState<Coverage[] | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([loadPriceIndex(), loadNodesIndex().catch(() => null)])
      .then(([p, n]) => live && setCov(buildCoverage(p, n)))
      .catch(() => live && setCov([]));
    return () => { live = false; };
  }, []);
  return cov;
}

export interface ScenarioRevenue {
  status: 'loading' | 'done' | 'error';
  /** 0 to 1 while a solve runs. */
  progress: number;
  revenue?: RunRevenue;
  /** True while the revenue on screen belongs to the inputs before the current ones. */
  stale: boolean;
  source?: 'preset' | 'solved';
  error?: string;
}

/** Revenue for the scenario: its precomputed run when there is one and no what-if is set, otherwise the pool. */
export function useScenarioRevenue(form: CustomForm | null, whatIf: WhatIf, index: IndexRun[] | null): ScenarioRevenue {
  const preset = form && index && isBaseWhatIf(whatIf) ? presetFor(form, index) : null;
  const [loaded, setLoaded] = useState<{ file: string; revenue?: RunRevenue; error?: string } | null>(null);
  useEffect(() => {
    if (!preset) return;
    let live = true;
    loadRun(preset.file)
      .then((run) => live && setLoaded({ file: preset.file, revenue: runRevenue(run) }))
      .catch((e) => live && setLoaded({ file: preset.file, error: String(e) }));
    return () => { live = false; };
  }, [preset?.file]); // eslint-disable-line react-hooks/exhaustive-deps

  const params = useMemo(() => (form && index && !preset ? toParams({ ...form, powerMw: SOLVE_POWER_MW }) : null), [form && JSON.stringify(form), !!index, preset?.file]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = useRun(params, whatIf);
  const last = useRef<ScenarioRevenue | null>(null);

  let out: ScenarioRevenue;
  if (preset) {
    if (loaded?.file === preset.file && loaded.revenue) out = { status: 'done', progress: 1, revenue: loaded.revenue, stale: false, source: 'preset' };
    else if (loaded?.file === preset.file && loaded.error) out = { status: 'error', progress: 0, stale: false, error: loaded.error };
    else out = { status: 'loading', progress: 0, revenue: last.current?.revenue, stale: !!last.current?.revenue, source: last.current?.source };
  } else if (state.status === 'done' && state.result) {
    out = { status: 'done', progress: 1, revenue: runRevenue(state.result.run), stale: false, source: 'solved' };
  } else if (state.status === 'error') {
    out = { status: 'error', progress: 0, stale: false, error: state.error ?? 'The run failed' };
  } else {
    // Partial results cover only the finished months; Economics waits for the whole period and keeps the last answer meanwhile.
    out = { status: 'loading', progress: state.progress, revenue: last.current?.revenue, stale: !!last.current?.revenue, source: last.current?.source };
  }
  if (out.status === 'done') last.current = out;
  return out;
}

export interface Batch {
  /** One entry per input, undefined until it is done. */
  results: (RunRevenue | undefined)[];
  done: number;
  total: number;
  running: boolean;
  error?: string;
}

let batchSeq = 0;

/**
 * Solve a list of runs on the pool, each in its own lane so they do not cancel each other, 300 ms after the list settles. A new
 * list cancels the runs of the old one. Results from memory show at once.
 */
export function useRuns(list: CustomParams[] | null, whatIf: WhatIf = NO_WHATIF, source: RunSource = getSolver()): Batch {
  const key = list ? JSON.stringify([list, whatIf.spreadScale, whatIf.dropTopDays]) : null;
  const lane = useMemo(() => `econ:${++batchSeq}`, []);
  const [state, setState] = useState<{ key: string | null; results: (RunRevenue | undefined)[]; error?: string }>({ key: null, results: [] });

  useEffect(() => {
    if (!list || !key) { setState({ key, results: [] }); return; }
    const results: (RunRevenue | undefined)[] = list.map((p) => {
      const hit = source.peek(p, whatIf);
      return hit ? runRevenue(hit.run) : undefined;
    });
    setState({ key, results: [...results] });
    if (results.every(Boolean)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      list.forEach((p, i) => {
        if (results[i]) return;
        source.runYear(p, { whatIf, lane: `${lane}:${i}`, signal: controller.signal })
          .then((r) => {
            if (controller.signal.aborted) return;
            results[i] = runRevenue(r.run);
            setState({ key, results: [...results] });
          })
          .catch((e) => {
            if (controller.signal.aborted || isAbort(e)) return;
            setState((s) => ({ ...s, key, error: e instanceof Error ? e.message : String(e) }));
          });
      });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const results = state.key === key ? state.results : [];
  const total = list?.length ?? 0;
  const done = results.filter(Boolean).length;
  return { results, done, total, running: !!list && done < total && !state.error, error: state.key === key ? state.error : undefined };
}
