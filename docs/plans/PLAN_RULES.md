# Chargeline version rules (V7 and later)

*Written Dec 12, 2026. V7 Step 0 saves this file as `docs/PLAN_RULES.md` on branch `v7`. Every later version inherits it,
because each version branch starts from the one before it. Every session reads this file and its own version plan.*

**What Chargeline is becoming.** A free, instant, link-shareable answer to the question ERCOT storage professionals ask
every week: "Is this node worth a battery, will its edge last, and how bad can it get?" Built for developers, asset
managers, acquirers and lenders. Not for students, not for traders. Source: the Dec 12 customer discovery doc
(https://claude.ai/artifact/AdU1nrmcaN6soEonnm3S26).

---

## The five product rules

1. **Answer a question someone is paid to answer.** Every new screen names its user (developer, asset manager, lender,
   acquirer, large-load developer) and its question in its first line. A feature that serves no one on that list goes.
2. **Fewer places, deeper answers.** Each version removes or merges at least one feature that does not serve those users.
   Navigation gets shorter, never longer. A new page must replace or absorb an old one, or earn a place in the plan.
3. **Keep the beauty.** Keep the Chargeline theme exactly (tokens, fonts, cards, the Texas map), and keep and add
   animations and simulations where they help someone understand a number: month play, day replay, resampled years
   falling into a range. Every animation has a still version under `prefers-reduced-motion`.
4. **History, ranges, never forecasts.** Numbers come from past prices and public data. A range from resampled history is
   called a range, with its method one click away. Never "forecast" or "prediction" (V13 is the one scored exception and
   says so). Caveats sit beside the numbers they qualify.
5. **Fresh or flagged.** Every page that shows market data shows "Data through <date>". Data older than 45 days shows a
   yellow note.

---

## Site layout and deployment (set up once in V7 Step 0)

| Address | Built from | Changes when |
|---|---|---|
| `https://aashishyadav-312.github.io/ercot-battery-backtester/` | redirect to `/v13/` (since Dec 22, 2026) | only when the user asks |
| `/v5/` | branch `main` | never in these plans |
| `/v6/` | branch `v6`, with `data-prices` | never in these plans |
| `/v7/`, `/v8/`, ... `/vN/` | branch `vN` | every push to `vN` |
| `/data/` | branch `data-live` (shared by v7 and later) | every refresh |

- **Root opens `/v13/`** (the user switched it from `/v6/` on Dec 22, 2026). No plan changes the root redirect, merges app code into `main`, or changes v5 or v6.
- **One change to `main`, once.** V7 Step 0 changes only `.github/workflows/deploy.yml` on `main` so that it builds
  every branch named `v<N>` with N of 7 or more into `/v<N>/`, and copies branch `data-live` into `/data/`. The user
  pre-approved this workflow-only change (Dec 12). After it, no version needs `main` again: a new `v8` branch is
  picked up by name.
- **Shared data.** Versions from v7 on read node prices and every new data file from `/data/` (env `VITE_DATA_URL`), not
  from a per-version copy. This keeps the site under the GitHub Pages 1 GB limit as versions pile up.
- **Each version branch starts from the previous version's branch** after its final review: `v8` from `v7`, `v9` from
  `v8`, and so on.

### The data contract (`data-live` branch, served at `/data/`)

Append-only. A file's shape never changes once published; a new shape gets a new file name. Older versions keep working.

```
meta.json                        { generated, through: { prices, nodeRuns, fleet?, queue? } }   dates YYYY-MM-DD
prices/nodes/index.json          same shape as v6 (format, generated, years{...})
prices/nodes/<YEAR>/<LOC>.ebp    EBP1, exactly as data/price_files.py writes it
prices/nodes/stats_<YEAR>.json   same shape as v6
runs/...                         V7: all-node results by year and duration
reports/...                      V7: node report inputs
assets/...                       V7: batteries operating and queued
fleet/...                        V8: monthly fleet scorecard
digest/...                       V9: weekly digest and feeds
congestion/...                   V12
track/...                        V13
```

Every data file carries `generated`, `source` (URL or report id) and `asOf`. Every Python script that writes one is
deterministic (same inputs, same bytes) and has a test on a tiny synthetic input.

Local dev: `git worktree add .data-live data-live`. `web/scripts/copy-data.mjs` copies `.data-live/` to
`web/public/data/live/` when it exists. In the app, the data base is `import.meta.env.VITE_DATA_URL ??
\`${import.meta.env.BASE_URL}data/live/\``. Never hard-code `/ercot-battery-backtester/`.

---

## How a version runs

- A version is a set of numbered steps in waves. Steps in one wave run at the same time, each in its own thread on
  **Sonnet 5.5, high**. A wave starts only when every step of the wave before shows `STATUS: done` in its progress note.
- The last step of every version is the **final review on Opus 5.5, high or extra high**. It fixes what it finds, runs
  everything, writes release notes and confirms the version is live at `/vN/`.
- **No approvals needed.** Each step merges its own pull request into `vN` when its gates and CI pass. The final review
  merges its fixes too. Nothing waits for the user except the Stop list.

### Autonomy

- Work without asking. Decide naming, layout, copy, test design and small refactors yourself. Write each real decision in
  one line in your progress note and move on.
- **Stop list.** Stop and ask only for: a paid API or service; a missing secret; any push to `main` (other than the one
  V7 Step 0 change); a force-push to a shared branch; deleting or reshaping a published data file; a market rule you
  cannot source; sending email to real people for the first time (V9).
- If one part is blocked, finish everything else, write the gap in your progress note, and continue.
- **Resume rule.** On start, if `docs/vN-progress-<S>.md` exists with `STATUS: partial`, continue from it. Before you run
  out of budget, commit, push, and write `STATUS: partial` with the exact next actions.

### Scope

- Do your step only. Edit only the files your step owns (each plan has a File ownership table). If you must touch another
  file, make the smallest additive change and say so in your progress note.
- Reuse before you write: grep for existing cards, charts, hooks and helpers. Never make a second version of something
  that exists (one scenario type `CustomForm`, one solver pool `web/src/v6/solve`, one price loader `web/src/v6/prices`,
  one chart card `web/src/v6/ui/ChartCard.tsx`).
- Removing a feature is part of the job when your step says so: delete the code, its route (redirect the address, query
  kept), its copy and its tests, in one commit named `Remove <feature>` so it is easy to revert. List removed tests and
  why in the progress note.
- No new dependency unless the step cannot be done without it.

### Honesty

- No result number is typed in the UI. Values come from data files or config. `web/src/shell/numbers.test.ts` enforces
  this: extend its file list to your new screens, never weaken it. Input bounds and defaults go in config modules.
- Every market rule or industry convention (DSCR, SB 6 thresholds, RTC+B date) lives in a config file with a source URL
  and an as-of date. Unverified: `assumption: true`, and the UI says "assumption".
- Use "backtest", "range from past years", "estimate from public data". Never "forecast" or "prediction" (except the
  scored V13 range, which says what it is).
- **P-value convention (finance).** P90 is the downside case: 90% of resampled years earned at least this (the 10th
  percentile). P50 is the median. P10 is the upside case (the 90th percentile). Label them "P90 (downside)", "P50",
  "P10 (upside)" the first time on each screen.
- No FIXTURE data in the build. `web/scripts/check-no-fixture.mjs` must pass.

### Look and feel

- Existing tokens in `web/src/theme` and `web/src/styles`, existing Mantine setup, existing parts. No new colours, fonts,
  icon sets or UI libraries. Dark and light both work.
- Copy: plain words, short sentences, no em dashes, no hype. Tab and view labels are one or two words. Every chart has a
  one-line "what this shows" under its title.
- Accessibility: visible focus, 44 px touch targets, 4.5:1 text contrast, reduced motion respected, keyboard reachable.
- Works at 360 px wide. Controls stack above charts on narrow screens.

### Spend time and compute carefully

- Read only: this file, your version plan's top sections and your step, and `docs/vN-baseline.md`. Grep before opening
  files. Do not read older plans.
- While working, run only the tests for files you touched (`npx vitest run src/v7/report`, `pytest tests/test_x.py`).
- Screenshots: at most 2 per UI step, at the end, saved outside the repo. Never commit images.
- Long data jobs: benchmark one unit first (one month, one node-year), write the timing in your progress note, then run.

### Gates (before any merge into vN)

From `web/`:

```
npx tsc --noEmit
npx vitest run <the test files you added or changed>
npm run build
node scripts/check-no-fixture.mjs
```

Python steps also run `pytest <your test files>` from the repo root.

### Git (how work reaches /vN/)

```
git fetch origin
git checkout -b vN-<S>-<slug> origin/vN          # never vN/<S>: a branch vN exists, so vN/... is not a valid ref
# work, commit, push your branch about every 20 minutes
git fetch origin && git merge origin/vN          # bring in other steps' work, rerun the gates
git push -u origin vN-<S>-<slug>
```

- Open a pull request from your branch into `vN` (not `main`), titled `vN Step S: <what>`. When CI is green, merge it
  yourself with a merge commit (`gh api -X PUT repos/aashishyadav-312/ercot-battery-backtester/pulls/<n>/merge
  -f merge_method=merge`). The user pre-approved these merges.
- If the merge is refused because `vN` moved, merge `origin/vN` again, rerun the gates, push, retry. Up to 5 times.
- Never push to `main`. Never force-push `vN` or `data-live`. Never print or commit `.env`.
- After the merge, check the deploy: `gh api repos/aashishyadav-312/ercot-battery-backtester/actions/workflows/deploy.yml/runs?per_page=1`.
  Then open `/vN/` and confirm your change is there. If a run failed because of your change, fix it in the same session.

### Progress note

`docs/vN-progress-<S>.md`, 30 lines or fewer. First line `STATUS: done`, `STATUS: partial` or `STATUS: blocked`. Then:
what changed, decisions, tests added or removed, what is unverified, timings for data jobs, and the `/vN/` address to see it.

---

## The final review step (same in every version; Opus 5.5, high or extra high)

1. Read the whole `vN` diff against the previous version's branch. Fix what is wrong. Look hardest at: numbers that
   disagree between screens for the same node, year and battery; P-value labels; "Data through" dates; anything that says
   or implies a forecast; removed features that still have links, tour steps, search entries or glossary terms.
2. Walk `/vN/` once per tab at desktop and 360 px, dark and light (Playwright, `deviceScaleFactor: 1`). Fix layout breaks,
   focus, contrast and reduced motion. Check that every old address in the version's redirect table lands correctly.
3. Run the full suites once: `npm test` (not bare vitest: `pretest` copies data), `npm run build`, `pytest`. Fix failures.
4. Remove code nothing references any more. One commit, easy to revert.
5. First load: Home must not pull the solver, the map, price files or report data before they are needed. Note the
   main bundle size before and after.
6. Docs: `docs/vN-release-notes.md` (new, moved, removed, known gaps, how to see it) and the Method page updated for
   anything new.
7. Merge into `vN`, wait for the deploy, confirm `/vN/` serves the new build (check one new feature in the browser).
8. Update the version table in `docs/PLAN_INDEX.md` (status `live`, date, release-notes link).
9. Report to the user in 5 lines or fewer: the `/vN/` link, what is new, what was removed, known gaps, and that the next
   version can start.

---

## Kickoff prompts (the coordinator pastes these when starting threads)

**Step 0 of a version** (attach the version plan)

```
Repo: aashishyadav-312/ercot-battery-backtester. The attached file is PLAN_V<N>.
Read docs/PLAN_RULES.md on branch v<N-1> (or the copy attached), then the plan's top sections and Step 0. Do Step 0 only.
Work without asking. Merges into v<N> are pre-approved. Never push to main (V7 Step 0's deploy.yml change is the one exception).
Write decisions in docs/v<N>-progress-0.md. Stop only for the Stop list.
```

**Any other step** (replace N and S)

```
Repo: aashishyadav-312/ercot-battery-backtester. On branch v<N>, read docs/PLAN_RULES.md, docs/PLAN_V<N>.md (top sections,
File ownership and Step <S>) and docs/v<N>-baseline.md. Do Step <S> only. Work without asking.
When the gates pass, open a PR into v<N>, merge it yourself when CI is green, confirm /v<N>/ shows it, and finish.
Write decisions in docs/v<N>-progress-<S>.md. Stop only for the Stop list.
```

**Final review** (Opus 5.5, high or extra high)

```
Repo: aashishyadav-312/ercot-battery-backtester. On branch v<N>, read docs/PLAN_RULES.md ("The final review step") and
docs/PLAN_V<N>.md, then every docs/v<N>-progress-*.md. Do the final review. Fixes and merges into v<N> are pre-approved.
Do not touch main or the root redirect. Finish with the 5-line report.
```
