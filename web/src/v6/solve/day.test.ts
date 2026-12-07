/// <reference types="node" />
import { readFileSync } from 'node:fs';
import highsLoader, { type Highs } from 'highs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parsePriceFile, type PriceFile } from '../../custom/prices';
import { runCustom, type CustomParams } from '../../custom/runner';
import { solveDayDetail } from './day';
import { createSolver, type WorkerLike } from './pool';
import { runTask } from './tasks';
import { scaleDay } from './whatif';

let highs: Highs;
let file: PriceFile;
const P: CustomParams = { location: 'HB_HOUSTON', startDate: '2025-03-01', endDate: '2025-03-12', powerMw: 100, durationH: 2, rte: 0.85, degCost: 10, soc0Frac: 0 };

beforeAll(async () => {
  highs = await highsLoader();
  file = await parsePriceFile(readFileSync(new URL('../../../../results/prices/HB_HOUSTON_2025.ebp', import.meta.url)));
});

describe('runDay detail', () => {
  // 2025-03-09 is the spring-forward day (92 intervals).
  for (const [date, soc0Frac] of [['2025-03-04', 0], ['2025-03-09', 0], ['2025-03-11', 0.5]] as const) {
    it(`${date}, start charge ${soc0Frac * 100}%`, () => {
      const p = { ...P, soc0Frac };
      const year = runCustom(highs, [file], p);
      const row = year.days.find((d) => d.date === date)!;
      const d = solveDayDetail(highs, [file], p, date);
      const E = p.powerMw * p.durationH;
      expect(d.intervals).toHaveLength(row.intervals);
      expect(d.socStartMwh).toBe(soc0Frac * E);
      // revenue equals the day row from the year run
      expect(d.totals).toEqual({ pf: row.revenue, plan: row.daRtRevenue, cycles: row.cycles });
      expect(d.intervals.reduce((s, x) => s + x.revenue, 0)).toBeCloseTo(row.revenue, 6);
      expect(d.plan!.reduce((s, x) => s + x.revenue, 0)).toBeCloseTo(row.daRtRevenue!, 6);
      for (const sched of [d.intervals, d.plan!]) {
        for (const x of sched) {
          expect(x.socMwh).toBeGreaterThanOrEqual(-1e-6);
          expect(x.socMwh).toBeLessThanOrEqual(E + 1e-6);
          expect(x.chargeMw).toBeLessThanOrEqual(p.powerMw + 1e-6);
          expect(x.dischargeMw).toBeLessThanOrEqual(p.powerMw + 1e-6);
        }
        // ends where it started
        expect(sched.at(-1)!.socMwh).toBeCloseTo(d.socStartMwh, 5);
      }
      // state of charge follows the schedule and the sqrt(rte) split
      const eta = Math.sqrt(p.rte);
      let soc = d.socStartMwh;
      for (const x of d.intervals) {
        soc += (x.chargeMw * eta - x.dischargeMw / eta) * 0.25;
        expect(x.socMwh).toBeCloseTo(soc, 5);
      }
      // intervals are 15 minutes apart; day-ahead prices hold for the hour
      expect(d.intervals[1].t - d.intervals[0].t).toBe(900_000);
      expect(d.intervals[0].da).toBe(d.intervals[3].da);
    });
  }

  it('applies the spread scale to the prices it shows and solves', () => {
    const base = solveDayDetail(highs, [file], P, '2025-03-04');
    const half = solveDayDetail(highs, [file], P, '2025-03-04', (x) => scaleDay(x, 0.5));
    const mean = base.intervals.reduce((s, x) => s + x.rt, 0) / base.intervals.length;
    expect(half.intervals[0].rt).toBeCloseTo(mean + 0.5 * (base.intervals[0].rt - mean), 9);
    expect(half.totals.pf).toBeLessThan(base.totals.pf);
  });

  it('throws for a day outside the file', () => {
    expect(() => solveDayDetail(highs, [file], P, '2026-01-05')).toThrow('No prices');
  });

  it('runs through the pool and is cached', async () => {
    let posts = 0;
    const factory = () => {
      const w: WorkerLike = {
        onmessage: null,
        onerror: null,
        terminate: () => {},
        postMessage: (m) => {
          posts++;
          setTimeout(() => w.onmessage?.({ data: { id: m.id, ok: true, value: runTask(highs, m.task) } }), 0);
        },
      };
      return w;
    };
    const solver = createSolver({ factory, size: 2, load: async () => file, version: 't' });
    const a = await solver.runDay(P, '2025-03-04');
    expect(a).toEqual(solveDayDetail(highs, [file], P, '2025-03-04'));
    expect(await solver.runDay({ ...P }, '2025-03-04')).toBe(a);
    expect(posts).toBe(1);
  });
});
