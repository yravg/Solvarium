# Spider PRD vs Solvarium windows: gap audit (10 Oct 2026)

Scope: every window except F01 (see `f01-activity-properties-gap.md`). Source: `E:\devReference\grok-review Spider Project\PRD Spider Project.html`. Static reading and grep of `app/src/workspace/windows/`, `workspace/logic/`, `io/`, `analysis/`. No suite run. A gap is listed only when a header comment, a disabled control, a registry flag or a grep shows it is absent; "not verified" marks the rest. Size: S under a day, M a few days, L a week or more or touches an engine.

Result: **71 gaps in 42 windows** (58 in 33 windows in the first pass, 13 more in 9 windows in the second pass). Most windows are fuller than the older 213-row audit (`spider-project-gap-audit.md`) suggests. The misses sit in three places: what the importers do not load, what windows show but engines do not enforce, and the script layer.

Corrections to the older audit (do not chase):
- EVA-002 "lower-pane EVA chart not located": it exists. `analysis/gantt/settings.js` `PANELS = cost, scurve, eva, workload, trend, trendscen, trendmc`.
- Select-fields modifiers exist: `tableEngine.js` `EXP_MODS`, `CMP_MODS`, `RISK_MODS`.
- MSP resources and assignments are imported (`io/mspxml.js`). User-defined fields and outline codes are read and written (W-35).
- Only three report entries are still `soon` in `logic/reportsMenu.js`: resource availability, Aggregate, transfer to results statistics.

## Cross-cutting: engine flagged `no` in `calcOptions.js`

Shown in F19 / F18 as disabled controls ("not in engine").

| Key | Spider feature | Where | Size |
|---|---|---|---|
| `CALC_SUPPORT.direction.backward` | backward scheduling from target finish | F19, F18 | L |
| `CALC_SUPPORT.asap.alap` | ALAP placement | F19 | L |
| `restoreBroken.inProgress` | restore broken links for progressed work (LNK-005) | F19 | M |
| `adjustDurations`, `cancelAdjust` | adjustable durations (SCH-012) | F19 | L |
| `mostLikely` | select most likely schedule (MC-002) | F19 | M |
| `scope.all = same` | "all activities" not separate from "after data date" | F19 | S |
| `RCS_SUPPORT.variableLoad` | Variable, NumberMin, LoadMin | F18, F11 | L |
| `effectivePriority`, `relativePriority`, `phasePriority` | priority propagation, relative and phase priority (RCS-002) | F18 | M |
| `interruptions` | interrupt work under levelling (SCH-011) | F18, F69 | L |
| `minimizeParallel` | minimize parallel activities | F18 | M |
| `teams` | team lags, shared volume, priorities in leveller (ASG-003) | F18, F51 | L |
| `previousVersion`, method `previous` | previous version support (RCS-001, RCS-009) | F18 | M |
| `rcsMethod('advanced')` day grid | Advanced method has no day-grid engine | F18 | M |

## Per-window gaps

Columns: id, missing against PRD, model or engine that exists, size.

### F23 Project properties

| # | Missing | Exists | Size |
|---|---|---|---|
| W-01 | Logbook depth, default team name, key number, IFC path, chat switch, current user | `projectProps.js` (`ext.F23`) | S | **PARTIAL 2026-10-13** (parity-structs): the F23 record holds default team name, key number, IFC path, chat switch and current user (Additional page, Project data); the logbook depth is the F31 depth, shown and edited in F23 too (one value, `normDepth`); Spider `project.DefTeamName` is read on import. Stored data only: no window reads team, key, IFC path, chat or user yet, the chat switch starts no chat, and the current user is typed, not taken from the sign-in. UI board T-05 (2026-10-13): each stored-only value carries a "stored only" chip, the project code is checked while typing (1 to 20 characters, letters, digits, - or _, unique in the portfolio; ASSUMED rules), Save is disabled with its reason while a rule fails, and the baseline code follows the length and character rules. `test-parity-structs-props.mjs`, `test-f23-additional-ui.mjs` |
| W-02 | Critical-float basis Start vs Finish (not verified in UI) | `critThreshold.js`, F06 | S |

### F03 Calendars

| # | Missing | Exists | Size |
|---|---|---|---|
| W-03 | Nothing blocking. Not verified: calendar folder / notes fields, exception period units beyond Year / Month / Week / Day | `calendarBook.js` | S | **PARTIAL 2026-10-13** (parity-structs): calendar folder and notes (Spider `calen.Folder` / `Notes`) are edited in F03, written back to the Spider source and kept in `ext.F03` on the day-grid path (`setCalendarMeta`). NOT done: exception period units beyond Year / Month / Week / Day; the PRD names no others, so none were invented |

### F17 Resources

| # | Missing | Exists | Size |
|---|---|---|---|
| W-04 | CLOSED 13 Oct 2026 (the older text was stale: dce4c2af already levelled against F57 periods). A period that lowers Number (5 to 3) holds activities back exactly, and now the Optimization verifier and the day-grid overloads, the F10 overload / over-assigned warnings and the peak-workload rows read the Number of the period too (`capacityAt`, `spiderCapOf`, `test:spider-avail`). Open: the Spider-native `resourcesPeriods` table (no rows in any export, columns unknown), the F14 Resource loading window (`loading.js`) still counts against the base Number | `periods.js`, `spiderRsc.js`, `spiderOptimize.js`, `spiderLevel.js` | - |
| W-05 | `NumPlan` / `NumFact`, `WorkLoadAvailability`, `f_NumberDeficit` as columns. Deficit only in `loading.js` | `loading.js` | S | **DONE 2026-10-13** (parity-structs): F17 columns NumPlan, NumFact (kept from the Spider file, falls back to Number), WorkLoadAvailability (available quantity x resource calendar hours over the plan) and Quantity [Deficit] (largest loading shortfall); also in the table export. ASSUMED: the plan window of WorkLoadAvailability (day 0 to finish), the NumPlan fallback. test:res-periods |

### F57 Resource periods and overtime

| # | Missing | Exists | Size |
|---|---|---|---|
| W-06 | Overtime "cost-time" mode stored and shown, no engine reads it (`overtime.js`) | `overtime.js` | M | **DONE 2026-10-13** (parity-structs): the F57 rule "Costs and working time" is read by the engines. The cost reads the week with the tier hours added to the working days (`timeFactor`); "Apply working time" shortens the durations of activities with resources (`DurPlan` on a Spider file, whole days rounded up on the day grid), the work content stays (`otApplied`), restore undoes it. ASSUMED: tier windows add to the days the calendar works, every tier counts whatever its cost component. test:res-periods |
| W-07 | Productivity periods: month % and dated only, no general recurring periods (RES-005) | `periods.js` | M | **DONE 2026-10-13** (parity-structs): dated productivity periods repeat none / weekly / monthly / yearly (same units as resource periods), validated and shown in F57; the factor in the loading, cost and plan reads them. ASSUMED: the units of recurrence equal those of resource periods. test:res-periods |
| W-08 | Cost periods reach cost; availability periods reach the Spider RCS (W-04 closed) | see W-04 | - |

