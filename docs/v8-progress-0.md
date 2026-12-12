STATUS: done

V8 Step 0, Dec 12, 2026.

- Branch `v8` created from `v7` (215710e). This step's branch `v8-0-foundation` merges into it.
- Added `docs/PLAN_V8.md` (copy of the plan), `docs/v8-baseline.md`, and marked V8 "in progress" in `docs/PLAN_INDEX.md`.
- Baseline measured on `v7`: `npm test` 1292 pass (1 skipped), `pytest` 194 pass, main chunk 1,083.45 kB (358.94 kB gzip).
- No app code changed. Nothing on `main` changed. `/v8/` is built by the existing deploy workflow (N >= 7).
- Decision: the Learn tab stays until Step 5 (the plan's shell step); Step 0 does not touch it.

Disclosure probe (for Step 1; Dec 12, 2026, with the cloud environment's ERCOT API secrets, nothing downloaded to the repo):
- Access works. `data.fetch_all_nodes.list_docs(api, "np3-965-er", from, to)` returns one doc per posting day (the 10 Dec 2026 posting
  holds operating day 10 Oct 2026, 60 days earlier). Same for `np3-966-er`. `download_docs` fetches it.
- NP3-965-ER day zip: 47.6 MB, 10 CSVs. The one to use: `60d_ESR_Data_in_SCED-<DD-MON-YY>.csv` (62 MB uncompressed; columns
  `SCED Time Stamp`, `QSE`, `Resource Name`, `Resource Type` = ESR, `Base Point`, `Telemetered Net Output`, `State of Charge`,
  `AS Awards NSPIN/RRSFFR/RRSPFR/RRSUFR/ECRS/REGUP/REGDN`, curves we drop). Times are local (CT), e.g. `10/11/2026 00:00:18`.
  Dropping the 35-point curve columns is essential: read with `usecols`. Budget: about 365 days x 48 MB, so run month by month.
- NP3-966-ER day zip: 9.9 MB. `60d_DAM_ESR_Data-<...>.csv` (1.2 MB) already carries `Settlement Point Name` (e.g. `ABINDUST_RN`),
  `Awarded Quantity`, `Energy Settlement Point Price` and every AS award with its MCPC per hour. So the resource-to-node map and the
  day-ahead revenue come from this file, and ancillary clearing prices are in it too. `60d_DAM_ESR_ASOffers` is not needed.
- Implication for the plan: Step 1 mapping is easy for the settlement point (from the DAM ESR file); the hard part is EIA unit
  matching. Real-time energy needs RT prices at those settlement points (already in `prices/nodes/`).
