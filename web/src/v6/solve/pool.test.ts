/// <reference types="node" />
// The pool with injected fake workers: chunking, progress, cancel, cache; and parity with runCustom
// using real HiGHS in-process (the same runTask code the browser worker runs).
import { readFileSync } from 'node:fs';
import highsLoader, { type Highs } from 'highs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parsePriceFile, type PriceFile } from '../../custom/prices';
import { runCustom, summarizeRun, solveDays, type CustomParams, type DayRow, type RunChunk } from '../../custom/runner';
import { createSolver, monthChunks, poolSize, type RunState, type WorkerLike } from './pool';
import { runTask, type PoolReply, type PoolRequest, type SolveTask } from './tasks';
import { dropTopDays, scaleDay } from './whatif';

/** A fake worker: answers each message after `delay` ms with handler(task), unless terminated first. */
function fakeFactory(handler: (t: SolveTask) => unknown, delay = 5) {
  const log = { started: 0, terminated: 0, posted: [] as SolveTask[] };
  const factory = () => {
    log.started++;
    let dead = false;
    const w: WorkerLike = {
      onmessage: null,
      onerror: null,
      terminate: () => {
        dead = true;
        log.terminated++;
      },
      postMessage: (m: PoolRequest) => {
        log.posted.push(m.task);
        setTimeout(() => {
          if (dead) return;
          let reply: PoolReply;
          try {
            reply = { id: m.id, ok: true, value: handler(m.task) };
          } catch (err) {
            reply = { id: m.id, ok: false, message: (err as Error).message };
          }
          w.onmessage?.({ data: structuredClone(reply) });
        }, delay);
      },
    };
    return w;
  };
  return { factory, log };
}

/** A synthetic chunk: one day row per date, revenue = day of month. */
function synthChunk(t: SolveTask): RunChunk {
  if (t.kind !== 'chunk') throw new Error('chunk only');
  const days: DayRow[] = [];
  for (let d = t.from; d <= t.to; d = new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10)) {
    const r = Number(d.slice(8)) * t.spreadScale;
    days.push({ date: d, revenue: r, grossRevenue: r, degradationCost: 0, energyChargedMwh: 1, energyDischargedMwh: 1, cycles: 1, usedMilp: false, intervals: 96, daRtRevenue: r / 2, daDaRevenue: r / 2, daCycles: 1 });
  }
  const month = Number(t.from.slice(5, 7));
  return { days, skippedDays: [], daSkippedDays: [], chargeMw: 1, dischargeMw: 1, buy: 1, sell: 2, heat: [[month, new Array(24).fill(0), new Array(24).fill(1)]] };
}

const fakeFile = (year: number) => ({ header: { year } }) as unknown as PriceFile;
const P: CustomParams = { location: 'X', startDate: '2025-01-01', endDate: '2025-12-31', powerMw: 1, durationH: 2, rte: 0.85, degCost: 0, soc0Frac: 0 };

describe('chunks and pool size', () => {
  it('splits a period into calendar months', () => {
    expect(monthChunks('2025-01-15', '2025-03-10')).toEqual([
      { from: '2025-01-15', to: '2025-01-31' },
      { from: '2025-02-01', to: '2025-02-28' },
      { from: '2025-03-01', to: '2025-03-10' },
    ]);
    expect(monthChunks('2024-02-01', '2024-02-29')).toEqual([{ from: '2024-02-01', to: '2024-02-29' }]);
    expect(monthChunks('2025-01-01', '2025-12-31')).toHaveLength(12);
    expect(monthChunks('2025-06-05', '2025-06-05')).toEqual([{ from: '2025-06-05', to: '2025-06-05' }]);
  });

  it('uses one worker per core less one, between 1 and 6', () => {
    expect([1, 2, 4, 8, 16].map((c) => poolSize(c))).toEqual([1, 1, 3, 6, 6]);
  });
});

