# Spider PRD vs Solvarium windows: gap audit (10 Oct 2026)

Scope: every window except F01 (see `f01-activity-properties-gap.md`). Source: `E:\devReference\grok-review Spider Project\PRD Spider Project.html`. Static reading and grep of `app/src/workspace/windows/`, `workspace/logic/`, `io/`, `analysis/`. No suite run. A gap is listed only when a header comment, a disabled control, a registry flag or a grep shows it is absent; "not verified" marks the rest. Size: S under a day, M a few days, L a week or more or touches an engine.

Result: **58 gaps in 33 windows.** Most windows are fuller than the older 213-row audit (`spider-project-gap-audit.md`) suggests. The misses sit in three places: what the importers do not load, what windows show but engines do not enforce, and the script layer.

Corrections to the older audit (do not chase):
- EVA-002 "lower-pane EVA chart not located": it exists. `analysis/gantt/settings.js` `PANELS = cost, scurve, eva, workload, trend, trendscen, trendmc`.
- Select-fields modifiers exist: `tableEngine.js` `EXP_MODS`, `CMP_MODS`, `RISK_MODS`.
- MSP resources and assignments are imported (`io/mspxml.js`). Only user-defined fields are missing (W-35).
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
| W-01 | Logbook depth, default team name, key number, IFC path, chat switch, current user | `projectProps.js` (`ext.F23`) | S |
| W-02 | Critical-float basis Start vs Finish (not verified in UI) | `critThreshold.js`, F06 | S |

### F03 Calendars

| # | Missing | Exists | Size |
|---|---|---|---|
| W-03 | Nothing blocking. Not verified: calendar folder / notes fields, exception period units beyond Year / Month / Week / Day | `calendarBook.js` | S |

### F17 Resources

| # | Missing | Exists | Size |
|---|---|---|---|
| W-04 | Availability periods reach the leveller only as zero-quantity exceptions. A period that lowers Number (3 of 5) is shown but not enforced (`periods.js` header) | `periods.js`, `spiderRsc.js` reads constant Number | L |
| W-05 | `NumPlan` / `NumFact`, `WorkLoadAvailability`, `f_NumberDeficit` as columns. Deficit only in `loading.js` | `loading.js` | S |

### F57 Resource periods and overtime

| # | Missing | Exists | Size |
|---|---|---|---|
| W-06 | Overtime "cost-time" mode stored and shown, no engine reads it (`overtime.js`) | `overtime.js` | M |
| W-07 | Productivity periods: month % and dated only, no general recurring periods (RES-005) | `periods.js` | M |
| W-08 | Cost periods reach cost, availability periods do not reach RCS | see W-04 | - |

### F21 WBS and structures

| # | Missing | Exists | Size |
|---|---|---|---|
| W-09 | Structure by formula (`ByFormula`), `RespStruct`, `f_UseFilter` | `formula.js`, `structures.js` byFields | M |
| W-10 | One node per structure per activity; Spider `wbs_obj` allows several parents | `structures.js` | M |
| W-11 | PBS lives in F75 `ext.F75`, not a selectable structure in the selector bar (not verified) | F75 | M |

### F32 Cost components, F58 Cost centres

| # | Missing | Exists | Size |
|---|---|---|---|
| W-12 | Component flags `f_CalcOvertime`, `f_DoMC` as separate switches | `costModel.js` | S |
| W-13 | "Save without costs as": `PROJSAVEWITHOUTCOSTS` is a stub (CST-007) | `cmdRegistry.js` | S |
| W-14 | Cost components, centres, materials, sets, users are not table views in F09 | F32, F58, F59 own tables | M |

### F59 Materials, F68 Material balance

| # | Missing | Exists | Size |
|---|---|---|---|
| W-15 | Material-constrained scheduling is an outer SNET-delay loop, not inside the leveller (RCS-004) | `constrain.js`, `materials.js` | L |
| W-16 | No material, user-field or cash-flow pane in the Gantt lower panes (HIS-001, GNT-001). Histograms exist in F14 | F14 | M |

### F64 Funding, F73 Investment

| # | Missing | Exists | Size |
|---|---|---|---|
| W-17 | Cost-constrained scheduling is the same outer loop (FIN-002) | `constrain.js`, `finance.js` | L |
| W-18 | Currency export as multipliers only warns (FIN-006, G-17) | `finance.js` | S |
| W-19 | `PROJCALCIRR`, `PROJCALCMIRR`, `PROJCALCPAYBACK` unsupported though F73 computes them | `finance.js`, `financeCommands.js` | S |

### F19 Scheduling options, F10 Calculation report

