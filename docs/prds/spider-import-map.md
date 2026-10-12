# Spider import map (W-31, W-32)

Every table of a Spider file (JSON export keys, also what the native .sprj decoder emits) and where it goes in the app. Code: app/src/io/spiderModel.js (`SPIDER_IMPORT_MAP`, one test asserts every key of `sprjKnowledge.js` is listed). Calculated columns (Plan, Total, Pes, Exp, Opt) are never imported; the app recomputes them. Resource costs are not copied into F32 entries (the rate card already carries them).

Totals: 19 schedule, 41 imported into models (31 + layouts, users, accessRights, accessRightsCont, areas, areasParams, pbs, pbsCont, pbsObjects, actionsLog), 105 parked (the 161 Spider JSON keys plus actionsLog, structure_3, structure_5 and structure_6, the four tables only the .sprj decoder fills). The real-file gate of the test fails when the decoder fills a table that is not in this map; its INFO line lists the parked tables that hold rows in the 159-file probe pack (reports 159, printTemplates 159, structure_5 / structure_6 155, assignsResourcesSkills 10, teamsCosts 7, trendsProbability, wbsMaterials, obsMaterials, monteCarlo, teamsMaterials 4 each). Test: `test:spider-import-tables`.

## Schedule (already imported before this work)

- project
- activities
- resources
- resourcesMults
- resourcesMultsCont
- resourcesSkills
- resourcesSkillsCont
- assignsHierarchy
- assignsResourcesMults
- links
- assigns
- weeks
- calendars
- days
- excepts
- calendarsExcepts
- wbs
- wbsCont
- wbsObjects

## Imported into the window models

| Table | Target |
|---|---|
| activitiesCosts | F32 cost entries (Fix, Hour inputs) |
| activitiesMaterials | F59 consumption on activities |
| materials | F59 materials |
| materialsCosts | F59 material price |
| resourcesCosts | F17 resource cost per hour |
| resourcesMaterials | F59 consumption per resource hour |
| costs | F32 cost components |
| matSets | F59 material sets |
| matSetsCont | F59 material sets |
| matCenters | F59 material centres |
| matCentersCont | F59 material centres |
| costCenters | F58 cost centres |
| costCentersCont | F58 cost centre members |
| resCenters | F17 resource group |
| resCentersCont | F17 resource group |
| userFields | F49 user fields |
| userFieldsValues | F49 user field values |
| fieldsEnumerableValues | F49 enumerated values |
| assignsCosts | F32 cost entries on assignments |
| assignsMaterials | F59 consumption on assignments |
| rbs | F21 RBS |
| rbsCont | F21 RBS nodes |
| rbsObjects | F21 RBS objects |
| obs | F21 OBS |
| obsCont | F21 OBS nodes |
| obsObjects | F21 OBS objects |
| mbs | F21 MBS |
| mbsCont | F21 MBS nodes |
| mbsObjects | F21 MBS objects |
| users | F74 organisation users (W-68): id = Code, name, role (RightCode starting `Admin` = admin, any other right = viewer), spiderRight, rightName, flags notify / sendWhole / remote (f_UseRemoteConnection) / openPortfolio (f_OpenPortfolio), folder, notes, addressIn, addressOut only where the file has the column; e-mail stays empty |
| accessRights | F74 `org.rights` (code, name) |
| accessRightsCont | F74: not read. No export we hold has rows and its columns are unknown; a warning says per-node grants were not imported |
| areas | F74 `org.areas` (code, name, conditions); no screen reads them yet |
| areasParams | F74 area conditions (field, comparison, bound) |
| pbs | F75 programme name (W-70, UNVERIFIED shape) |
| pbsCont | F75 PBS nodes nested by Level (UNVERIFIED shape) |
| pbsObjects | F75 programme members: project code under its PBS node, no schedule file bound, so each reads as a failed row until the planner binds one (UNVERIFIED shape) |
| teams | F51 teams |
| actionsLog | F31 `spiderLog` (time as ISO, person, action): Spider's change log kept as read-only history, the newest 500 rows (ASSUMED newest first, as the .sprj stores it; 4 probe files, 44 rows in the road project), a warning counts the rest. Nothing replays it |
| performance | F34 performance archive: one period per input time, activity rows only (volume, work load, actual cost); F46 reads it as actual cost |
| layouts | F72 Time x Location layouts (code and name only; PRD 18.13, shape assumed) |

Other details: `costs` -> F32 components (id sp_<code>, basis fixed, unit cost = Cost, funding when negative); `activitiesCosts` / `assignsCosts` only the Fix and Hour inputs; `materialsCosts` Fix summed into the material price; user field values only for activities (ObjType O); `teams` -> ext.F51.teams, TeamCode of an assignment -> ext.F11.asg team; obs / rbs / mbs -> F21 manual structures (tree from Level), activities in them get `a.struct`. Extras over 400000 characters are dropped whole with a warning.

## Parked, with the reason

