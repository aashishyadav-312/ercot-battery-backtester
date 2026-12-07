/// <reference lib="webworker" />
// One solver worker of the v6 pool: loads HiGHS (WebAssembly) as soon as it starts, then solves
// whatever chunk or day it is sent, one at a time. The pool terminates it to cancel a solve.
import highsLoader, { type Highs } from 'highs';
import wasmUrl from 'highs/runtime?url';
import { runTask, type PoolReply, type PoolRequest } from './tasks';

let highs: Promise<Highs> = highsLoader({ locateFile: () => wasmUrl });

self.onmessage = async (e: MessageEvent<PoolRequest>) => {
  const { id, task } = e.data;
  const post = (m: PoolReply) => self.postMessage(m);
  try {
    let solver: Highs;
    try {
      solver = await highs;
    } catch (err) {
      highs = highsLoader({ locateFile: () => wasmUrl }); // try loading again for the next task
      throw err;
    }
    post({ id, ok: true, value: runTask(solver, task) });
  } catch (err) {
    // A WebAssembly crash can leave the runtime unusable: load a fresh one for the next task.
    if (err instanceof WebAssembly.RuntimeError) highs = highsLoader({ locateFile: () => wasmUrl });
    post({ id, ok: false, message: err instanceof Error ? err.message : String(err) });
  }
};
