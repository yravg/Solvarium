# Spider import map (W-31, W-32)

Every table of a Spider file (JSON export keys, also what the native .sprj decoder emits) and where it goes in the app. Code: app/src/io/spiderModel.js (`SPIDER_IMPORT_MAP`, one test asserts every key of `sprjKnowledge.js` is listed). Calculated columns (Plan, Total, Pes, Exp, Opt) are never imported; the app recomputes them. Resource costs are not copied into F32 entries (the rate card already carries them).

Totals: 19 schedule, 39 imported into models (31 + users, accessRights, accessRightsCont, areas, areasParams, pbs, pbsCont, pbsObjects), 103 parked.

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
| performance | F34 performance archive: one period per input time, activity rows only (volume, work load, actual cost); F46 reads it as actual cost |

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
| structure_5, structure_6 | unnamed structure tables the .sprj decoder carries (one root row: Code, Name, Calen; present in 155 of the 159 probe-pack files); the planner screens do not read them; kept in the carried file for a lossless re-export |
| actionsLog | Spider change log (4 of 159 files, shape not learned); not imported, kept in the carried file |
| assignsResourcesSkills | time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export |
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
| trendsProbability | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| trendsProbabilityFields | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| trendsVariance | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| trendsVarianceFields | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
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
| monteCarlo | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| monteCarloCosts | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| monteCarloMaterials | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| monteCarloMatSets | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
| monteCarloCenters | results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows) |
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

## Native .sprj decoder: what it reads, 10 Oct 2026

Checked against the JSON exports of the same saved projects (`test-sprj.mjs`, 10 sibling pairs of the road demo, env `AIRL_SPRJ_DEMO_DIR`; skips without them).
Decoded (decoder gap fixed): assignment Number / Load / TeamCode; cost inputs Fix, Hour, PerVolume (tag 0x2001 is Fact, the cost row is `(blob[1] & 0xFFFF) - 0x3F00`, not the table order); user field definitions and values (dictionary entries whose caption tag precedes the code tag, tag >= 0xFC00); material rows (tag 0x7000 + material row: resourcesMaterials, activitiesMaterials, assignsMaterials, teamsMaterials, wbsMaterials, obsMaterials, materialsCosts); Cont tables out of the parent blobs (costCentersCont, resCentersCont, resourcesMultsCont with ContentCodes, resourcesSkillsCont, wbsObjects / obsObjects / mbsObjects with node Level).
Format limits (not stored in a .sprj, Spider calculates them): Plan / Total columns of cost rows at the state of the saved file, start and finish dates, DurPlan of a Productivity activity. A Productivity assignment may carry no Number tag; the decoder then leaves Number out (it does not invent 1).
Not decoded, no evidence yet: assignsHierarchy (derived from assigns and crews, 124 rows in the export), performanceMaterials (tag 0x7000 typ 1, meaning unclear), interruptionsCont.

W-70 / W-68 (2026-10-12): users, access rights, areas and the PBS are imported by `src/io/spiderOrg.js`, test `test:spider-import-portfolio`. Evidence: the five shipped demos carry one user, one area (2 conditions) and one access right, `accessRightsCont` empty, and NO pbs / portfolio table (not in the 142 learned keys either; `f_OpenPortfolio` is only a user flag). The pbs / pbsCont / pbsObjects shape is an assumption (like obs / obsCont / obsObjects) tested on a hand-built table: unverified against a real portfolio export. Not done: distribution and consolidation (GRP-002), per-node access grants, a screen for areas, showing the new user fields in F74.
