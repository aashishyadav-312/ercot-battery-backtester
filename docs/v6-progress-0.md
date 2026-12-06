STATUS: done

Owner decision (Dec 6): nothing goes to main until every v6 step is done. So there is no /v6/ preview on GitHub Pages yet:
the deploy change waits on branch `v6-0-deploy` (not merged, no PR), and `preview.yml` was left out because it only
re-runs main's deploy. CI still runs on every push to `v6`. To see v6 now, build it locally (see below).

What changed
- `docs/PLAN_V6.md` saved on `v6`. `docs/v6-baseline.md` written from the code on main 785a567.
- `web/vite.config.ts`: `base` reads `VITE_BASE` (default `/ercot-battery-backtester/`). A small plugin adds `<meta name="robots" content="noindex">` only when the base ends in `/v6/`.
- No hard-coded `/ercot-battery-backtester/` paths needed replacing: the only hits are absolute canonical, og and twitter URLs in `index.html` (allowed) and source links in a rules JSON.
- Header: "Preview" pill beside the logo on the `/v6/` build only (`v6/config/preview.ts`). Support button replaced by Book a call (`v6/contact/BookCall.tsx`, link from `v6/config/contact.ts`).
- Footer: Support link replaced by Book a call. About: new line and Book a call button, then a small "Support the project" link that opens the existing Support popover (`SupportButton variant="link"`, an additive prop).
- Tour: the last stop is now "Book a call" (anchor `book-call`).
- CI runs on push to `v6`.
- `deploy.yml` change is parked on branch `v6-0-deploy` (cut from main): builds `v6` into `web/dist/v6/` with continue-on-error; root steps untouched. Use it, plus a `preview.yml` that runs `gh workflow run deploy.yml --ref main` on push to `v6`, if a preview is wanted before release.

Decisions
- Step branches are `v6-<N>-<slug>`: git cannot have `v6` and `v6/...` branches together. Plan text updated to match.
- `V5_DEFAULT_ON` was already true on main, so item 3 was a no-op.
- Book a call has no breathing glow (the Support button had one), to keep the header calm.
- GoatCounter still loads on the preview (same host), so preview visits count too. Left as is.

Tests
- Added `v6/contact/contact.test.tsx` and a Header test. Updated tour tests for the new last stop.
- Touched suites pass with V4/V5 off and on (18 files, 137 passed). tsc and `npm run build` pass; a `/v6/` build was checked in a browser (pill, noindex, Book a call link, Support popover).

Unverified
- The parked deploy change has never run on GitHub.

How to see it locally
- From `web/`: `VITE_BASE=/ercot-battery-backtester/v6/ npm run build`, or just `npm run dev`.
