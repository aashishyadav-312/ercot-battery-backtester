STATUS: done

V8 Step 0, Dec 12, 2026.

- Branch `v8` created from `v7` (215710e). This step's branch `v8-0-foundation` merges into it.
- Added `docs/PLAN_V8.md` (copy of the plan), `docs/v8-baseline.md`, and marked V8 "in progress" in `docs/PLAN_INDEX.md`.
- Baseline measured on `v7`: `npm test` 1292 pass (1 skipped), `pytest` 194 pass, main chunk 1,083.45 kB (358.94 kB gzip).
- No app code changed. Nothing on `main` changed. `/v8/` is built by the existing deploy workflow (N >= 7).
- Decision: the Learn tab stays until Step 5 (the plan's shell step); Step 0 does not touch it.
