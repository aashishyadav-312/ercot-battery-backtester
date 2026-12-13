STATUS: done

V12 Step 3 (Dec 13, 2026): node association and publish. Branch `v12-3-associate` off `v12` (3c5a365).

What changed
- `model/congestion.py` (new): the association exactly as in PLAN_V12 "Shared contracts" (`basis = node - hub`, `lift`, `share`, `contribution = lift x share`, constraints with at least 20 binding hours, top 3 by absolute contribution, sign kept), `constraint_year` (monthly hours, shadow prices, day-ahead hours), `binding_matrix`, and the project match (`station_counties`, `constraint_counties`, `match_projects`).
- `scripts/build_congestion.py` (new): reads the price files on `data-live`, the constraint caches and `tpit_projects.json`; writes `congestion/` on `data-live`. `--current-year` rebuilds only the newest price year (the refresh). Deterministic; about 20 s for all five years with the caches.
- `scripts/refresh_live.py`: `--congestion` (after prices) and `--congestion-only`: fetch constraints for the year, refresh TPIT (a failure keeps the old list and is printed), rebuild the newest year, stamp meta. `docs/data-refresh.md` has the section.
- Tests: `tests/test_congestion.py` (11: one constraint drives a node and another does not, sign, tie order, gaps, Central months, DST-edge month, interface, project rules), `tests/test_build_congestion.py` (2: files, shapes, determinism, past years kept), 4 added to `tests/test_refresh_live.py`. `pytest` 298 pass (271 + 27). Web untouched.

Published on `data-live` (commit b5ca7b8, deploy not run: `/data/congestion/...` appears after the next deploy)
- `congestion/index.json`, `constraints_<2022..2026>.json`, `nodes_<2022..2026>.json`, `projects.json`, about 1.7 MB in all, `meta.json` `through.congestion` = 2026-12-12, `generated` 2026-12-13. Shapes are the ones Step 4 coded against; extras: constraint `fromStation`, `toStation`, `interface`, `daHours`; project `from`, `to`.
- Counts: constraints with 20+ binding hours: 2022 155, 2023 153, 2024 173, 2025 205, 2026 221. Nodes with an association: 2022 428/430, 2023 484/486, 2024 527/567, 2025 633/641, 2026 775/775 (the rest have no constraint that moves their basis by 0.10 $/MWh).
- Projects: 1,242 of 1,918 TPIT projects match at least one constraint (261 by element, the rest by county), 184 of 486 constraints have a match.

Decisions
- Binding in an interval = at least one SCED run in the 15-minute interval had a positive shadow price. Constraint months are Central; a "year" is a Central calendar year, the same as the price files.
- Floors the plan did not give: a node needs 40 binding intervals (10 hours) and one non-binding interval for a pair, and a pair must move the average basis by at least 0.10 $/MWh. They keep noise out; both are constants at the top of `model/congestion.py`.
- Node `hours` = 15-minute intervals with a basis in which the constraint had a binding run, x 0.25. It can be larger than the constraint's `hoursYear` (runs x 5 minutes). The UI should not put the two side by side.
- County rule: the constraint files carry no county, so a station's county comes from single-county TPIT projects at that station plus ERCOT unit codes with a county (`results/v8/fleet/ercot_units.json`); a station code that matches stations in more than 2 counties is ambiguous and gets none. County matches also need project kV at least the constraint's kV (a 69 kV project does not relieve a 345 kV element). 75 of 186 constraints with stations in 2025 got a county; 67 matched a project by element.
- Interface constraints (WESTEX, NELRIO, NE_LOB, HMLTN, PNHNDL, ...) have no stations, so they match no project (`interface: true`). Contingency names (like `DBAKCED5`) are not station names and were not used.
- `through` for a year = the later of the last binding row and the price index's `through`; the node file's `asOf` is the earlier of that and the price `through` (2026: constraints Dec 12, nodes Dec 10).
- The TPIT results file is rewritten in the checkout by the refresh but not committed: `congestion/projects.json` is fresh on `data-live` either way.

Sanity: top five premium nodes (reports/top.json, Dec 2026)
- BRP_PBL1_RN and BRP_PBL2_RN (Maverick County, South): 2026 NLARSW_PILONC1_1 (Dimmit County, next door) then NELRIO (Rio Grande Valley interface). Plausible, same region. 2025: HARGRO_TWINBU1_1 (Tom Green, West Texas) first, not plausible by distance; it binds in the same hours the South basis is high, which is association, not cause.
- RHESS2_ESS1 (Williamson, South): 2026 1715__B, 1545__A, SEA_AAT1, counties unknown. 2025 is dominated by a few extreme intervals: 1680__A (RRWES_GEORSO, Williamson County, plausible) binds 29 hours yet has lift $6,558 and a contribution of 21.7; HAINE__LA_PAL1_1 (Rio Grande Valley) is not plausible. Spiky nodes make the `lift x share` ranking sensitive to a few intervals. Step 6 should read these sentences with that in mind; the UI should keep "associated with".
- SWEC_G1 (Martin County, West): 2026 6945__A (MGSES_CATSW, Mitchell County, next door), then 6437__F. Plausible. 2025: 15060__B VEALMOOR_KOCHTAP (West Texas).
- MCDLD_FCSBW1 (West, no county): same constraints as SWEC_G1 in the same order.
- One value checked by hand in pandas from the price file and the cache: BRP_PBL1_RN 2025 HARGRO_TWINBU1_1 lift 29.59, share 0.11675, contribution 3.455, 1,022.75 h; the file says the same.

Not verified / for Step 6 and Step 4
- Hubs and zones get no entries (basis is zero by definition); nodes without an association are absent from `nodes_<YEAR>.json`.
- Missing hourly SCED files (Step 1 caveat) mean some binding hours are not counted, which biases `share` slightly low in 2022.
- County matches can be many per constraint (up to about 25); the UI should show element matches first and cap the rest.
- Project dates were not compared with the TPIT workbook here (Step 6).
STATUS: done
