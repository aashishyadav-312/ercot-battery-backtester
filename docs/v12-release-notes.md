# Chargeline v12 release notes

v12 explains a node's premium. It shows which transmission constraints were binding when a node priced above its hub, how
often each one binds month by month, and which planned transmission projects may relieve it. It is for developers judging
whether a premium will last, and for traders and analysts as a reference. Public data has no shift factors for every node,
so the page always says "associated with" and never "caused by".

See it: https://aashishyadav-312.github.io/ercot-battery-backtester/v12/#/market/constraints and any node report, for example
https://aashishyadav-312.github.io/ercot-battery-backtester/v12/#/nodes/report?loc=SWEC_G1 (the bare link still opens `/v6/`;
`/v7/` to `/v11/` are unchanged). Branch `v12`. `/v12/` shows the Preview pill and `noindex`, like the other previews.

## New

- **Node report, "What drives this premium"**: up to three constraints per node and year (2022 to 2026), each with the $/MWh
  of average basis associated with it, binding hours by month as bars, and the planned projects that may relieve it (in-service
  date, kV, owner, status, and whether the project names the line or only shares a county). Hubs and zones say why they have none.
- **Market > Constraints** (`#/market/constraints`): tiles (most binding, worth most to relieve, constraints in play), a month
  player (Play, or a slider under reduced motion), the constraints that bound that month with hours, mean shadow price and a
  12-month sparkline, a Texas map where the nodes associated with the chosen constraint glow as the months play (orange above
  the hub, blue below) with the strongest named beside it, the chosen constraint's monthly chart and its projects. Address:
  `year`, `m=YYYY-MM`, `c=<constraint>`. The basis heatmap and monthly basis bars sit below, for the page's location.
- **Few-hours check** (added in the review): each association is computed again without the node's most extreme 0.5% of
  intervals (about 44 hours a year). When that keeps less than half of it, or flips its sign, the report row says "Mostly from a
  few extreme hours" and gives the steady value, so a premium made in a few hours is not read as a lasting one.
- Data: real-time binding constraints (ERCOT NP6-86-CD) and day-ahead shadow prices (NP4-191-CD) Jan 2022 to Dec 12 2026, and
  ERCOT's Transmission Project and Information Tracking report (October 2026, 1,918 projects). `refresh_live --congestion`
  rebuilds the newest year after prices. Help > Method has a "Constraints and congestion" part.

## Moved or removed

| Removed or moved | Old address | Now |
|---|---|---|
| Basis section of Market > Prices | `#/market?...&b=<loc>` | `#/market/constraints?...&b=<loc>`, query kept; Prices keeps a link |
| Market > Trends "Revenue stack by year" | | Battery > Run and Fleet asset pages split energy and ancillary services |

## Final review (Step 6) fixes

- **Highest shadow price tile.** It showed the highest monthly mean, which was always a constraint that hit ERCOT's price cap for
  minutes ($4,500 for 35100__A in Aug 2026, 0.1 h). Replaced by "Worth most to relieve": the shadow price summed over every hour
  a constraint bound, in $ per MW of extra room (2026: BRUNI_69_1, $372,216 per MW; 2025: HARGRO_TWINBU1_1, $964,112).
- **Spiky nodes.** RHESS2_ESS1 in 2025 had a Rio Grande Valley line as its top association, from a few extreme intervals. The
  few-hours check above flags it (contribution +$22.39/MWh, +$0.67 without the extreme intervals). Share of node top rows
  flagged: 2022 32%, 2023 68% (summer scarcity), 2024 32%, 2025 11%, 2026 19%. The plan's ranking is unchanged.
- **Interfaces.** WESTEX, NELRIO and other interfaces said "No planned project ... matches", which read as "nothing is planned".
  They now say ERCOT lists no lines for an interface, so nothing can be matched by name or county.
- **Two dates on Constraints.** The header's "Data through" is the price date (Dec 10); the view's chip said "Data through Dec 12"
  for the constraint files. It now reads "Constraints through Dec 12, 2026".
- **Print.** The report printed on three Letter pages for BRP_PBL1_RN: the new section stacked into one column on paper and moved
  whole to page two. It now keeps three columns and breaks between rows. 13 reports checked on Letter and A4: all 2 pages or fewer.
- **County matches.** The plan matches by county only "failing that", but the build added county matches beside element
  matches, so a 138 kV line in Harris County listed up to 212 "may relieve" projects. County matches now apply only to
  constraints that no project names: 709 projects listed (was 1,242), 150 constraints matched by element and 34 by county
  only, never both. The same 184 constraints have a match.
- Causal wording: one hub sentence said "see what drives its premium"; now "the constraints associated with its premium". The
  section title "What drives this premium" is the plan's and stays; everything under it says "associated with".

## Checks

- **One association by hand** (SWEC_G1, 2026, 6945__A), recomputed in pandas from the price files and the constraint cache:
  lift $22.252, share 0.08345, contribution $1.857, 689 h. The file says the same. (Step 3 checked BRP_PBL1_RN 2025.)
- **Project dates**: all 1,242 matched projects compared with the October 2026 TPIT workbook (projected or actual date, by
  project number): 0 mismatches.
- Walked 13 views at 1280 and 360 px, light and dark (360 px with reduced motion): no sideways scroll, no console errors. The
  old `#/market?...&b=` address lands on Constraints with its query.
- Full suites: npm test 1,543 pass, pytest 299 pass, build clean (main chunk 1,235.64 kB, Step 4 had 1,232.42 kB). No fixture
  data in the build.
- First load: initial JS 1,334 kB (v11 1,330 kB; the extra is the Constraints route and Method text). Home loads no congestion,
  solver, map or price files.

## Known gaps

- Associations are statistics over 15-minute intervals, not shift factors; a constraint far away can rank when it binds in the
  same hours as a node's high prices (BRP_PBL1_RN 2025: a West Texas line).
- ERCOT's archive lacks some hourly SCED files. Hours with no binding row count as not binding: 18% of 2022 hours, 14% of 2023,
  7% of 2024, 3% of 2025 and 6% of 2026 have none (some are truly quiet hours). Binding hours and shares can run low there.
- Interface constraints (WESTEX, NELRIO, NE_LOB, HMLTN, PNHNDL) match no project: ERCOT's data lists no lines for them.
- A line that no project names can still have many county matches (up to 88 in Bexar County); the list shows 2 or 3 before
  "Show all". A county match is a lead, not a study.
- Node `hours` (15-minute based) and a constraint's binding hours (5-minute runs) are counted differently and are not shown
  side by side.
- TPIT is the October 2026 report (ERCOT's newest on Dec 13); 72 Planned projects have a passed date and no actual date and are
  marked "date passed, not confirmed".
