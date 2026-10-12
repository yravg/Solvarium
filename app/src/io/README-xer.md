# XER import / export (`src/io/xer.js`)

`parseXER(text)` → lossless `{header, tables{name:{fields,rows}}}`. `xerToProject(textOrParsed, {projId, day0, day0From})` → `{project, meta}`.
`projectToXER(project, res, opts)` wraps the hardened `engine.toXER`. `roundTrip(text)` = import → export → import + diff.
`decodeXERBytes(bytes)` tries UTF-8 (fatal) then windows-1252 / windows-1251 / gb18030 by heuristics (Spider files carry Cyrillic in ERMHDR).
Tests: `npm run test:xer` (fixtures by absolute path on Enrico's OneDrive; missing files → SKIP) and `npm run test:progress` (engine rules on synthetic cases).

## Field mapping (P6 → engine)

| XER | Engine | Notes |
|---|---|---|
| PROJECT.proj_id (opts.projId, else export_flag=Y with most tasks) | project.name = proj_short_name | all projects listed in `meta.projects` |
| PROJECT.plan_start_date / last_recalc_date / earliest actual or early start | **day 0** = the EARLIEST of the three (`meta.day0`); **`project.dataDate`** = index of last_recalc_date (`meta.dataDateIdx`) | so actuals before the data date get non-negative indices; `day0From:'dataDate'|'planStart'` or `day0:'YYYY-MM-DD'` override |
| CALENDAR.clndr_data DaysOfWeek (1=Sun…7=Sat, day with a shift = work) + Exceptions `(d\|serial)` | `makeCalendar('C'+clndr_id, name, weekMonFirst, day0Weekday, horizon, {nonWorkDays, workDays})` | `day_hr_cnt` → `hoursPerDay` (falls back to the longest shift, then 8). Exception with a shift = working day, without = holiday; also kept in `meta.calendars[].exceptions` |
| PROJWBS parent chain (below proj_node_flag=Y) | `activity.wbs = 'A / B / C'` (short names) | full tree in `meta.wbs`; `project.wbsNames` = path → WBS name, used by the agent to resolve a `#mention` of the name (node and everything below) |
| TASK.task_code | `activity.id` (duplicates suffixed `~2`) | `meta.taskIdMap[task_id] = id` |
| TASK.target_drtn_hr_cnt ÷ calendar hoursPerDay | `dur` (round, min 0); TT_Mile/TT_FinMile → 0 | a NOT-started task whose remain_drtn differs from target uses the remaining duration (that is what P6 schedules) |
| TASK.task_type TT_LOE / TT_WBS | `kind:'LOE'` | spans its FS/SS predecessors → FF/SF successors, never drives, no resource demand, excluded from the critical set |
| TASK.status_code TK_Complete | `status:'Complete', actStart, actFinish` (day idx, finish exclusive) | frozen; not rescheduled; backward pass ignores it; no resource booking (the past is not levelled) |
| TASK.status_code TK_Active | `status:'Active', actStart, remain` (remain_drtn_hr_cnt ÷ h/day) | start frozen; remaining work starts at max(dataDate, retained logic) — `solveCPM(p,{outOfSequence:'progressOverride'})` ignores the predecessors instead (SCHEDOPTIONS values in `meta.schedOptions`) |
| TASK.cstr_type/cstr_date (+ cstr_type2/cstr_date2) | `cstr` / `cstr2` = `{type, day, p6}` | CS_MSOA→SNET · CS_MSOB→SNLT · CS_MEOA→FNET · CS_MEOB→FNLT · CS_MSO→SO (start on = SNET+SNLT) · CS_MEO→FO · CS_MANDSTART→MSO · CS_MANDFIN→MFO · CS_ALAP→ALAP. Finish dates map to the exclusive finish index. Raw list stays in `meta.constraints` |
| TASK early/late dates, total_float_hr_cnt | `meta.p6Dates[id] = {ES,EF,LS,LF (ISO), ESd…LFd (day idx), TF_days, driving}` | for comparison |
| TASKPRED pred_type PR_xx, lag_hr_cnt ÷ hoursPerDay of the lag calendar | `preds[{id,type,lag}]` | lag calendar from SCHEDOPTIONS.sched_calendar_on_relationship_lag (default successor); duplicates dropped, inter-project links dropped + counted |
| RSRC short_name / RSRCRATE.max_qty_per_hr / cost_per_qty | `resources[{id,name,cap,rate}]` | only resources actually assigned; cap = max_qty_per_hr, else def_qty_per_hr, else 1 |
| TASKRSRC target_qty_per_hr (else target_qty ÷ duration h) | `req[rsrcId] = round(units) ≥ 1`; a fraction also on `reqRaw[rsrcId]` | levelling uses whole units; cost (`activityBac`, EVA) and `toXER` use `reqRaw` while `req` still rounds to it (FEAT-05); the import warns with the count |
| TASKRSRC act_reg_cost + act_ot_cost, PROJCOST act_cost; act_reg_qty + act_ot_qty | `a.actCost`, `a.actQty[rsrcId]`; `meta.actualCost = {source:'import', total, activities}` | ACWP at the data date for EVA (`eva.js actualOf`, archive facts win) and DCMA RC3 (FEAT-07) |
| TASKMEMO (+ MEMOTYPE topic) | `project.ext.U04.notes[id] = [{text, by:'P6', src:'P6'}]` | HTML stripped to text, topic as first line; written back verbatim through writeBackXER (FEAT-06) |
| TASKPROC proc_name / proc_wt / complete_pct / complete_flag | `a.steps = [{name, weight, pct}]` (seq order) | Status tab shows them and the weighted physical % (`stepsPct`); written back verbatim (FEAT-06) |
| CURRTYPE base currency | `project.currency` (GBP → '£') | |

Constraint codes verified in the fixtures: Client A = CS_MSO×960, CS_MEO×273, CS_ALAP×1134; Clients B/C = CS_MSO, CS_MSOA, CS_MSOB, CS_MEO, CS_MEOB, CS_ALAP, CS_MANDSTART. `cstr_type2` is empty in all three (secondary constraints are still mapped).

## Engine rules (engine.js — all fields optional; a project without them schedules exactly as before)
- Forward pass: not-started ES ≥ dataDate; SNET/SO/FNET/FO push ES/EF; MSO/MFO pin ES/EF even before logic and record `res.violations[]`.
- Backward pass: SNLT/FNLT/SO/FO/MSO/MFO cap LS/LF → total float may be negative; `critical` = TF ≤ 0 (LOE and completed excluded). Without any constraint the legacy LS ≥ 0 clamp still applies.
- ALAP: early dates pushed to the latest start that keeps every successor's early date (P6 behaviour: free float consumed); reported in ES/EF/S/F. In AIRL an ALAP activity is placed ASAP (pushing it late inside a levelled plan is not cheap to do safely).
- AIRL: completed/active activities are pre-placed and book resources only for their remaining window; LOE placed last spanning its neighbours with no demand; date constraints honoured; `auditSchedule` checks data date and SNET/FNET/MSO/MFO too. The fast memetic kernel (`isFastProject`) refuses projects with exceptions/constraints/progress/LOE and the general path is used.
- Extra result fields: `RS` (remaining start), `REM` (remaining duration), `loeDur`, `violations`, `dataDate`.

## Export (`toXER`, backward compatible)
`opts.start` = ISO/Date of day 0 (default today); `opts.hoursPerDay` (default 8) drives `day_hr_cnt`, shift blob, and every hour field; `opts.cpm` gives late dates + `total_float_hr_cnt`; `activity.wbs` paths become a PROJWBS tree (one node per prefix, task in leaf); currency from `project.currency` (`£`→GBP, `€`→EUR, 3-letter codes pass through, else USD); milestones get their start-day stamp as finish; finishes are exclusive-day → `t-1` at end-of-shift. RSRCRATE emitted with `cap` and `rate/HPD`. Status, calendar exceptions and date constraints (cstr_type/cstr_date and the secondary pair) are written back by writeBackXER; an unchanged source date is kept verbatim.

## Assumptions / limits
- Day grid: durations and lags rounded to whole days per calendar; P6 hour-level scheduling (10/22/24 h shifts, lags in hours on the predecessor calendar) is lost — this is the dominant residual (see below). The import counts the affected durations and lags (`meta.subDay`) and warns; plan to close it: `docs/plans/2026-10-05-feat-04-p6-exact-dates.md`.
- Round-trip compares activities / links / durations / lags / WBS paths (all 0 mismatches on every fixture).
- PSPLIB job ↔ XER: `task_code = 'J<jobnr>'` (engine convention); job number = trailing integer of the code.
- The PlanLab `j30.tgz` folder on this machine contains only macOS `._` AppleDouble stubs, so fixture 2 falls back to `psplib/j30.sm/j301_1.sm` and tests the XER produced from it.

## Measured (2026-09-23, `npm run test:xer`, 62/62 pass)
"Before" = the previous importer behaviour (day 0 = data date, weekly calendars, no constraints / status / LOE). Match = our early start within ±1 d of P6's `early_start_date` (for in-progress activities P6 exports the remaining early start, compared with our `RS`).

| Fixture | Tasks / links | P6 makespan from data date | Ours from data date | ES ±1 d not-started: before → after | not-started + in-progress: before → after |
|---|---|---|---|---|---|
| 1km_road_1.xer (Spider 5.0.0) | 17 / 32 | 36 cd | 32 d | 35.3 % → 35.3 % (no P6 extensions in the file) | — |
| Client A | 3342 / 3805 | 896 cd | 896 d | 0.0 % → **85.6 %** (n = 3262; 96.5 % within ±3 d) | 0.0 % → 85.8 % |
| Client B | 3108 / 3227 | 388 cd | 388 d | 13.0 % → **83.5 %** (n = 2157; 98.6 % within ±3 d) | 13.0 % → 84.2 % |
| Client C | 3115 / 3230 | 412 cd | 412 d | 13.1 % → **83.6 %** (n = 2173; 98.6 % within ±3 d) | 13.1 % → 84.2 % |

Residual mechanism (printed by the test as "root deviations" = activities that deviate while all their predecessors match): almost all roots are ±2–3 d on 24 h calendars, i.e. P6 schedules to the hour (an activity finishing at 01:00 lets its successor start the same day; our whole-day grid moves it to the next day), and hour-lags on the predecessor calendar (`rcal_Predecessor`) rounding to days; the offset then propagates along the chain. Client A adds ALAP milestones with no predecessors (P6 puts them at the late date computed on the hour grid) and a handful of cross-calendar SS/FF lags. A sub-day (hour) grid would be needed to close the remaining ~15 %.

## WP2 — import fidelity (synthetic tests: `npm run test:xer`, sections "WP2 1"–"WP2 5"; `npm run test:xml`; `npm run test:xlsx-templates`)
- **Contract finish for CPLI** (`project.deadlineWd`, working days from day 0 on the default calendar; `project.deadlineSource` and `meta.deadline = {source, basis, date, wd}`):
  PROJECT.plan_end_date (P6 *Must Finish By*) → `'plan_end'`; else the latest baseline-project finish, else the latest planned (target) finish → `'baseline'` (`basis` says which, and the import warns);
  else `'none'` (deadlineWd null, CPLI n/c). The EoT register is never read here. The engine's export no longer stamps the scheduled finish into plan_end_date or the scheduled dates into
  target_start/end (both read back as contract / baseline dates); write-back writes the imported Must Finish By and planned dates, or blanks.
- **Scheduling options**: `project.schedOptions` = every SCHEDOPTIONS flag (`present`, `retainedLogic`, `progressOverride`, `progress` = Retained logic / Progress override / Actual dates, `lagCalendar` + `lagCalendarApplied`
  (what the importer used), `floatType`, `criticalType/Hours`, `openCritical`, `externalLinks`, `useProjectEnd`, `multiPath`, `lagEarlyStart`, `useExpectEnd`); parsing is shared with the analysis CPM in `io/schedOptions.js`.
  A version saved without its source file writes them back to SCHEDOPTIONS. `meta.schedOptions` keeps `retainedLogic`, `progressOverride`, `lagEarlyStart`, `useExpectEnd` (now booleans).
- **ERMHDR**: `meta.xerHeader = {version, major, minor, date, product, user, db, dbName, currency, supported, range}`; a version outside v7–v23 warns. Missing tables / columns, unreadable `clndr_data`
  (warned, Mon–Fri assumed), a TASK table without clndr_id, `constraint_type` / `constraint_date` column names are tolerated (matrix in test "WP2 3").
- **Multi-project**: the subject is PROJECT.export_flag Y with tasks (largest when several; the others are listed in `meta.otherSubjects` and the import warns; `opts.projId` overrides). Other projects are stubs / baselines:
  never counted or scored. Relationships to them are carried on `project.extLinks` (+ `project.extStubs` with the stub PROJECT / PROJWBS / TASK rows) and written back by `writeBackXER` as export_flag N projects with fresh ids.
- **Baseline**: `a.blStart` / `a.blFinish` from the baseline project (PROJECT.sum_base_proj_id, else orig_proj_id; matched by task_code; start = actual, else remaining early, else early, else target; finish exclusive; dates before
  day 0 clamp to 0 and are counted in `meta.baseline.clamped`); `a.tgtStart` / `a.tgtFinish` carry the planned dates. `opts.targetIsBaseline` (MS Project baseline 0) promotes them. `meta.baseline` / `project.baselineSource` say which.
- **Formats**: `.p6xml` opens as P6 XML; `writeMSPXML(px)` (mspxml.js) writes MS Project XML (SaveVersion 14) and round-trips through `mspxmlToTables` (leaf `<WBS>` = activity ID); Export to P6 dialog format `msp`.
- **Export field audit** (`test:msp-fields`): `writeBackXER` also writes TASK `duration_type`, `complete_pct_type`, `priority_type` (kept from the source file), RSRC `rsrc_type` and `def_qty_per_hr` (= capacity), TASKRSRC `act_reg_qty` (`a.actQty`) and `remain_qty` of a started assignment (remaining rate x remaining hours; 0 when complete). Other P6 TASK/TASKPRED/RSRC/TASKRSRC fields the importer does not read are not written (ASSUMED: nothing is added for fields nothing reads).
- **TASK driving flag and quantities** (`test:xer-task-fields`): `writeBackXER` writes `driving_path_flag` (Y on the live activities of the longest path to the finish, from `drivingSet` in `analysis/timecost/crash.js`; N elsewhere; a completed or level-of-effort activity keeps the source flag) and `act_/remain_/target_work_qty` and `..._equip_qty` as the sums of the task's assignments (labour incl. roles, and `RT_Equip`; ASSUMED: `RT_Mat` counts in neither). A source value that equals the sum is kept verbatim. Checked on 13 real P6 files: the rule reproduces every file's own quantities (the compiled demo file holds 3 stale tasks), and the driving set equals the file's, except IT00351 (6 started activities; a demo with actuals after its data date).
- **Not implemented** (documented in `analysis/parity/timeCpm.js`): the *Actual Dates* out-of-sequence mode, Use Expected Finish Dates re-derivation, SS-lag-from-early-start, multiple float paths.
