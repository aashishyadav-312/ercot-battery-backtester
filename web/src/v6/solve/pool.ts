// The v6 solver pool: a few warm Web Workers that solve a run one month-sized chunk each, in parallel.
// The main thread combines the chunks with the runner's own summary code (runner.summarizeRun), reports a
// partial result as chunks finish, cancels a run when a newer one in the same lane starts, and keeps
// finished results in memory. Workers come from a factory, so tests can run the pool without a browser.
import { SOC0_FRAC, summarizeRun, type CustomParams, type CustomResult, type DayRow, type DaySupport, type RunChunk } from '../../custom/runner';
import type { PriceFile } from '../../custom/prices';
import type { DayDetail } from './day';
import type { PoolReply, PoolRequest, SolveTask } from './tasks';
import { NO_WHATIF, dropTopDays, type WhatIf } from './whatif';

export type CustomRunResult = CustomResult;

export interface RunState {
  status: 'idle' | 'loading' | 'partial' | 'done' | 'error';
  /** 0 to 1. */
  progress: number;
  /** The same shape Studio renders today; covers only the finished part of the period while status is 'partial'. */
  result?: CustomRunResult;
  error?: string;
  /** Time the solve took, once done (0 for a result from memory). */
  ms?: number;
}

export interface RunOptions extends DaySupport {
  whatIf?: WhatIf;
  onProgress?: (s: RunState) => void;
  signal?: AbortSignal;
  /** A run cancels the run before it in the same lane. Default 'year' (runDay: 'day'). Use one lane per view that runs on its own. */
  lane?: string;
}

/** The part of a Web Worker the pool uses. */
export interface WorkerLike {
  postMessage(m: PoolRequest): void;
  terminate(): void;
  onmessage: ((e: { data: PoolReply }) => void) | null;
  onerror: ((e: { preventDefault?(): void }) => void) | null;
}
export type WorkerFactory = () => WorkerLike;

/** Workers to start: one per core, leaving one for the page, at most 6. */
export function poolSize(cores = globalThis.navigator?.hardwareConcurrency ?? 2): number {
  return Math.max(1, Math.min(6, (cores || 2) - 1));
}

export const abortError = () => new DOMException('solve replaced by a newer one', 'AbortError');
export const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError';

interface Job {
  done: boolean;
  remaining: number;
  results: unknown[];
  onResult?: (index: number, value: unknown) => void;
  resolve: (v: unknown[]) => void;
  reject: (e: unknown) => void;
}
interface Pending {
  id: number;
  task: SolveTask;
  job: Job;
  index: number;
}
interface Slot {
  w: WorkerLike;
  current: Pending | null;
}

/** Runs tasks on up to `size` workers, first come first served across jobs. */
export class WorkerPool {
  private slots: Slot[] = [];
  private queue: Pending[] = [];
  private nextId = 1;
  /** Workers started over the pool's life. */
  started = 0;

  constructor(
    private readonly factory: WorkerFactory,
    readonly size: number,
  ) {}

  /** Workers alive now. */
  get workers() {
    return this.slots.length;
  }

  /** Solve every task; onResult is called as each finishes. Rejects on the first failure, or with an AbortError. */
  run(tasks: SolveTask[], opts: { signal?: AbortSignal; onResult?: (index: number, value: unknown) => void } = {}): Promise<unknown[]> {
    return new Promise((resolve, reject) => {
      if (opts.signal?.aborted) return reject(abortError());
      if (!tasks.length) return resolve([]);
      const job: Job = { done: false, remaining: tasks.length, results: new Array(tasks.length), onResult: opts.onResult, resolve, reject };
      opts.signal?.addEventListener('abort', () => this.fail(job, abortError()), { once: true });
      tasks.forEach((task, index) => this.queue.push({ id: this.nextId++, task, job, index }));
      this.pump();
    });
  }

  /** Stop every worker and fail every job. */
  dispose() {
    const jobs = new Set([...this.queue.map((p) => p.job), ...this.slots.flatMap((s) => (s.current ? [s.current.job] : []))]);
    for (const j of jobs) this.fail(j, abortError());
    for (const s of [...this.slots]) this.retire(s);
  }

  private pump() {
    while (this.queue.length) {
      let slot = this.slots.find((s) => !s.current);
      if (!slot) {
        if (this.slots.length >= this.size) return;
        slot = this.spawn();
      }
      const p = this.queue.shift()!;
      slot.current = p;
      slot.w.postMessage({ id: p.id, task: p.task });
    }
  }