describe('pool with fake workers', () => {
  it('solves a year in monthly chunks on at most `size` warm workers, with partial results in date order', async () => {
    const { factory, log } = fakeFactory(synthChunk);
    const solver = createSolver({ factory, size: 3, load: async (_c, y) => fakeFile(y), version: 't' });
    const states: RunState[] = [];
    const result = await solver.runYear(P, { onProgress: (s) => states.push(s) });
    expect(log.posted).toHaveLength(12);
    expect(log.started).toBe(3);
    expect(log.terminated).toBe(0);
    expect(log.posted.map((t) => (t.kind === 'chunk' ? t.from : ''))).toEqual(monthChunks(P.startDate, P.endDate).map((c) => c.from));
    expect(result.days).toHaveLength(365);
    expect(result.days.map((d) => d.date)).toEqual([...result.days.map((d) => d.date)].sort());

    expect(states[0]).toMatchObject({ status: 'loading', progress: 0 });
    expect(states.at(-1)).toMatchObject({ status: 'done', progress: 1 });
    const progress = states.map((s) => s.progress);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    const partials = states.filter((s) => s.status === 'partial');
    expect(partials.length).toBeGreaterThan(0);
    for (const s of partials) {
      const dates = s.result!.days.map((d) => d.date);
      expect(dates[0]).toBe('2025-01-01');
      expect(dates.length).toBeLessThan(365);
    }
    // Workers stay warm: a second, different run starts none.
    await solver.runYear({ ...P, durationH: 4 });
    expect(log.started).toBe(3);
  });

  it('a new run in the same lane cancels the one before it and replaces its busy workers', async () => {
    const { factory, log } = fakeFactory(synthChunk, 20);
    const solver = createSolver({ factory, size: 2, load: async (_c, y) => fakeFile(y), version: 't' });
    const first = solver.runYear(P);
    await new Promise((r) => setTimeout(r, 5)); // both workers are now busy on the first run
    const second = solver.runYear({ ...P, durationH: 4 });
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    const r = await second;
    expect(r.params.durationH).toBe(4);
    expect(log.terminated).toBe(2);
    expect(solver.pool.workers).toBeLessThanOrEqual(2);
    // a different lane does not cancel
    const [a, b] = await Promise.all([solver.runYear({ ...P, durationH: 1 }, { lane: 'a' }), solver.runYear({ ...P, durationH: 3 }, { lane: 'b' })]);
    expect([a.params.durationH, b.params.durationH]).toEqual([1, 3]);
  });

  it('an aborted signal stops the run', async () => {
    const { factory } = fakeFactory(synthChunk, 20);
    const solver = createSolver({ factory, size: 2, load: async (_c, y) => fakeFile(y), version: 't' });
    const c = new AbortController();
    const run = solver.runYear(P, { signal: c.signal });
    setTimeout(() => c.abort(), 5);
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('serves a repeat from memory, and a change of best days removed without solving again', async () => {
    const { factory, log } = fakeFactory(synthChunk);
    const solver = createSolver({ factory, size: 3, load: async (_c, y) => fakeFile(y), version: 't' });
    const a = await solver.runYear(P);
    const states: RunState[] = [];
    const b = await solver.runYear({ ...P }, { onProgress: (s) => states.push(s) });
    expect(b).toBe(a);
    expect(states).toEqual([{ status: 'done', progress: 1, result: a, ms: 0 }]);
    expect(log.posted).toHaveLength(12);

    const dropped = await solver.runYear(P, { whatIf: { spreadScale: 1, dropTopDays: 5 } });
    expect(log.posted).toHaveLength(12);
    expect(dropped.days.filter((d) => d.revenue === 0)).toHaveLength(5);
    expect(dropped.run.metrics.total_revenue).toBeLessThan(a.run.metrics.total_revenue);

    await solver.runYear(P, { whatIf: { spreadScale: 0.5, dropTopDays: 0 } }); // a new spread needs a solve
    expect(log.posted).toHaveLength(24);
    expect(solver.peek(P, { spreadScale: 0.5, dropTopDays: 0 })).toBeDefined();
    expect(solver.peek({ ...P, rte: 0.9 })).toBeUndefined();
  });

  it('reports a failed chunk as an error', async () => {
    const { factory } = fakeFactory(() => {
      throw new Error('boom');
    });
    const solver = createSolver({ factory, size: 2, load: async (_c, y) => fakeFile(y), version: 't' });
    const states: RunState[] = [];
    await expect(solver.runYear(P, { onProgress: (s) => states.push(s) })).rejects.toThrow('boom');
    expect(states.at(-1)).toMatchObject({ status: 'error', error: 'boom' });
  });
});

describe('pool path with real HiGHS', () => {
  let highs: Highs;
  let file: PriceFile;
  const real: CustomParams = { location: 'HB_HOUSTON', startDate: '2025-03-01', endDate: '2025-04-29', powerMw: 100, durationH: 2, rte: 0.85, degCost: 10, soc0Frac: 0 };

  beforeAll(async () => {
    highs = await highsLoader();
    file = await parsePriceFile(readFileSync(new URL('../../../../results/prices/HB_HOUSTON_2025.ebp', import.meta.url)));
  });

  const solverFor = () => createSolver({ factory: fakeFactory((t) => runTask(highs, t), 0).factory, size: 3, load: async () => file, version: 't' });

  it('equals runCustom over 60 days within 1e-6 relative', async () => {
    const base = runCustom(highs, [file], real);
    const pooled = await solverFor().runYear(real);
    const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-9);
    const sum = (r: typeof base, k: keyof DayRow) => r.days.reduce((s, d) => s + (d[k] as number), 0);
    expect(pooled.days.length).toBe(60);
    expect(pooled.days).toEqual(base.days);
    expect(rel(sum(pooled, 'revenue'), sum(base, 'revenue'))).toBeLessThan(1e-6);
    expect(rel(sum(pooled, 'cycles'), sum(base, 'cycles'))).toBeLessThan(1e-6);
    const m = pooled.run.metrics;
    const b = base.run.metrics;
    for (const k of ['revenue_per_kw_year', 'total_revenue', 'cycles_per_year', 'capture_rate', 'avg_spread_captured', 'da_rt_revenue_per_kw_year'] as const) {
      expect(rel(m[k] as number, b[k] as number), k).toBeLessThan(1e-6);
    }
    expect(m.heatmap_net_mw).toEqual(b.heatmap_net_mw);
  }, 60_000);

  it('s = 1 and n = 0 equal the base run exactly; s = 0.5 earns less', async () => {
    const base = runCustom(highs, [file], real);
    const forced = summarizeRun(real, [solveDays(highs, [file], real, { transform: (p) => scaleDay(p, 1) })], (d) => dropTopDays(d, 0));
    expect(forced).toEqual(base);
    const solver = solverFor();
    expect(await solver.runYear(real, { whatIf: { spreadScale: 1, dropTopDays: 0 } })).toEqual(base);
    const half = await solver.runYear(real, { whatIf: { spreadScale: 0.5, dropTopDays: 0 } });
    expect(half.run.metrics.total_revenue).toBeLessThan(base.run.metrics.total_revenue);
    const dropped = await solver.runYear(real, { whatIf: { spreadScale: 1, dropTopDays: 3 } });
    const top3 = [...base.days].sort((x, y) => y.revenue - x.revenue).slice(0, 3);
    const lost = top3.reduce((s, d) => s + d.revenue, 0);
    expect(dropped.days.reduce((s, d) => s + d.revenue, 0)).toBeCloseTo(base.days.reduce((s, d) => s + d.revenue, 0) - lost, 6);
    for (const d of top3) expect(dropped.days.find((x) => x.date === d.date)!.revenue).toBe(0);
  }, 60_000);
});
