STATUS: done

V7 Step 0 (foundation), Dec 12, 2026. See it at https://aashishyadav-312.github.io/ercot-battery-backtester/v7/

What changed
- Branch `v7` from `v6`; plans saved as `docs/PLAN_RULES.md`, `docs/PLAN_V7.md`, `docs/PLAN_INDEX.md`; `docs/v7-baseline.md`.
- Branch `data-live` (orphan) seeded: `prices/nodes/**` copied byte for byte from `data-prices`, `meta.json` (through.prices 2026-12-05), `README.md` with the append-only contract. Served at `/data/`.
- `web/src/v7/data/live.ts` (+ tests). `v6/prices/index.ts` and `v6/atlas/stats.ts` read node files through it. `copy-data.mjs` copies `.data-live/` to `public/data/live/`, no longer `.data-prices`.
- `ci.yml`, `preview.yml` trigger on `v[0-9]+`. Preview pill and noindex on any non-root base.
- `deploy.yml` on `main` (PR #70, merged): shared `/data/`, every `v<N>` branch (N >= 7) into `/v<N>/`, size guard. Existing steps untouched; new steps are continue-on-error.

Decisions
- `liveUrl` is synchronous and adds `?v=<generated>` once `meta.json` has been read; anything that fetches awaits `loadMeta()` first (never rejects, so a site without `/data/` still works).
- `v6/atlas/stats.ts` changed too (additive): the stats files moved with the node files, so leaving it would break Atlas volatility metrics.
- `deploy.yml`: each version builds in a separate `bash` process (not a `||` subshell, where `set -e` is ignored).

Tests: added `v7/data/live.test.ts` (9); updated `v6/prices/prices.test.ts` and the preview rule test. Full `npm test` 1166 pass, `pytest` 147 pass.

Verified live: `/data/meta.json` and `/data/prices/nodes/index.json` serve; `/v7/` shows the Preview pill and loads `AEEC` 2025 from `/data/prices/nodes/2025/AEEC.ebp`; `/v6/`, `/v5/` and the root unchanged (root still redirects to `/v6/`).

Unverified: the deploy ran once with only `v7` present; a failing second version has not been exercised.