  private spawn(): Slot {
    const slot: Slot = { w: this.factory(), current: null };
    this.started++;
    slot.w.onmessage = (e) => this.onReply(slot, e.data);
    // The worker script failed to load or crashed (for example a tab left open across a deploy).
    slot.w.onerror = (e) => {
      e.preventDefault?.();
      const p = slot.current;
      this.retire(slot);
      if (p) this.fail(p.job, new Error('Could not start the solver in this tab. Reload the page and try again.'));
      this.pump();
    };
    this.slots.push(slot);
    return slot;
  }

  private retire(slot: Slot) {
    slot.w.onmessage = null;
    slot.w.onerror = null;
    slot.w.terminate();
    this.slots = this.slots.filter((s) => s !== slot);
  }

  private onReply(slot: Slot, m: PoolReply) {
    const p = slot.current;
    if (!p || m.id !== p.id) return;
    slot.current = null;
    const { job } = p;
    if (!job.done) {
      if (m.ok) {
        job.results[p.index] = m.value;
        job.remaining--;
        try {
          job.onResult?.(p.index, m.value);
        } catch (err) {
          this.fail(job, err);
        }
        if (!job.done && job.remaining === 0) {
          job.done = true;
          job.resolve(job.results);
        }
      } else this.fail(job, new Error(m.message));
    }
    this.pump();
  }

  private fail(job: Job, err: unknown) {
    if (job.done) return;
    job.done = true;
    this.queue = this.queue.filter((p) => p.job !== job);
    // A solve blocks its worker, so a worker still busy on this job is stopped; pump starts a fresh one when needed.
    for (const s of [...this.slots]) if (s.current?.job === job) this.retire(s);
    job.reject(err);
    this.pump();
  }
}

/** Calendar-month pieces of [from, to] (inclusive local dates). */
export function monthChunks(from: string, to: string): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  let start = from;
  while (start <= to) {
    const [y, m] = start.split('-').map(Number);
    const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    out.push({ from: start, to: monthEnd < to ? monthEnd : to });
    start = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  }
  return out;
}

class Lru<V> {
  private m = new Map<string, V>();
  constructor(private readonly max: number) {}
  get(k: string): V | undefined {
    const v = this.m.get(k);
    if (v !== undefined) {
      this.m.delete(k);
      this.m.set(k, v);
    }
    return v;
  }
  set(k: string, v: V) {
    this.m.delete(k);
    this.m.set(k, v);
    while (this.m.size > this.max) this.m.delete(this.m.keys().next().value!);
  }
  get size() {
    return this.m.size;
  }
}

export interface SolverOptions {
  factory: WorkerFactory;
  /** Workers; default poolSize(). */
  size?: number;
  /** Prices for one location-year. */
  load: (code: string, year: number) => Promise<PriceFile>;
  /** Data version: part of every cache key, so a new build never reuses old results. */
  version: string;
  /** Finished year runs kept in memory (default 30). */
  cacheSize?: number;
}

export type Solver = ReturnType<typeof createSolver>;