| # | Missing | Exists | Size |
|---|---|---|---|
| W-20 | All `no` rows in the cross-cutting table | `calcOptions.js` | L |
| W-21 | "Without calculating floats" switch absent from F19 (SCH-005) | `floatReview.js` | S |
| W-22 | Click-through from each warning to the object, only some rules (SCH-007; not verified rule by rule) | `calcReport.js` | M |
| W-23 | No incremental recalculation (SCH-014) | `cpmKernel.js` (Monte Carlo only) | L |

### F18, F44, F41 Levelling

| # | Missing | Exists | Size |
|---|---|---|---|
| W-24 | Cost and materials page of RCS options | `constrain.js` | L |
| W-25 | "As part of portfolio", "update comparison with baseline", "disable interruptions"; continuous performance field fixed 80 and disabled | `interruptions.js` | M |
| W-26 | Optimization / Optimization Plus on Spider path are variants, not time-budgeted (RCS-011) | `bestOfDispatchVariants` | M |
| W-27 | Skill priority order and skill fixing by WBS; `SM_FIXSKILLS` only reports | `crews.js` | M |
| W-28 | Hammock minimum quantity / workload in levelling (RCS-012) | hammocks non-driving | M |

### F51 Crews, skills, teams; F69 Interruptions

| # | Missing | Exists | Size |
|---|---|---|---|
| W-29 | Team start lag, shared volume, team priority stored, leveller ignores them | `crews.js` | L |
| W-30 | Interruption stages feed CPM only, leveller does not interrupt | `interruptions.js` | L |

### F13 Spider tables, F16 Import wizard, F12 Export

| # | Missing | Exists | Size |
|---|---|---|---|
| W-31 | **Only 16 of 77 Spider tables modelled on import (55 parked, 6 ignored).** Parked tables are carried raw but never loaded into window models: `oper_cost`, `res_cost`, `costcenter`, `mat`, `oper_mat`, `userfield`/`field`, `assignteam`, `assignhier`, `obs`/`rbs`/`mbs`, `user`/`access`, `trend`, `typedescr`, `area`, `montecarlo`. A real Spider file opens with empty F32, F58, F59, F49, F51, F74, F62 | `spiderSchema.js`, `spiderTsv.js`; targets `costModel.js`, `materials.js`, `userFields.js`, `crews.js`, `structures.js` | L |
| W-32 | Same loss for native `.sprj`: `io/sprj.js` decodes teams, userFields, materials, costCenters, users, monteCarlo but only scheduling inputs reach `spiderToProject` | `sprj.js`, `sprjKnowledge.js` | L |
| W-33 | TSV export not checked against Spider 23.08+ `CREATEPROJFILE` (EXP-001) | `spiderTsv.js`, `fidelity.js` | M |
| W-34 | Gantt "Oracle P6 file" export entry unconfirmed | `p6xmlWrite.js`, `xerExport.js` | S |
| W-35 | MSP XML import lacks `ExtendedAttribute` / `OutlineCode` (IMP-002) | `mspxml.js` | M |
| W-36 | Real sample datasets not shipped; House A is synthetic (APP-012) | `shippedTemplates.js` | M |

### F34 Performance input, F67 Distribution

| # | Missing | Exists | Size |
|---|---|---|---|
| W-37 | Input columns for assignments, materials, teams; `Volume [Done from Start]` (PRG-001, PRG-007) | `perfInput.js` | M |
| W-38 | FTP / SFTP / cloud connectors return `ok:false` (PRG-005); notification firing (GRP-003) | `measure.js` | M |
| W-39 | `PROJMONITORDISTRIBUTE`, `PROJMONITORCONSOLIDATE`, `PROJTRUNCATE`, `PROJCONSOLIDATEPHASE`, `PROJDISTRIBUTEPHASE`, `PROJCREATEPAYMENTPHASE` unsupported though F67, F54 do the work | F67, F54 `control.js` | M |

### F46 Earned value

| # | Missing | Exists | Size |
|---|---|---|---|
| W-40 | `PROJCALCEVA` stub although F46 computes ACWP, BCWP, BCWS, CPI, SPI, EAC, TCPI | `eva.js` | S |
| W-41 | EVA / variance / SP-trend report templates not built in print path | `eva.js` | M |

### F36 Comparison

| # | Missing | Exists | Size |
|---|---|---|---|
| W-42 | `diff.js` `CATS` skip resource periods, overtime, cost components / centres / periods, materials | `analysis/forensics/diff.js` | M |
| W-43 | "Create reference books missing from current" covers only activities and resources | `compare.js` | S |
| W-44 | Variance-trend report; `PROJRECREATETRENDVAR` stub (CMP-003) | F62 | M |

