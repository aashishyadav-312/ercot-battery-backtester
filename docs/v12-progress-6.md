STATUS: done

V12 Step 6: final review (Opus 5.5). Branch `v12-6-review` off `v12` (68b6b0d). Release notes: `docs/v12-release-notes.md`.

What changed
- `model/congestion.py`: few-hours check (`steady`, `fewHours` on every node association; SPIKE_SHARE 0.5%, STEADY_KEEP 0.5);
  project match "failing that" is per constraint (county matches only for constraints no project names).
- `congestion/` on data-live rebuilt (commits 5619e3c, 4147b4e): nodes files gain `steady`/`fewHours`; projects.json 709 projects.
- Constraints view: "Worth most to relieve" tile (shadow price x hours, $ per MW) replaces the highest monthly mean; "Constraints
  through" chip; interface wording in project lists; method note (few hours, worth, gaps).
- Report section: few-hours note per row; print layout keeps three columns and breaks between rows.
- Method page: "Constraints and congestion" part. PLAN_INDEX: V12 live.

Checks (numbers in the release notes)
- Association by hand (SWEC_G1 2026, 6945__A) = file. Project dates: 1,242 of 1,242 match the October 2026 TPIT workbook.
- Walk: 13 views x 1280/360 x light/dark, no overflow or console errors; `b=` redirect lands on Constraints.
- Print: 13 reports, Letter and A4, all 2 pages or fewer (BRP_PBL1_RN was 3 on Letter).
- Tests added: few-hours (pytest), match rule updated, tile and value (model.test), interface wording, few-hours note and
  Constraints-through chip (Constraints.test).