### F21 WBS and structures

| # | Missing | Exists | Size |
|---|---|---|---|
| W-09 | Structure by formula (`ByFormula`), `RespStruct`, `f_UseFilter` | `formula.js`, `structures.js` byFields. PARTIAL (parity/structs): ByFormula, f_UseFilter (a saved filter on critical, float and dates reads the CPM like F24) and the RespStruct main flag; test:parity-structs. Open: Spider's wbs head has a separate `Formula` column whose meaning is undocumented (an import keeps its text as `spider.formula` and does not run it); "a main structure must be complete" is not enforced because the objects it counts are undocumented (a real export has a main OBS that lists resources only). Semantics marked ASSUMED in structures.js | M |
| W-10 | One node per structure per activity; Spider `wbs_obj` allows several parents | `structures.js`. DONE (parity/structs): Spider keeps one parent per structure; import keeps the first and warns | M |
| W-11 | PBS lives in F75 `ext.F75`, selectable in the selector bar as struct_pbs since parity/structs (read-only tree, projects as objects) | F75 | M |

### F32 Cost components, F58 Cost centres

| # | Missing | Exists | Size |
|---|---|---|---|
| W-12 | Component flags `f_CalcOvertime`, `f_DoMC` as separate switches | `costModel.js` | S | **DONE 2026-10-13** (parity-structs): `calcOvertime` (OT column in F32; off = the F57 overtime tiers do not raise that cost line) and `doMC` (MC column; the cost-risk run samples a component only when Risk and MC are both on) are separate switches, default on, read from `f_CalcOvertime` / `f_DoMC` on import. Checked against a real cost.txt (Yes / No / No / No). ASSUMED: the Risk and MC switches are an AND. **Remainder checked 2026-10-13** (parity/w4-editions, `test:res-periods`): a tier naming one component, `*`, and a component with overtime off combine as tested (ASSUMED: the flag wins over a tier that names the component); cost-time reaches the minute leveller through the durations "Apply working time" writes (the levelling places that work in the regular calendar hours, not inside the tier windows: the docs do not say how Spider extends the day); the overtime week / calendar tables `overTimes`, `overTimesCosts`, `resOverTimes` hold no row in any of the 13 exports checked, so their columns are unknown and they travel in the carry only (not imported) |
| W-13 | "Save without costs as": `PROJSAVEWITHOUTCOSTS` is a stub (CST-007) | `cmdRegistry.js` | S | **DONE 2026-10-13** (parity-structs): `PROJSAVEWITHOUTCOSTS (code, ver, storage)` writes a `.sprj.json` through `versions.js` `stripCosts` and keeps the open project untouched. `stripCosts` now also drops the activity fixed cost, the F17 cost per hour, F59 prices, budgets and delivered costs, the phase costs and materials (F21), the cost per day of availability periods (F57) and the values of cost-role user fields (F49). ASSUMED: the command refuses the file of the open version (opened from or last saved to; the same code and version in another storage is allowed). The nightly demo uses `PROJSETSCHEDCOST` as its second warning. `test:cost-tables` |
| W-14 | Cost components, centres, materials, sets, users are not table views in F09 | F32, F58, F59 own tables | M | **PARTIAL 2026-10-13** (parity-structs): F09 has three new views, cost components, cost centres and materials, with edits through the F32 / F58 / F59 model rules, and a `CentCost:<code>` column per cost centre in the activity table (ASSUMED name). Material sets and users are table views too (parity/w4-editions): sets show members, count and summed cost, a duplicate set code is refused; users read and write the F74 organisation through `access.js` (admin only, validation, audit row), addresses and notes show to an admin only (ASSUMED), the acting user is the one chosen in F74. T-02 board (parity/ui-T): Material sets / Users tab pair, Edit contents popover (material and quantity per unit, one draft edit), columns Contents, Items, Used by, Unit cost; the set quantity lives in `set.qty` (ASSUMED name, default 1; kit events multiply by it). `test:cost-tables`, `test:table-objects`, `test:table-sets-ui` |

### F59 Materials, F68 Material balance

| # | Missing | Exists | Size |
|---|---|---|---|
| W-15 | CLOSED 13 Oct 2026 on the Spider profile: F18 Level materials puts the F59 stock balance inside the leveller (`limitUse.js` -> `spiderRsc.js`, `test:spider-matfund`); the outer SNET loop stays as the day-grid fallback. Open: cost centres, portfolio expenses | `constrain.js`, `materials.js` | - |
| W-16 | DONE (ASSUMED rules in `ganttPanes.js`): material balance, user-field and cash-flow lower panes in the Gantt (F07 lists them; diagrams tab picks the material and the field). Histograms exist in F14 | F14 | M |

### F64 Funding, F73 Investment

| # | Missing | Exists | Size |
|---|---|---|---|
| W-17 | CLOSED 13 Oct 2026 on the Spider profile: F18 Level funding (F64 tranches and limit against F32 cost) inside the leveller; `test:spider-matfund` | `constrain.js`, `finance.js` | - |
| W-18 | **PARTIAL 2026-10-13** (parity/ui-F, F-01): F64 shows a dated rate table and a multiplier preview with a CSV (blocked while a row has no rate, ASSUMED); the Spider TSV writer still ignores it and CostCur is undocumented (G-17) | `finance.js`, `currencyTable.js` | S |
| W-19 | **PARTIAL 2026-10-12** (parity/npvirr; not closed: nothing checks a value against Spider, the type list of PROJSETNPV is cut off in the PRD, CODEMIRR / PROJSETPAYBACK / Discount / f_Capital readings are ASSUMED): `PROJCALCIRR`, `PROJCALCMIRR`, `PROJCALCPAYBACK` run in the headless session (`cmdSession.js`, `financeCommands.analyseProject`, same flows as F73; PROJSETNPV / PROJSETPAYBACK set the options). DCF maths in `npvIrr.js`: explicit statuses for no sign change, all zeros, single flow, no root and several roots (rate null, roots listed), discounted payback, opt-in annual-to-period rates (ASSUMED, Spider states no conversion). F73 shows the reason a value is missing. A Spider file's per-component Discount and f_Capital feed the analysis when no F73 record is saved. `test:npv-irr` (hand-computed textbook cases to 1e-9; no real Spider export to compare with). UI 2026-10-13 (parity/ui-F, board F-04): F73 "Fields..." dialog lists the PROJSETNPV types; only COST is applied (its radio is the one enabled), the others are greyed with a "Not applied" chip because the type names beyond COMMON are ASSUMED; ticked COST components write `settings.npv` and show the NPV of the chosen fields beside all components. | `npvIrr.js`, `finance.js`, `financeCommands.js`, `F73Window.jsx`, `F73Fields.jsx`, `npvFields.js` | S |