export function createSolver(o: SolverOptions) {
  const pool = new WorkerPool(o.factory, o.size ?? poolSize());
  const cacheSize = o.cacheSize ?? 30;
  /** Solved chunks by inputs and spread scale: a change of best days removed needs no new solve. */
  const chunkCache = new Lru<RunChunk[]>(cacheSize);
  const resultCache = new Lru<CustomRunResult>(cacheSize);
  const dayCache = new Lru<DayDetail>(60);
  const lanes = new Map<string, AbortController>();

  // The reserve floor and the must-serve load are part of what was solved, so they are part of every key. The key is
  // the same as before when neither is given.
  const supportKey = (s?: DaySupport) => (s?.reserve || s?.mustServe ? `|${JSON.stringify([s.reserve?.floorFrac ?? null, s.mustServe ? [s.mustServe.mw, s.mustServe.windows] : null])}` : '');
  const solveKey = (p: CustomParams, spreadScale: number, s?: DaySupport) =>
    JSON.stringify([o.version, p.location, p.startDate, p.endDate, p.powerMw, p.durationH, p.rte, p.degCost, p.soc0Frac ?? SOC0_FRAC, spreadScale]) + supportKey(s);
  const resultKey = (p: CustomParams, w: WhatIf, s?: DaySupport) => `${solveKey(p, w.spreadScale, s)}|${w.dropTopDays}`;
  const adjust = (w: WhatIf) => (w.dropTopDays ? (d: DayRow[]) => dropTopDays(d, w.dropTopDays) : undefined);

  /** The reserve floor and must-serve load of a call, or undefined when it has neither (then tasks and keys are as before). */
  function supportOf(o: DaySupport): DaySupport | undefined {
    if (!o.reserve && !o.mustServe) return undefined;
    return { ...(o.reserve ? { reserve: o.reserve } : {}), ...(o.mustServe ? { mustServe: o.mustServe } : {}) };
  }
  function takeLane(lane: string, outer?: AbortSignal): AbortSignal {
    lanes.get(lane)?.abort();
    const c = new AbortController();
    lanes.set(lane, c);
    if (outer?.aborted) c.abort();
    else outer?.addEventListener('abort', () => c.abort(), { once: true });
    return c.signal;
  }
  function releaseLane(lane: string, signal: AbortSignal) {
    if (lanes.get(lane)?.signal === signal) lanes.delete(lane);
  }

  /** A finished result from memory, without solving; undefined when it would need a solve. */
  function peek(params: CustomParams, whatIf: WhatIf = NO_WHATIF, support?: DaySupport): CustomRunResult | undefined {
    const rk = resultKey(params, whatIf, support);
    const hit = resultCache.get(rk);
    if (hit) return hit;
    const chunks = chunkCache.get(solveKey(params, whatIf.spreadScale, support));
    if (!chunks) return undefined;
    const result = summarizeRun(params, chunks, adjust(whatIf));
    resultCache.set(rk, result);
    return result;
  }

  async function runYear(params: CustomParams, opts: RunOptions = {}): Promise<CustomRunResult> {
    const whatIf = opts.whatIf ?? NO_WHATIF;
    const support = supportOf(opts);
    const lane = opts.lane ?? 'year';
    const signal = takeLane(lane, opts.signal);
    const report = (s: RunState) => {
      if (!signal.aborted) opts.onProgress?.(s);
    };
    try {
      const hit = peek(params, whatIf, support);
      if (hit) {
        report({ status: 'done', progress: 1, result: hit, ms: 0 });
        return hit;
      }
      const t0 = performance.now();
      report({ status: 'loading', progress: 0 });
      const first = Number(params.startDate.slice(0, 4));
      const last = Number(params.endDate.slice(0, 4));
      const files = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => o.load(params.location, first + i)));
      if (signal.aborted) throw abortError();

      const tasks: SolveTask[] = monthChunks(params.startDate, params.endDate).map((r) => {
        const own = files.filter((f) => f.header.year === Number(r.from.slice(0, 4)));
        return { kind: 'chunk', params, files: own.length ? own : files, from: r.from, to: r.to, spreadScale: whatIf.spreadScale, ...(support ? { support } : {}) };
      });
      const done: (RunChunk | undefined)[] = new Array(tasks.length);
      let count = 0;
      let prefix = 0;
      let partial: CustomRunResult | undefined;
      const chunks = (await pool.run(tasks, {
        signal,
        onResult: (i, value) => {
          done[i] = value as RunChunk;
          count++;
          if (count === tasks.length) return;
          // Partial results cover the unbroken run of finished chunks from the start, so they read in date order.
          let grew = false;
          while (prefix < tasks.length && done[prefix]) {
            prefix++;
            grew = true;
          }
          if (grew) {
            try {
              partial = summarizeRun(params, done.slice(0, prefix) as RunChunk[], adjust(whatIf));
            } catch {
              // no complete days yet
            }
          }
          report({ status: partial ? 'partial' : 'loading', progress: count / tasks.length, result: partial });
        },
      })) as RunChunk[];
      chunkCache.set(solveKey(params, whatIf.spreadScale, support), chunks);
      const result = summarizeRun(params, chunks, adjust(whatIf));
      resultCache.set(resultKey(params, whatIf, support), result);
      report({ status: 'done', progress: 1, result, ms: performance.now() - t0 });
      return result;
    } catch (err) {
      if (!isAbort(err)) report({ status: 'error', progress: 0, error: err instanceof Error ? err.message : String(err) });
      throw err;
    } finally {
      releaseLane(lane, signal);
    }
  }

  async function runDay(
    params: CustomParams,
    date: string,
    whatIf: WhatIf = NO_WHATIF,
    opts: { signal?: AbortSignal; lane?: string } & DaySupport = {},
  ): Promise<DayDetail> {
    const support = supportOf(opts);
    const key = `${solveKey(params, whatIf.spreadScale, support)}|${date}`;
    const hit = dayCache.get(key);
    if (hit) return hit;
    const lane = opts.lane ?? 'day';
    const signal = takeLane(lane, opts.signal);
    try {
      const file = await o.load(params.location, Number(date.slice(0, 4)));
      if (signal.aborted) throw abortError();
      const [detail] = (await pool.run([{ kind: 'day', params, files: [file], date, spreadScale: whatIf.spreadScale, ...(support ? { support } : {}) }], { signal })) as DayDetail[];
      dayCache.set(key, detail);
      return detail;
    } finally {
      releaseLane(lane, signal);
    }
  }

  return { runYear, runDay, peek, pool, dispose: () => pool.dispose() };
}
