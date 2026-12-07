// The work one solver worker does for one message. Kept apart from worker.ts so tests can run the
// exact same code in-process with a fake worker.
import type { Highs } from 'highs';
import { solveDays, type CustomParams, type PriceTransform, type RunChunk } from '../../custom/runner';
import type { PriceFile } from '../../custom/prices';
import { solveDayDetail, type DayDetail } from './day';
import { scaleDay } from './whatif';

export type SolveTask =
  | { kind: 'chunk'; params: CustomParams; files: PriceFile[]; from: string; to: string; spreadScale: number }
  | { kind: 'day'; params: CustomParams; files: PriceFile[]; date: string; spreadScale: number };

export type TaskResult<T extends SolveTask> = T extends { kind: 'chunk' } ? RunChunk : DayDetail;

export function spreadTransform(s: number): PriceTransform | undefined {
  return s === 1 ? undefined : (prices) => scaleDay(prices, s);
}

export function runTask(highs: Highs, t: SolveTask): RunChunk | DayDetail {
  const transform = spreadTransform(t.spreadScale);
  if (t.kind === 'chunk') return solveDays(highs, t.files, t.params, { from: t.from, to: t.to, transform });
  return solveDayDetail(highs, t.files, t.params, t.date, transform);
}

/** Message protocol between the pool and a worker. */
export type PoolRequest = { id: number; task: SolveTask };
export type PoolReply = { id: number; ok: true; value: unknown } | { id: number; ok: false; message: string };