### F19 Scheduling options, F10 Calculation report

| # | Missing | Exists | Size |
|---|---|---|---|
| W-20 | All `no` rows in the cross-cutting table | `calcOptions.js` | L |
| W-21 | "Without calculating floats" switch absent from F19 (SCH-005) | `floatReview.js` | S |
| W-22 | Click-through from each warning to the object, only some rules (SCH-007; not verified rule by rule) | `calcReport.js` | M |
| W-23 | Incremental recalculation (SCH-014): dirty-set `solveCPMFrom` (day grid, via commitEdit) and `solveTimeCpmFrom` (Spider) built, 5,000 activities 11-28 ms; the Spider screen echo still rebuilds the net | `engine.js`, `timeCpm.js`, `spiderFloats.js`, `posHeap.js` | L |

### F18, F44, F41 Levelling

| # | Missing | Exists | Size |
|---|---|---|---|
| W-24 | Cost and materials page of RCS options (13 Oct 2026: stock and funding levelling are F18 flags, the F68 page links to them; cost centres: F18 "Cost-centre budget" limit since 13 Oct 2026 (board L-08), the budget per period is our own, ASSUMED: no cap is defined in the PRD, the Spider documentation or any probe; portfolio expenses still absent) | `constrain.js` | M |
| W-25 | "As part of portfolio", "update comparison with baseline", "disable interruptions"; continuous performance field fixed 80 and disabled | `interruptions.js` | M |
| W-26 | Optimization / Optimization Plus on Spider path are variants, not time-budgeted (RCS-011) | `bestOfDispatchVariants` | M |
| W-27 | Skill priority order and skill fixing by WBS; `SM_FIXSKILLS` only reports | `crews.js` | M | **DONE 2026-10-13** (parity-structs; `SM_FIXSKILLS` stays the read-only report, the fixing is the new write command `SM_FIXSKILLSBYWBS`): skill members order by resource code or name, ascending or descending (the Spider pools are rewritten in this order, so the RSC picks accordingly); `SM_FIXSKILLSBYWBS` fixes the skills of the levelled plan by WBS phase level (F51 and the script command). ASSUMED: the order field is limited to code and name; a phase is the first N WBS nodes and its earliest activity decides the resource; level 0 or no WBS keeps each pick. test:res-periods |
| W-28 | Hammock minimum quantity / workload in levelling (RCS-012) | hammocks non-driving | M |

### F51 Crews, skills, teams; F69 Interruptions

| # | Missing | Exists | Size |
|---|---|---|---|
| W-29 | Team start lag, shared volume, team priority, team calendar feed the leveller (F18 option) and the F51 Teams tab shows the levelled split; optimise and verify still ignore teams | `crews.js` | L |
| W-30 | Done (parity/levB, test-spider-interrupt): the Spider minute leveller splits Split activities (project minimum + activity minimum, restrict / disable), lays planned stages with free lags, books working pieces only, Gantt cuts the pauses. Open: skill-pool activities, funding / material shortage interruptions, no real-export gate | `interruptions.js`, `spiderRsc.js` | L |

### F13 Spider tables, F16 Import wizard, F12 Export

