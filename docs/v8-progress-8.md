STATUS: done

# V8 follow-up: battery names and owners (Dec 12, 2026)

Branch `v8-8-owners`, merged into `v8`. Fixes the V8 known gap: 157 of 280 batteries (45% of MW) had no owner, county or
position.

## Result (September 2026 scorecard, 280 batteries, 21,787 MW)

| | Before | After |
|---|---|---|
| Linked to an EIA-860M unit (owner, county, site, MWh) | 123 batteries | 207 batteries, 79% of MW |
| Named (EIA unit or ERCOT's own project name) | 123 | 261, 94% of MW |
| With an owner (EIA owner, else the queue's owner of record) | 123 | 242, 91% of MW |
| Still only the ERCOT code | 157 (45% of MW) | 19 (6.5% of MW) |
| "Likely" (medium confidence) among the named | n/a | 14 (4.4% of MW) |

Resource map (342 resources): EIA 243 (was 146), named 313, with an owner 292.

## How (no guessing: every link is a record, a rule and a test)

The key source is ERCOT's own. `data/fetch_ercot_units.py` writes `results/v8/fleet/ercot_units.json` (committed) from:

1. **Settlement Points List** (NP4-160-SG), `Resource_Node_to_Unit`: resource node to its substation (JAR_RN -> JAR).
2. **CDR report**, sheet Unit Details (Dec 2025) and the **Co-located Battery Identification Report** (Nov 2026, sheet
   Co-located Operational): unit codes are substation + unit (JAR_BES1), with ERCOT's project name ("JARVIS BESS U1"),
   county, INR and MW. So the node's substation gives the battery's name and county from ERCOT itself.
3. **GIS reports**, all 96 monthly workbooks ERCOT still lists (2018 to Nov 2026): battery projects with INR, name,
   interconnecting entity (owner of record), county, MW, and energization, synchronization and commercial operation dates.

Rules (`scripts/build_resource_map.py`, header rules 4 to 6):

- Rule 4, substation: CDR battery rows at the node's substation give name and county (confidence high). A substation with
  only solar or wind rows gives the county and the site's name.
- Rule 5, queue project: the CDR row's INR, or a project in the same county sharing a distinctive word with the name or the
  site. A plant newer than the CDR links to a commissioned project only when its prefix abbreviates the name (TSECA ->
  Tierra Seca, QTUM -> Quantum), MW within 1.5x (1.25x for a 3-letter prefix), one entity: confidence medium (high when the
  ERCOT substation county agrees through the site name).
- Rule 6, EIA unit: an unused EIA operating unit in the same county, MW within 2x, sharing a distinctive name word with the
  ERCOT or queue name, or with the queue entity in its owner (Jarvis BESS -> entity SMT Ironman BESS LLC -> EIA "SMT
  Ironman Battery Storage Plant"). A word in more than 5 EIA names (Regis, SMT, Creek) does not link on its own. A unit two
  plants claim goes to neither; near-ties go to neither.
- Check against the existing 120 name-rule and hand matches that have a CDR name: none disagrees on the name; 4 differ on
  county across a county line (Gomez, Goodwin, Lyssy, Worsham), names agree, kept.
- Two hand overrides added with sources (`scripts/fleet_overrides.json`): Notrees and High Lonesome, wind-hybrid batteries
  whose CDR county and EIA county differ because the wind farms span two counties. Overrides can now also set an ERCOT-only
  identity (`ercot`), with a source.

The new EIA links and the ERCOT-only names were reviewed by hand, with soc-to-EIA-MWh outliers checked; the
entity-based links are all ERCOT queue entity = EIA owner LLC (GulfStar Power for Photon, Old 300 Storage Center for
Buffalo Creek, Citadel BESS LLC for Holy ESS, Sealy Power for Walstrom, BT Cunningham Storage for Turquoise, ...).

## Data files

- `fleet/<M>.json` and `fleet/assets/<ID>.json` gain `identity` ("eia", "ercot" or null), `confidence` ("high",
  "medium" or null) and `inr`. `name` is the EIA unit, else ERCOT's name, else the code; `owner` is the EIA owner, else the
  queue entity. `matched` still means "linked to an EIA unit". All 10 months rebuilt (`build_fleet --month`); dollars are
  unchanged, capture moved slightly for the 47 batteries whose duration now comes from their EIA MWh (Sept median capture
  0.336 -> 0.334).
- Only EIA-linked batteries are on the Nodes map and node reports (the join is by EIA unit name), so the new 84 EIA links
  put those batteries there too. ERCOT-only names have the node's position when the geo index has it.

## App

Battery page: "Named from ERCOT records; no EIA-860M unit, so size is from telemetry" or "Likely match (...)" for medium.
Caveat text explains the sources. CSV adds `name_source`, `name_confidence`.

## Still unmatched (19 batteries, 1,412 MW in Sept)

HEN_RN (300 MW), CLT_RN, SLK_BESS_RN, CAST_ESS_RN (200 each), ARY_BESS_RN (180), AMAD_ESS_RN, HNY_COMB_RN and about a dozen
9.9 MW sites. No ERCOT record found at their substations (newer than the Dec 2025 CDR and not co-located), no commissioned
queue project their code abbreviates, and web search finds no public list of ERCOT resource codes. The June 2026 CDR is not
on ercot.com; the next CDR (expected late December 2026) should name most of them: rerun the two commands in
`docs/data-refresh.md` ("Battery names and owners").
