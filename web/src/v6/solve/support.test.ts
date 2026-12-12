/// <reference types="node" />
// V10 Step 1 in the pool: the reserve floor and the must-serve load travel with every task, are part of every cache
// key, and leave a run without them exactly as it was.
import { readFileSync } from 'node:fs';
import highsLoader, { type Highs } from 'highs';
import { beforeAll, describe, expect, it } from 'vitest';
import { centralMidnight, parsePriceFile, type PriceFile } from '../../custom/prices';
import { runCustom, solveDays, summarizeRun, type CustomParams, type DaySupport } from '../../custom/runner';
import { createSolver, type WorkerLike } from './pool';
import { runTask, type PoolReply, type PoolRequest, type SolveTask } from './tasks';

function fakeFactory(handler: (t: SolveTask) => unknown) {
  const posted: SolveTask[] = [];
  const factory = () => {
    const w: WorkerLike = {
      onmessage: null,
      onerror: null,
      terminate: () => {},
      postMessage: (m: PoolRequest) => {
        posted.push(m.task);
        setTimeout(() => {
          const reply: PoolReply = { id: m.id, ok: true, value: handler(m.task) };
          w.onmessage?.({ data: structuredClone(reply) });
        }, 0);
      },
    };
    return w;
  };
  return { factory, posted };
}

let highs: Highs;
let file: PriceFile;
const P: CustomParams = { location: 'HB_HOUSTON', startDate: '2025-07-14', endDate: '2025-07-16', powerMw: 100, durationH: 2, rte: 0.85, degCost: 10, soc0Frac: 0 };
const mid = centralMidnight('2025-07-15');
const support: DaySupport = { reserve: { floorFrac: 0.25 }, mustServe: { mw: 60, windows: [[mid + 18 * 3_600_000, mid + 19.5 * 3_600_000]] } };

beforeAll(async () => {
  highs = await highsLoader();
  file = await parsePriceFile(readFileSync(new URL('../../../../results/prices/HB_HOUSTON_2025.ebp', import.meta.url)));
});

const solver = () => {
  const f = fakeFactory((t) => runTask(highs, t));
  return { ...f, solver: createSolver({ factory: f.factory, size: 2, load: async () => file, version: 't' }) };
};

describe('pool with reserve and must-serve', () => {
  it('a run without them posts tasks with no support and equals runCustom', async () => {
    const s = solver();
    const run = await s.solver.runYear(P);
    expect(run).toEqual(runCustom(highs, [file], P));
    expect(s.posted.length).toBeGreaterThan(0);
    for (const t of s.posted) expect('support' in t).toBe(false);
    // Asking for nothing in the new inputs is the same run, served from memory.
    expect(await s.solver.runYear(P, { reserve: undefined, mustServe: undefined })).toBe(run);
  });

  it('a run with them equals solving the same chunks directly, and is cached apart from the plain run', async () => {
    const s = solver();
    const plain = await s.solver.runYear(P);
    const n = s.posted.length;
    const withLoad = await s.solver.runYear(P, support);
    expect(s.posted.length).toBe(2 * n);
    expect(withLoad).toEqual(summarizeRun(P, [solveDays(highs, [file], P, { support })]));
    expect(withLoad.days.find((d) => d.date === '2025-07-15')!.servedMwh).toBeCloseTo(90, 6);
    expect(withLoad.run.metrics.total_revenue).toBeLessThan(plain.run.metrics.total_revenue);
    // Same inputs again: from memory. A different floor or load: a new solve.
    expect(await s.solver.runYear(P, { ...support })).toBe(withLoad);
    expect(s.posted.length).toBe(2 * n);
    expect(s.solver.peek(P, undefined, { reserve: { floorFrac: 0.5 } })).toBeUndefined();
    expect(s.solver.peek(P, undefined, { reserve: support.reserve, mustServe: { mw: 50, windows: support.mustServe!.windows } })).toBeUndefined();
    expect(s.solver.peek(P, undefined, support)).toBe(withLoad);
    expect(s.solver.peek(P)).toBe(plain);
  }, 60_000);

  it('runDay takes them too and keeps the cache apart', async () => {
    const s = solver();
    const plain = await s.solver.runDay(P, '2025-07-15');
    const d = await s.solver.runDay(P, '2025-07-15', undefined, support);
    expect(d).not.toBe(plain);
    expect(d.intervals.some((x) => (x.serveMw ?? 0) > 0)).toBe(true);
    expect(plain.intervals.every((x) => x.serveMw === undefined)).toBe(true);
    for (const x of d.intervals) expect(x.socMwh).toBeGreaterThanOrEqual(0 - 1e-6);
    expect(await s.solver.runDay(P, '2025-07-15', undefined, support)).toBe(d);
  }, 60_000);
});