| # | Missing | Exists | Size |
|---|---|---|---|
| W-31 | **Only 16 of 77 Spider tables modelled on import (55 parked, 6 ignored).** Parked tables are carried raw but never loaded into window models: `oper_cost`, `res_cost`, `costcenter`, `mat`, `oper_mat`, `userfield`/`field`, `assignteam`, `assignhier`, `obs`/`rbs`/`mbs`, `user`/`access`, `trend`, `typedescr`, `area`, `montecarlo`. A real Spider file opens with empty F32, F58, F59, F49, F51, F74, F62 | `spiderSchema.js`, `spiderTsv.js`; targets `costModel.js`, `materials.js`, `userFields.js`, `crews.js`, `structures.js` | L |
| W-32 | Same loss for native `.sprj`: `io/sprj.js` decodes teams, userFields, materials, costCenters, users, monteCarlo but only scheduling inputs reach `spiderToProject` | `sprj.js`, `sprjKnowledge.js` | L |
| W-33 | TSV export checked against the Spider doc and a real Spider 26 export (EXP-001, `test:spider-tsv-export`): a carried set is written back byte for byte (all 227 probe-pack exports, gate in the suite), Spider column order, padded day times, unknown-table warning, duplicate-pair links kept; the default encoding is cp1252 (ASSUMED, doc) and falls back to UTF-8 when a name cp1252 cannot hold would turn into `?`. A project without a carried set (Spider source, day grid) now also writes the cost, oper_cost, assign_cost, res_cost, mat, mat_cost, oper_mat, res_mat, assign_mat and obs / rbs / mbs (+ _cont, _obj) tables from F32 / F17 / F59 / F21 (`spiderTsvModel.js`, `test:spider-tsv-model`; input columns only; 36 probes, 267 tables, 1193 cells equal Spider's own export). ASSUMED: the mat_cost shape (no probe holds a priced material). Open: access, config and enumvalue tables are not written, and the WBS tables of a Spider source stay the reduced one. A CREATEPROJFILE load run is still not possible here | `spiderTsv.js`, `spiderColumns.js`, `exportFormats.js`, `fidelity.js` | M |
| W-34 | Done: the Gantt Export menu has P6 .xer, P6 XML and MS Project XML entries (all open the Export to P6 dialog on their format; `test:msp-fields`) | `state/io.js`, `p6xmlWrite.js`, `xerExport.js` | S |
| W-35 | Import done (`test:msp-fields`, hand-built file): `ExtendedAttribute` becomes F49 user fields (type from FieldName, ASSUMED) and `OutlineCode` becomes activity codes with their parent tree; the wizard counts them with the other carried data. The writer writes them back (`ExtendedAttribute` / `OutlineCode`, first free slot per kind: Text1-10, Number1-5, Start1-10, Finish1-10, Outline Code1-10; the ones past the slots are named in the `msp-udf` warning; a field or code no activity carries is not written). ASSUMED: the FieldID of each slot (Text1 188743731 and Number1 188743767 are known, the rest follow MS Project's numbering from memory; no real MS Project file with custom fields on this machine), an outline code value is the ValueID, `<Value>` its short code and `<Description>` its name. Open: lookup tables are not read (no enum fields), resource and summary-task attributes are skipped with a note | `mspxml.js`, `importWizard.js` | M |
| W-36 | Real sample datasets not shipped; House A is synthetic (APP-012) | `shippedTemplates.js` | M |

### F34 Performance input, F67 Distribution

| # | Missing | Exists | Size |
|---|---|---|---|
| W-37 | Input columns for assignments, materials, teams; `Volume [Done from Start]` (PRG-001, PRG-007) | `perfInput.js` | M |
| W-38 | FTP / SFTP / cloud connectors return `ok:false` (PRG-005); notification firing (GRP-003) | `measure.js` | M | **PARTIAL 2026-10-13** (parity/ui-I, I-05: the F67 Targets tab keeps FTP / FTPS / SFTP / cloud targets on the server (`app/storagetargets.mjs`, secrets never reach the page or the project) and Test connection really signs in for FTP / FTPS; SFTP reads the banner only; no upload yet, `measure.js` channels still `ok:false`) |
| W-39 | `PROJMONITORDISTRIBUTE`, `PROJMONITORCONSOLIDATE`, `PROJTRUNCATE`, `PROJCONSOLIDATEPHASE`, `PROJDISTRIBUTEPHASE`, `PROJCREATEPAYMENTPHASE` unsupported though F67, F54 do the work | F67, F54 `control.js` | M | **PARTIAL 2026-10-13** (parity/scripts): `PROJTRUNCATE`, `PROJCONSOLIDATEPHASE`, `PROJDISTRIBUTEPHASE`, `PROJCREATEPAYMENTPHASE`, `SETDISTRPROJ`, `SETPROJMERGEOPTIONS` run in the headless session (`cmdParity.js`, `test:script-cmds`, hand-computed); file names, the `_TRUNC` code, the merge defaults and the payment contract are ASSUMED (marked in the code). `PROJMONITORDISTRIBUTE` / `CONSOLIDATE` (and `FILES`, `JSON`) run in the session (parity/ff-progress, `cmdSession.js`, `test:script-cmds`): one file per phase manager, merged back with a conflict report; file names and the merge rule are ASSUMED. The in-app console list (`cmdRef.js` SPEC) still shows these six as unsupported |

### F46 Earned value

| # | Missing | Exists | Size |
|---|---|---|---|
| W-40 | `PROJCALCEVA` stub although F46 computes ACWP, BCWP, BCWS, CPI, SPI, EAC, TCPI | `eva.js` | S | **DONE 2026-10-13** (parity/scripts): `PROJCALCEVA` and `PROJSETCOST` (PF, DEFPF, TYPEEVA, CODEEVA) call `eva.js`; checked by hand on a synthetic project (`test:script-cmds`), not against a Spider export |
| W-41 | EVA / variance / SP-trend report templates not built in print path | `eva.js` | M | **PARTIAL 2026-10-13** (parity/scripts): the F47 template kinds now include `sptrend` (opens the F62 MC trend report or the F63 export); SP-trend rows (`sp-trend` template, ProbTerm by version) print and export from F62; the F47 report, pivot, variance-run and units tables print through the same print path. Variance and EVA templates already existed. Hand-computed only; not compared with a Spider export |

### F36 Comparison

| # | Missing | Exists | Size |
|---|---|---|---|
| W-42 | `diff.js` `CATS` skip resource periods, overtime, cost components / centres / periods, materials | `analysis/forensics/diff.js` | M |
| W-43 | "Create reference books missing from current" covers only activities and resources | `compare.js` | S | **PARTIAL 2026-10-13** (parity/ui-I, I-08): the create option now also lists each reference-book row (calendars, components, materials, sets, centres, fields) with a tick per row (`bookRows`, `createMissing(..., { skip })`); the category rail with NEW chips and per-category switches is in F36 (`catRail`, `setCat`). The per-row choice is new and not documented by Spider: ASSUMED. |
| W-44 | Variance-trend report; `PROJRECREATETRENDVAR` stub (CMP-003) | F62 | M | **DONE 2026-10-13** (parity/scripts): `PROJRECREATETRENDVAR` rebuilds the trend table from the saved versions (`trendTable.js`); a project with one version gives a trend of one point and a warning |

### F43, F60, F63, F66 Risk

| # | Missing | Exists | Size |
|---|---|---|---|
| W-45 | Curve shapes unpublished (G-05, missing) | `analysis/risk/sample.js` | M | **OPEN 2026-10-13** (parity/scripts; re-checked parity/ff-print: skipped, no evidence. prd.txt only says "predefined curves, shape family not published"; probe cpm_v2_check has 10000 Monte Carlo samples of the whole project but no per-activity O / ML / P, the _opt / _pes projects are not in the pack; `ASSUMED:` comments mark the models in sample.js and riskCurves.js): the Spider doc gives no shape statement, so nothing can be matched; the app keeps its own documented, selectable models (spider-calibrated, tri, pert, uniform; RSK-008). Needs a real Spider export or doc text. |
| W-46 | Per-phase distributions for centres, materials, user fields; cost buffers per phase (RSK-002, RSK-005; not verified) | F43, F63 | M | **DONE 2026-10-13** (parity/scripts): `riskParams.extraTriples` gives O/ML/P for cost components, centres, materials, sets, centre groups and user fields on project, phases and activities (opt/pes from the F60 overrides); suite `test:risk-parity` (hand-computed). ASSUMED: a material parameter is the consumed quantity, a set or centre is the unconverted sum of its members, a user field is summed over a phase and the project. Cost buffers and phase consumption (ok < 50, watch < 100, over) are covered by the same suite. |
| W-47 | `PROJCALCPROB`, `PROJCALCPROBMC` unsupported (RSK-009) | F43 | M | **PARTIAL 2026-10-13** (parity/scripts): `PROJCALCPROB` (analytic, model from `PROJSETRISK`) and `PROJCALCPROBMC` (Monte Carlo, whole-day durations) work on the F60 versions; hand-computed on a triangle. Reading of `PROBOPT`, `USEDIRFIN` and the default curve is ASSUMED; not compared with a Spider run |
| W-48 | "Select most likely schedule" has no engine | `switches.js` | M |
| W-49 | Opt / ML / Pess reference books (REF-005); scenarios by factor | F60, F48 | M | **PARTIAL 2026-10-13** (parity/ff-print): cost factor scales the day cost too (`riskScenarios.setDayCost`, ASSUMED like the rates); proj Pes / Exp / Opt Code, Ver, Path read and re-exported (`project.spiderRefs`, test:p2-scenarios). A book per scenario is kept with the project (`ext.F60.books`, two books per row: productivity and unit cost) and the linked Pes / Exp / Opt projects resolve against the store and open (parity/w4-editions, `test:ref005`; ASSUMED: Ver = the cutoff version, blank = latest, Path unused, archived = missing). Not done: Spider's book matching rules (no spec), "Save as scenario" does not write `spiderRefs` |

### F47 Reports

| # | Missing | Exists | Size |
|---|---|---|---|
| W-50 | Resource availability, Aggregate, transfer to results statistics still `soon` | `reportsMenu.js`, `loading.js` | M | **PARTIAL 2026-10-13** (parity/scripts): `avail` and `aggregate` open F47 tabs (RPT-001, RPT-002) with a day/week/month/quarter/year/custom period grid, XLSX/CSV/Print. Availability report: avail, used, free per resource (F57 periods applied). Aggregate report: resources flagged for aggregate (`aggregate !== false`) grouped by resource centre, plus a total. The Aggregate layout and the per-period min/max/min rule are ASSUMED (docs name only the f_UseInAggregate flag). "Transfer to results statistics" and "Data distribution" stay `soon` Transfer to results statistics: **BUILT 2026-10-13** (parity/ui-I, I-01): F47 dialog, store `ext.F47.stats`, `test:imex`. Data distribution on the graph: finish and cost histograms built in F66 results (I-02); duration and resource-peak distributions stay `soon` (per-iteration values are not kept). |
| W-51 | Gantt layouts and filters in print preview (GNT-007) | F47 page setup | M | **DONE 2026-10-13** (parity/ff-print): the F47 print page setup picks a saved Gantt layout (scale, table columns TF / Start / Finish from its labelFields) and a saved F24 filter (rows), `logic/printView.js`, hand-computed in test:ws-c10; a print template stores both references (`setup.layout`, `setup.filter`). ASSUMED: Spider's printpat has no layout / filter field (probe pack), so the references are this app's own; free float is not a print column (day-grid CPM has none). Ctrl+P (already a Spider hotkey, not a BROWSER_KEY) now opens the F47 print tab |

### F09 Table, F24 Filters

| # | Missing | Exists | Size |
|---|---|---|---|
| W-52 | `VIEWS` = 5 objects. No generic table for materials, sets, cost components, centres, crews, skills, phases, users, resource periods | `tableEngine.js` | M | **PARTIAL 2026-10-13** (parity/ui-T, T-03): activity table groups Analysis (reserves: criticality index, total / free / super / finish float in hours and days, drag) and Monte Carlo (P50 / P80 finish, probability of meeting the term, probable term) next to Investment; a group band over the header, a dash with a tooltip for an activity not in the run, the Monte Carlo run chip, read-only chip and status note, risk modifier values in the chooser. ASSUMED: field names `f_P50Fin` / `f_P80Fin` / `f_ProbTermPct`, the term = target finish else CPM finish, the modifier value shown as the risk probability `+12.0 % (R1)`. Investment per-activity NPV / IRR stay on the project view (open). Done 2026-10-13 (parity/ui-T, T-01): F09 has a view catalogue pane (7 groups, 34 views, Spider table and row count, state dot from the import map) in place of the segmented bar; 23 new views: Teams (one row per activity, only the team name edits, through ext.F51) and raw views for the parked tables (interruptions, markers, types, piquets, skills, crews, resource periods / production, weeks, exceptions, cost periods, material / activity costs, WBS / OBS / RBS / MBS, risks, Monte Carlo data, statistics, access rights) read-only from the import carry (ext.F13 / ext.F13j / spiderSource), written back as read; Archive has no engine data. ASSUMED: the grouping and order, the dot status (static, from the import map), Teams edits only the team name, the Pro lock on Archive for Free and Lite, the Spider table names not in Appendix C (the JSON key is shown). `test-table-views.mjs`, `test-table-views-ui.mjs`
| W-53 | `RISK_MODS` lacks Critical, Target, Probability 3 scenarios, Probability MC, MC Opt-Exp-Pess | `tableEngine.js` | S | **PARTIAL 2026-10-13** (parity-structs): the five names (critical, target, prob3, probMC, mcOptExpPess) are in `RISK_MODS` with EN and ID labels. NAMES ONLY: the table engine has no Monte Carlo run behind them, so no column shows a value for these; no support flag was flipped |
| W-54 | User field types colour, link, note; "use in comparison" flag (FLD-002) | `userFields.js` | S | **PARTIAL 2026-10-13** (parity-structs): field types colour (#RRGGBB, validated), link (script schemes refused) and note (first line shown) and the `useInComparison` flag are defined in F49, saved with the version, read from `f_IsColor` / `f_IsLink` / `f_IsNote` / `f_UseInCompare`. They take no numeric roll-up. Done 2026-10-13 (parity/ui-T, T-04): F09 shows a colour swatch with its hex and a clickable link (http, https, mailto; Ctrl+Click opens a new tab, any other scheme stays text with a "not a link" chip), a colour picker with 16 colours and a 3 / 6 digit hex box, a read-only Type colour column and an editable Colour column that overrides it ("Use type colour" clears it). ASSUMED: the 16 palette colours, the link scheme list, https:// added to a bare address, Ctrl+Click, the Type colour shown as hex (Spider stores a colour number). NOT done: nothing uses the comparison flag yet. ASSUMED: a colour value in an import written as a whole number is the BGR integer |

### F49, F52, F48 Reference books

| # | Missing | Exists | Size |
|---|---|---|---|
| W-55 | Book types beyond productivity and unit cost: norms, crews, calendars, phases, scripts, filters, formulas, report templates (REF-001) | `normBooks.js` | M |

### Script layer F30, F35, F70, F71

| # | Missing | Exists | Size |
|---|---|---|---|
| W-56 | `PROJSETSCHED` handles STANDARD / OPTIM only; `PROJSETCOST`, `PROJSETSCHEDCOST`, `PROJSETSCHEDMAT*` stubs | `cmdRegistry.js` `BOUND` | S | **PARTIAL 2026-10-13** (parity/scripts): `PROJSETSCHED` checks every key; STANDARD, ADVANCED (same pass as STANDARD, ASSUMED), OPTIM, OPTIMPLUS (ASSUMED), PREVVER reach the Spider levelling together with MINPARALL, PRIORPHASE, PRIOROPER (N ignores the Prior column, probe RSC31; Y propagating the Prior is ASSUMED) and the F18 limits (COST or TOTALCOST; OPTIMPLUS keeps them); PRIOR defaults to AlapStart (RSC03); PREVVER starts from the version named by `PROJSETPRECPROJ` (the levelling saved with it, else a default-option levelling: ASSUMED), without it from the latest levelling of the session (ASSUMED); the five `PROJSETSCHED*` selectors set the F32 component flags and the materials of the material limits (`cmdSched.js`). Day grid: ADVANCED and PREVVER are errors. SPLITDIS, WORKMIN*, WITHOUTFLOAT, DETAIL, IGNFACTLINK and pool priority have no engine and warn when on |

### Shell F02, F05, F31, F37, F40

| # | Missing | Exists | Size |
|---|---|---|---|
| W-57 | No user-named storages; backups capped at 8 (APP-005, PRJ-004) | `versions.js`, F40 | M |
| W-58 | Editions: 40-activity free cap, viewer mode, Pro / Standard / Lite flags (EDN-001..007) | F37 `plansView.js` | M | **WINDOW GATING DONE 2026-10-13** (parity/w4-editions): the registry's `canOpen` asks the installed edition (`editions.js` `setEditionGate`), so every window, menu-bar and ribbon entry, the U01 launcher, the palette and `wsOpen` show a window the edition lacks as disabled with the reason `Not in your edition: <capability> is not part of <edition>` (visible text, title, disabled). Opt-in: open (default), free and viewer gate nothing. ASSUMED: which window needs which F37 matrix flag (`FEATURE_FLAG`: crews F51; risk F43/F60/F63/F66; portfolio F75/F67; web_api F65/F30; optimisation F64/F68). `test:edition-gating`, `test:edition-gating-ui` |

Second pass: see the section at the end.

## Top 15 gaps by user value

| Rank | Gap | Why | Size |
|---|---|---|---|
| 1 | W-31 / W-32 Spider TSV and .sprj import load 16 of 77 tables | Real Spider projects open with empty costs, materials, user fields, teams, OBS/RBS/MBS. Models exist in 5 sibling windows | L |
| 2 | W-04 Availability periods not enforced by levelling (closed 13 Oct 2026) | was a silent wrong schedule; see the W-04 row | - |
| 3 | W-20 Backward scheduling and ALAP | Core Spider feature; disabled in F19 | L |
| 4 | RCS priorities: effective, relative, phase | Changes who gets scarce resources; results differ from Spider | M |
| 5 | W-15 / W-17 closed 13 Oct 2026 (W-24 open: cost centres, portfolio) | stock and funding inside the Spider leveller; the outer loop is the day-grid fallback | L |
| 6 | W-29 / W-30 Teams and interruptions in leveller | Shift and split work routine; data accepted, ignored | L |
| 7 | W-52 / W-14 Generic table for every object | Spider is table-first; columns and modifiers exist | M |
| 8 | W-42 Comparison across cost, material, period, overtime | Monthly cost control staple | M |
| 9 | W-37 Performance input for assignments, materials, teams | Progress entry stops at activities | M |
| 10 | W-09 / W-10 Structures by formula, several parents | How large plans are structured | M |
| 11 | W-50 / W-41 Missing reports and EVA templates | Visible `soon` items | M |
| 12 | W-56 / W-39 / W-40 / W-19 Script stubs where UI already works | Small fixes, models exist | S-M |
| 13 | W-35 MSP user fields and outline codes (import and write-back done; slot FieldIDs ASSUMED) | Migration path loses codes on the way out | S |
| 14 | W-01 Project properties fields | Cheap, first dialog users open | S |
| 15 | W-54 / W-53 User field types, risk modifiers | Cheap, fills field chooser | S |

Lower rank: W-23 incremental CPM, W-07 productivity periods, W-45 curve shapes, W-57 named storages, W-58 editions.

## Second pass (screens not read line by line in the first pass)

Method: PRD section per screen, then the window under `app/src/workspace/windows/` and the logic under `workspace/logic/`. "Present" means I read the code that renders and the code that saves it. "Not verified" means I read one side only. Static reading, no suite run.

Screens read: F25, F27, F28, F29, F33, F38, F39, F42, F50, F53, F56, F65, F72, F73, F74, F75, plus the headers and PRD mapping of F76, F80, F84 to F89, U01 to U09, U12. F76 and F80 to F89 are PlanLab screens and U01 to U12 are workspace shell screens: the Spider PRD has no requirement for them beyond section 17 (UI-004 to UI-010, KEY-001 to KEY-003), so no Spider gap is raised for them.

Present (read, renders and saves):
- F72 time-location chart: X start and finish fields, Y whole or range, series colour and line form, axis control points with captions, deliveries, reference lines, free blocks, 2D zones by status at the scrub date, play / pause / scrub with a per-second rate (`lob.js:56-87`, `F72Window.jsx:258-265`). LOB-001 to LOB-003 hold.
- F73 investment: NPV, IRR, MIRR, payback with period, simple / complex, start / end, first / last (`finance.js:21-66`), payment schedule (`payments.js`), costs read from the F32 model that the Spider import fills (`spiderModel.js:85`).
- F75 portfolio: PBS of any depth, cross-project links, priorities, reserves, Projects Gantt, aggregate dashboard, CSV and print report (`portfolio.js:54-290`).
- F65 publish: self-contained page, ZIP, notes back, progress proposals, roles (`publish.js:1-30`). WEB-003 holds.
- F74 access matrix user x WBS node x field group, viewer mode, notification preview that needs a confirmation (`access.js`), chat off by default.
- U01 rail pins up to 16 (`pins.js:8`, UI-004). F84 and the Gantt grid carry row roles and `aria-rowindex` (`F84Window.jsx:104`, `GanttTab.jsx:214`). F56 reads the device pixel ratio (`F56Window.jsx:94`, UI-009).

| # | Missing | Exists | Size |
|---|---|---|---|
| W-59 | Stale "not available" texts: `rowTexts.js:39-41` say there is no formulas component, no scripting engine and no materials model, and the F10 hotkey row says "no scripting engine" (`rowTexts.js:60`). The script layer (F30, F35, F70), materials (F59) and the Spider materials import exist. The hotkeys F10, Ctrl+M and Alt+R stay `na` (`commands.js:182-184`) and the sheet tells the user a feature is absent that is present | F28 sheet, F59, F30 | S | **FIXED 2026-10-12** (fix-w59-w64): F10 opens F30, Alt+R opens F32, Ctrl+M (shell key) toggles material rows; rows 23, 26 and 37 are built, the F10 platform note and the three "no ..." texts are gone; `test-ws-w3.mjs`. The other 12 `na` hotkeys (W-60) stay.
| W-60 | 14 Spider hotkeys are `na` (`commands.js:151-203`): import text F4 (**dialog built 2026-10-13**, parity/ui-I I-03: F16 head button, 3 steps, `importText.js`; the key F4 itself is still unbound; its layout is ASSUMED, undocumented), exit, autofit column and all, new phase Alt+Ins and below, WBS level Shift+Alt+1, filter invert Alt+I, filter by value Alt+V, hide selected Alt+H, distribute Alt+D, plus the three in W-59. KEY-001 asks for every shortcut with identical semantics | key table `commands.js:80-136` | M | **FIXED 2026-10-12** (fix-w60): bound to the existing Gantt edit API, no new feature: Alt+Ins and Ctrl+Alt+Ins new phase (F22 `commitNewPhase`, `planNewPhase` gained `below`), Alt+V filter by value of the clicked cell, Alt+D distribute down (= the Gantt fill down; Spider's Alt+D is Fill / Propagate downward), Alt+H hide selected (shows every other row). Browser-reserved keys are never bound: Ctrl+W and Ctrl+Shift+W (now in `BROWSER_KEYS`) and Ctrl+N say 'reserved by the browser'; autofit column / all run on Alt+W / Alt+Shift+W (status alt, `autofitCol` / clear `colW`), and Alt+I is the shell inspector so filter invert is Ctrl+Alt+I. Still `na` with a true reason: F4 import from text (no such dialog, the import reads files), Alt+X / Alt+F4 exit (web app), Shift+Alt+1 level for selected phases only (the level is one setting for the whole WBS; a per-phase level is a feature, not a binding). `test-ws-w3.mjs` |
| W-61 | Determinism is checked as repeated runs on one machine (`perfMonitor.js:89`). No stored hash compared across operating systems or Node versions, so "same file, same answer on every machine" (NFR determinism) is not shown | F25 `determinism`, `spiderHash` | M | **PARTIAL 2026-10-12** (fix-w69-w71): `app/determinism.golden.json` stores the hashes of the CPM, one AIRL pass, the seeded search (300 iterations, seed 12) and a Spider RSC run on fixed synthetic inputs; `test:determinism-x` compares them, and a new CI job `determinism` runs it on ubuntu, windows and macos with Node 22 and 24 (no `npm ci`, seconds). Golden hashes were written on Windows x64, Node 24 and match there. UNVERIFIED: the job has not run on GitHub yet (it runs on pull requests), so Linux, macOS and Node 22 may still differ (floating point in the search); if one differs the job shows which hash. NFR-004 (2026-10-13, parity/portnfr): the golden file also stores the Spider minute CPM, a contended Spider RSC run, Optimization Plus (the `Math.exp` acceptance step is the likeliest cross-platform difference) and a seeded 300-activity Spider levelling; `test:nfr-gates` (determinism job, `NFR_BUDGETS=off`) repeats the hashes under other time zones and locales, checks row-order independence of the minute CPM and scans the Spider engine modules for clock / random / locale APIs; its wall-clock budgets run in a separate single-runner job `nfr-speed` (`NFR_SLACK=3`, because a loaded machine took the Spider edit echo from about 30 ms to 55 ms): 10k CPM <= 1 s, 100k CPM <= 10 s, edit echo <= 50 ms (day grid 5,000; Spider minute CPM only 2,000, which is a weaker gate than the PRD's 5,000, not yet measured at 5,000), RCS 5,000 x 100 <= 5 s (day grid and Spider). The new hashes are also written on Windows x64, Node 24 only.
| W-62 | F29 lists Windows x64, Windows ARM64 and macOS as supported with `ci: false`; only Linux runs in CI (`about.js:61-66`). Three of four platforms are claims | `PLATFORMS` | M | **PARTIAL 2026-10-12** (fix-w69-w71): `PLATFORMS` now has `ci: true` for Windows x64, macOS and Linux, because the `determinism` job runs on `windows-latest` and `macos-latest`; `test-ws-c10` reads the matrix from `test.yml` so the flag cannot outrun the workflow. Only the determinism hashes run on those two platforms, not the whole suite (full suites stay Linux). Windows ARM64 stays `ci: false`: GitHub offers no hosted ARM64 Windows runner for a private repository. OWNER DECISION: pay for or self-host an ARM64 runner, or keep the claim marked untested.
| W-63 | DONE (partial for one): the gallery now guides all 15 sections of PRD 18 (`tutorials.js` WORKFLOWS: u1, tam, u3 to u7, cf1, lvl, ctl, u11, sdpm, finmat, batch, tsv; each step opens an existing window or tab, test:ws-c10). 18.3 TAM now has its matrix screen (F49 tab 'Stakeholder matrix', `stakeholderMatrix.js`, test:stakeholder-matrix; AT-W02 passes). Still partial: 18.13 FinMat now imports financing instalments (F64) and Time x Location layouts (F72), materials were already in F59; the shapes are assumed from the PRD, no real export confirms them. cf1 and lvl have the House A stand-in; u1, u3 to u7, u11, batch and tsv now offer a synthetic sample to download (`sampleSets.js`, test:sample-sets); ctl, sdpm, finmat have none (APP-012) | F42 | M |
| W-64 | The why-trace panel does not name a funding or material limit delay (delay kind `limit`, commit 0a753120); `whyTrace.js:261-278` knows resource, link and constraint. Calendar, formula, cost and interval reasons are listed in its header (`whyTrace.js:6`): rendering of these not verified (UI-007) | F53 | S | **FIXED 2026-10-12** (fix-w59-w64): the trace and the delay column name a limit delay (reason `limit`, "limit {id} reached: waits {d} d" + the waited period), `test-ws-whytrace.mjs`. Verified by reading `WhyPanel.jsx`: calendar, cost render correctly, intervals are drawn by F53Window (not the panel). Defect found and fixed: for a Spider resource / limit delay the formula line read "start = precedence" with start later; it now reads max(precedence, resource free).
| W-65 | Web store is a plain PUT / GET / DELETE contract (`publish.js:1-8`). No viewer with performance input forms behind product users on the deployed server (WEB-002; a dev / preview server slice exists, I-06), IFC 4D binding is a list and tile view without geometry (I-09), no documented OpenAPI read endpoint set (WEB-001; the PRD lists Spider's own endpoints as undocumented, so wire compatibility is not possible) | F65, `hostedApi.js` not verified | M |
| W-66 | Users table of the PRD (code, name, access right, in / out addresses, e-mail, password, notify flag, remote folder, last distribution time per channel): only the remote folder is editable (`access.js:227-232`). Addresses, notify flag and distribution timestamps are absent. **Done 2026-10-12 (partial):** the F74 users table edits e-mail, address in / out, notify, send whole, remote folder and stored last sent / last received stamps (`setUserField`, validated, admin only, audited without addresses; a user with notify off is skipped by the preview). Stamps are stored data only; nothing is sent, distributed or consolidated (GRP-002). Unverified: the browser walk (`test-ws-c11-ui`, no server on 33033), the password column (never stored) and per-channel stamps | F74 | M |
| W-67 | Notifications: mail goes to a transport the host gives; none means logged as "not sent: no mail contract" (`access.js:183-194`). Notices are free text to chosen users (`access.js:155-165`); no automatic notice on work start or finish per resource or manager (GRP-003). **Done 2026-10-12 (partial):** notice rules (`setNoticeRule`) with automatic start / finish triggers evaluated against the plan and a data date (`dueNotices` / `runNoticeRules`), producing a pending-notice list with a manual Mark sent (F74 Notify tab). Still no mail transport: nothing is sent. Evaluation rule: SchedMate's own, the Spider PRD gives only the one sentence. Unverified: browser walk, per-resource-manager recipients (recipients are users who can see the node), a scheduler that runs the rules by itself (the user runs them) | F74 | M |
| W-68 | Distribution and consolidation of subprojects and performance input (GRP-002): no window. `consolidate(facts)` (`portfolio.js:282`) only reports. Users, access rights and areas of an imported Spider file are parked on purpose (`spiderModel.js:25`), so an imported project opens with no users | F74, F75 | L | **PARTIAL 2026-10-12** (import-w70-w68): users, access rights (names only) and areas are now imported into the F74 organisation (`spiderOrg.js`, `test-spider-import-portfolio.mjs`); the user model carries the Spider fields notify, sendWhole, remote, openPortfolio, folder, notes, addressIn, addressOut (the F74 window does not show them yet). **GRP-002 and areas 2026-10-12 (fix-grp002-areas):** F74 has a Distribution tab (per user: what would be sent to address out, whole plan or visible nodes with an `exposes` count, skip reasons; what would be read back from address in, writable nodes only; conflict report for nodes two receiving users can write; Record as sent / received stamps lastSent / lastReceived and keeps a log row, no addresses in log or audit) and an Areas tab (add / remove areas, conditions = - <> < <= > >=, matched activities, nodes, who sees them, unknown fields named; explicit grants listed by node). Preview and stored data only: no mail transport, nothing sent or merged. Still open: per-node grants from the file (`accessRightsCont` columns not seen), Spider field codes beyond id / name / wbs / duration (an area on `s_sum_E` matches nothing and says so), real consolidation of returned files. |
| W-69 | Portfolio levelling moves whole member projects to an offset (`portfolio.js:163-185`), pools by resource id, units reserved per pool. Project priority does not act as a phase priority between activities of different projects (PRD 6.9), and materials and financing are not shared across members (PRT-001) | F75 `sharedLevel` | L | **PARTIAL 2026-10-12** (fix-w69-w71): opt-in `prog.levelMode = 'activity'` (with shared levelling on) merges the members into one network and levels it activity by activity (`portfolioActivity.js` `activityLevel`): the project priority is the first key of the priority list, so it acts as a phase priority between activities of different projects; scheduled cross-project links are precedence, member start dates are SNET, same-id resources are one pool (largest capacity). Default stays the whole-member levelling, byte-identical. `test-portfolio-activity.mjs`: Y fits the gap in X's usage and finishes 2 days before the whole-project result; a flipped priority flips the order. Second slice (parity-portnfr): reserves work in this mode (a phantom pool `<pool>~rsv` of capacity - units that the other members also draw on, so the others stay within cap - units and everyone within cap); opt-in `prog.sharedMaterials` / `prog.sharedFinancing` run the F68 / F64 delay-to-fit loop on the merged network (`portfolioShared.js`: same material code = one stock, opening = largest declared, deliveries add; funding = sum of every member's tranches and limits; the lowest-priority project waits first, within a project the latest start; a material code is matched in any letter case); each member keeps its own calendars (ids `member/id`, weekday and exceptions moved to the programme grid; an activity naming a calendar its project lacks is refused and the window falls back); F75 Priorities tab has the three toggles, the delays, the unresolved shortages and the reason when the activity plan falls back. `test-portfolio-shared.mjs` (hand-computed, synthetic). The sharing rules, the reserve reading and the tie order are ASSUMED: the Spider documentation names portfolio levelling of "resources, supply and finance" but gives no numbers and the PORTFOLIO option is greyed in every probe we hold. Still NOT done: a real-export check, a Spider default for priority-as-phase-priority (no source setting found), Spider-minute RSC for members, members with progress (refused), link lags as day-grid lags, in-leveller (not outer-loop) material and funding constraints (RCS-004 / MAT-003 / RCS-015 stay partial).
| W-70 | PBS and portfolio tables are not in the import map (`spiderModel.js:8-18` has OBS, RBS, MBS, no PBS or portfolio rows). A Spider portfolio does not open as a programme; the planner rebuilds it by hand in F75 | io `spiderModel.js` | M | **PARTIAL 2026-10-12** (import-w70-w68): none of our five real exports has a pbs or portfolio table, so nothing is verified. The importer reads `pbs` / `pbsCont` / `pbsObjects` (assumed shaped like obs) into the F75 programme (PBS tree, projects as unbound members) and says so in the import warnings; tested on a hand-built table only. |
| W-71 | Gap register status, owner and review date are set by hand and kept in the project (`gaps.js:5-6`); nothing derives a status from the audit tables or from the suites, so it drifts | F33 | S | **PARTIAL 2026-10-12** (fix-w69-w71): `gaps.js` `auditStatuses` / `derivedStatus` / `gapDrift` derive a status from the audit tables (the requirement ids a gap's plan names: built when all done, missing when none started, partial otherwise) and list the rows where the hand-set status differs; `test:gap-status` (CI) fails on any drift outside an acknowledged list. It found 5 real drifts (G-02, G-05, G-06, G-08, G-16), acknowledged and not changed: the register gap (unknown Spider data) and the feature the audit scores are not the same thing, so the owner decides each. NOT done: the F33 window does not show the derived status (the audit file is not shipped to the browser), and the review date is still set by hand.

## Top gaps by owner value (data in an imported Spider file first)

| Rank | Gap | Why |
|---|---|---|
| 1 | W-70 PBS and portfolio tables not imported | A Spider portfolio opens as separate projects |
| 2 | W-68 users, access rights and areas parked; no distribution / consolidation | Imported team data is lost and group work has no path |
| 3 | W-69 portfolio levelling moves whole projects | Results differ from Spider when projects share scarce resources |
| 4 | W-59 sheet says formulas, scripts and materials do not exist | The user is told something false; cheap text fix |
| 5 | W-60 14 Spider hotkeys unmapped | Spider users reach for these keys first |
| 6 | W-67 notices are manual and unsent | Start / finish notices to resource managers are a Spider routine |
| 7 | W-66 users table fields | Needed before W-67 and W-68 |
| 8 | W-63 (guides done; TAM matrix screen done; FinMat import built on assumed shapes) | Training path for a new Spider user |
| 9 | W-61 and W-62 determinism and platform claims | Trust claim without evidence |
| 10 | W-64 why-trace silent on limit delays | The new funding limits delay activities with no explanation |