| Table | Why |
|---|---|
| performanceInputSettings | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| activitiesMatSets | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| activitiesCenters | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| materialsPeriods | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| materialsPeriodsCosts | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| materialsAssigns | no window reads it yet; kept in the carried file for a lossless re-export |
| materialsAssignsCosts | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| resourcesMatSets | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| resourcesCenters | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| resourcesPeriods | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| resourcesPeriodsCosts | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| resourcesProduction | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| assignsResourcesMultsCosts | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| assignsResourcesMultsMaterials | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| assignsResourcesMultsMatSets | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| assignsResourcesMultsCenters | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| structure_3, structure_5, structure_6 | the structure tables (kind 118) of a .sprj that are not the WBS, OBS, MBS or RBS (one root row: Code, Name, Calen; structure_3 in 159 of the 159 probe-pack files, root `Project 1`; structure_5 in 116; structure_6 in 155). The decoder names a kind-118 table by position for the first two (WBS, OBS) and by the root name for the others: `All materials` is `mbsCont`, `All risks` is `rbsCont` (the RBS root, equal to Spider's own `rbs_cont` row in all 36 probes with an export; test-sprj-structures.mjs). Their meaning is not learned, so no window reads them; kept in the carried file |
| assignsResourcesSkills | skill assignments (a skill stands for a pool of resources). The decoder now tells them from multi-resource assignments by pool code and names the activity (OperCode, OperName, TeamCode), equal to Spider's own export on the probes (`test:sprj-assign-pools`). The app assigns the resources themselves, so it keeps no skill substitution; kept in the carried file |
| assignsResourcesSkillsCosts | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| assignsResourcesSkillsMaterials | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| assignsResourcesSkillsMatSets | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| assignsResourcesSkillsCenters | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| performanceCosts | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| performanceMaterials | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| performanceMatSets | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| performanceCenters | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| performanceActualMaterials | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| performanceActualMaterialsCosts | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reports | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsParams | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsFields | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsEVA | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsEVAParams | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsEVAFields | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsVariance | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsVarianceParams | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsVarianceFields | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsProbability | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsProbabilityParams | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| reportsProbabilityFields | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| trendsProbability | Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions |
| trendsProbabilityFields | Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions |
| trendsVariance | Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions |
| trendsVarianceFields | Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions |
| costsPeriods | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| matSetsCosts | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| userFieldsCalc | no window reads it yet; kept in the carried file for a lossless re-export |
| types | Spider screen or UI configuration with no window in the app |
| piquets | Spider screen or UI configuration with no window in the app |
| typesPiquets | Spider screen or UI configuration with no window in the app |
| scripts | Spider screen or UI configuration with no window in the app |
| formulas | Spider screen or UI configuration with no window in the app |
| filters | Spider screen or UI configuration with no window in the app |
| markers | Spider screen or UI configuration with no window in the app |
| standardFields | Spider screen or UI configuration with no window in the app |
| triggers | risk register tables; the risk window reads the Monte Carlo inputs of the activities |
| layouts | Spider screen or UI configuration with no window in the app |
| printTemplates | Spider screen or UI configuration with no window in the app |
| refBooks | Spider screen or UI configuration with no window in the app |
| interruptions | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| interruptionsCont | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| signals | Spider screen or UI configuration with no window in the app |
| signalsIntervals | Spider screen or UI configuration with no window in the app |
| overTimes | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| overTimesCosts | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| resOverTimes | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| assignsMatSets | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| assignsCenters | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| assignsPeriods | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| risks | risk register tables; the risk window reads the Monte Carlo inputs of the activities |
| risksPeriods | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| riskExcepts | risk register tables; the risk window reads the Monte Carlo inputs of the activities |
| risksExcepts | risk register tables; the risk window reads the Monte Carlo inputs of the activities |
| risksResourcesProduction | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| risksPeriodsCosts | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
| wbsCosts | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| wbsMaterials | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| wbsMatSets | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| wbsCenters | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| wbsFields | column layout of a Spider table |
| rbsFields | column layout of a Spider table |
| obsCosts | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| obsMaterials | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| obsMatSets | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| obsCenters | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| obsFields | column layout of a Spider table |
| mbsCosts | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| mbsFields | column layout of a Spider table |
| monteCarlo | Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions |
| monteCarloCosts | Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions |
| monteCarloMaterials | Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions |
| monteCarloMatSets | Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions |
| monteCarloCenters | Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions |
| statistic | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| statisticCosts | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| statisticMaterials | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| statisticMatSets | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| statisticCenters | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| areasStatistics | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| areasStatisticsParams | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| teamsCosts | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| teamsMaterials | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| teamsMatSets | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |
| teamsCenters | calculated roll-up (Plan / Total) of a structure or object; the app recomputes it |

TSV: a Spider TSV set now carries the model tables too (costs, materials, user fields, teams, structures; `MODEL_TABLES` in spiderSchema.js). Open: the TSV names of the matset / matcenter tables and of `performance` are not known, so a TSV set does not bring them.

Performance: `performanceCosts`, `performanceMaterials`, `performanceCenters` (per cost component, material, centre) stay parked: the activity row already holds CostFact, the F34 archive has no per-component actuals, and the centre rows are roll-ups.

Parked with no import yet, and why (checked against the five road demo exports and every column list in `sprjKnowledge.js`): `resourcesPeriods`, `resourcesProduction`, `overTimes`, `resOverTimes` (F57 periods.js), `interruptions` (F69), `costsPeriods`, `materialsPeriods`, `risks`, `triggers` hold no rows in any export we have, so their column names are unknown; importing them would be guessing. Import each when a sample file with rows exists (the reader goes next to the `performance` block in spiderModel.js). Notes live on the project row and the activities and already come with the schedule import.
Switch / Trigger already live on the activity (dph); `users` needs its own window.

## PRD section 6 names and what loads (W-31, W-32, 13 Oct 2026)

The parity PRD lists Spider's internal table names as "parked"; the JSON export and the .sprj decoder use the camelCase names of this page, and every line except `trend`, `typedescr` and `montecarlo` was already loaded. Crosswalk: `oper_cost` = activitiesCosts (F32), `res_cost` = resourcesCosts (F17 cost per hour; the rate card, not F32 entries), `costcenter` = costCenters (F58), `mat` / `oper_mat` = materials / activitiesMaterials (F59), `userfield` / `field` = userFields, userFieldsValues, fieldsEnumerableValues (F49), `assignteam` = teams and the TeamCode of assigns (F51, F11), `assignhier` = assignsHierarchy (schedule import). A native .sprj reaches the same models: `sprjToSpiderJSON` emits these tables and `spiderToProject` loads them (`test:spider-import-tables`, the 159-file probe pack, and a folder of 32 more local files).

Still parked, on purpose: `monteCarlo` (10,000 sample rows per run: ObjCode, StructCode, DurPlanD, f_InArea) and `trendsProbability` / `trendsVariance` (heads only: f_UniId, Code, Name) are results of Spider's own run. F43 / F60 keep a stored run per saved version (`risk-result`, stamped with the schedule it ran on) and F62 builds its trend from those versions, so a loaded Spider run would carry a stamp that matches no day-grid schedule. `types`, `risks`, `triggers` hold no rows in any export we have (columns unknown). The 10,000 samples are a ready reference distribution for a future Monte Carlo parity card.

Found on a real .sprj (a road project with an enumerable user field): the decoder read binary table-column bytes as enumerated values, the F49 piece went over the 400,000 character guard and the whole user-field model was dropped. `spiderModel.js` now skips an enumerated value that holds control characters or is longer than 200 characters and warns with the count (ASSUMED rule; the decoder itself is unchanged, its enum scan in `parseDictionaries` has no end marker for that file). Decoder side (13 Oct 2026, round 2): `sprj.js` `parseDictionaries` no longer runs past a missing `ff ff ff 7f` end marker; it stops at the first value with control characters (binary table data or the next entry) and keeps the clean values read so far. The defect file is an owner file (not in the probe pack, not readable offline here): none of the 345 readable .sprj has an entry without its marker and all 345 decode byte-identical before and after, so the guard is proven on a hand-built shape only (`test:sprj-enum-scan`).

## Native .sprj decoder: what it reads, 10 Oct 2026

Checked against the JSON exports of the same saved projects (`test-sprj.mjs`, 10 sibling pairs of the road demo, env `AIRL_SPRJ_DEMO_DIR`; skips without them).
Decoded (decoder gap fixed): assignment Number / Load / TeamCode; cost inputs Fix, Hour, PerVolume (tag 0x2001 is Fact, the cost row is `(blob[1] & 0xFFFF) - 0x3F00`, not the table order); user field definitions and values (dictionary entries whose caption tag precedes the code tag, tag >= 0xFC00); material rows (tag 0x7000 + material row: resourcesMaterials, activitiesMaterials, assignsMaterials, teamsMaterials, wbsMaterials, obsMaterials, materialsCosts); Cont tables out of the parent blobs (costCentersCont, resCentersCont, resourcesMultsCont with ContentCodes, resourcesSkillsCont, wbsObjects / obsObjects / mbsObjects with node Level).
Format limits (not stored in a .sprj, Spider calculates them): Plan / Total columns of cost rows at the state of the saved file, start and finish dates, DurPlan of a Productivity activity. A Productivity assignment may carry no Number tag; the decoder then leaves Number out (it does not invent 1).
Not decoded, no evidence yet: assignsHierarchy (derived from assigns and crews, 124 rows in the export), performanceMaterials (tag 0x7000 typ 1, meaning unclear), interruptionsCont.

W-70 / W-68 (2026-10-12): users, access rights, areas and the PBS are imported by `src/io/spiderOrg.js`, test `test:spider-import-portfolio`. Evidence: the five shipped demos carry one user, one area (2 conditions) and one access right, `accessRightsCont` empty, and NO pbs / portfolio table (not in the 142 learned keys either; `f_OpenPortfolio` is only a user flag). The pbs / pbsCont / pbsObjects shape is an assumption (like obs / obsCont / obsObjects) tested on a hand-built table: unverified against a real portfolio export. Not done: distribution and consolidation (GRP-002), per-node access grants, a screen for areas, showing the new user fields in F74.