### F43, F60, F63, F66 Risk

| # | Missing | Exists | Size |
|---|---|---|---|
| W-45 | Curve shapes unpublished (G-05, missing) | `analysis/risk/sample.js` | M |
| W-46 | Per-phase distributions for centres, materials, user fields; cost buffers per phase (RSK-002, RSK-005; not verified) | F43, F63 | M |
| W-47 | `PROJCALCPROB`, `PROJCALCPROBMC` unsupported (RSK-009) | F43 | M |
| W-48 | "Select most likely schedule" has no engine | `switches.js` | M |
| W-49 | Opt / ML / Pess reference books (REF-005); scenarios by factor | F60, F48 | M |

### F47 Reports

| # | Missing | Exists | Size |
|---|---|---|---|
| W-50 | Resource availability, Aggregate, transfer to results statistics still `soon` | `reportsMenu.js`, `loading.js` | M |
| W-51 | Gantt layouts and filters in print preview (GNT-007) | F47 page setup | M |

### F09 Table, F24 Filters

| # | Missing | Exists | Size |
|---|---|---|---|
| W-52 | `VIEWS` = 5 objects. No generic table for materials, sets, cost components, centres, crews, skills, phases, users, resource periods | `tableEngine.js` | M |
| W-53 | `RISK_MODS` lacks Critical, Target, Probability 3 scenarios, Probability MC, MC Opt-Exp-Pess | `tableEngine.js` | S |
| W-54 | User field types colour, link, note; "use in comparison" flag (FLD-002) | `userFields.js` | S |

### F49, F52, F48 Reference books

| # | Missing | Exists | Size |
|---|---|---|---|
| W-55 | Book types beyond productivity and unit cost: norms, crews, calendars, phases, scripts, filters, formulas, report templates (REF-001) | `normBooks.js` | M |

### Script layer F30, F35, F70, F71

| # | Missing | Exists | Size |
|---|---|---|---|
| W-56 | `PROJSETSCHED` handles STANDARD / OPTIM only; `PROJSETCOST`, `PROJSETSCHEDCOST`, `PROJSETSCHEDMAT*` stubs | `cmdRegistry.js` `BOUND` | S |

### Shell F02, F05, F31, F37, F40

| # | Missing | Exists | Size |
|---|---|---|---|
| W-57 | No user-named storages; backups capped at 8 (APP-005, PRJ-004) | `versions.js`, F40 | M |
| W-58 | Editions: 40-activity free cap, viewer mode, Pro / Standard / Lite flags (EDN-001..007) | F37 `plansView.js` | M |

Not audited line by line: F25, F27 to F29, F33, F38, F39, F42, F50, F53, F56, F65, F72 to F76, F80 to F89, U01 to U12. The older audit lists their partial rows.

## Top 15 gaps by user value

| Rank | Gap | Why | Size |
|---|---|---|---|
| 1 | W-31 / W-32 Spider TSV and .sprj import load 16 of 77 tables | Real Spider projects open with empty costs, materials, user fields, teams, OBS/RBS/MBS. Models exist in 5 sibling windows | L |
| 2 | W-04 Availability periods not enforced by levelling | Silent wrong schedule. Periods model exists | L |
| 3 | W-20 Backward scheduling and ALAP | Core Spider feature; disabled in F19 | L |
| 4 | RCS priorities: effective, relative, phase | Changes who gets scarce resources; results differ from Spider | M |
| 5 | W-15 / W-17 / W-24 Material, cost, funding limits inside RCS | Outer SNET loop cannot trade activities against each other | L |
| 6 | W-29 / W-30 Teams and interruptions in leveller | Shift and split work routine; data accepted, ignored | L |
| 7 | W-52 / W-14 Generic table for every object | Spider is table-first; columns and modifiers exist | M |
| 8 | W-42 Comparison across cost, material, period, overtime | Monthly cost control staple | M |
| 9 | W-37 Performance input for assignments, materials, teams | Progress entry stops at activities | M |
| 10 | W-09 / W-10 Structures by formula, several parents | How large plans are structured | M |
| 11 | W-50 / W-41 Missing reports and EVA templates | Visible `soon` items | M |
| 12 | W-56 / W-39 / W-40 / W-19 Script stubs where UI already works | Small fixes, models exist | S-M |
| 13 | W-35 MSP user fields and outline codes | Migration path loses codes | M |
| 14 | W-01 Project properties fields | Cheap, first dialog users open | S |
| 15 | W-54 / W-53 User field types, risk modifiers | Cheap, fills field chooser | S |

Lower rank: W-23 incremental CPM, W-07 productivity periods, W-45 curve shapes, W-57 named storages, W-58 editions.
