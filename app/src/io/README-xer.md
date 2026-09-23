# XER import / export (`src/io/xer.js`)

`parseXER(text)` → lossless `{header, tables{name:{fields,rows}}}`. `xerToProject(textOrParsed, {projId, day0, day0From})` → `{project, meta}`.
`projectToXER(project, res, opts)` wraps the hardened `engine.toXER`. `roundTrip(text)` = import → export → import + diff.
`decodeXERBytes(bytes)` tries UTF-8 (fatal) then windows-1252 / windows-1251 / gb18030 by heuristics (Spider files carry Cyrillic in ERMHDR).
Test: `npm run test:xer` (fixtures by absolute path on Enrico's OneDrive; missing files → SKIP).

## Field mapping (P6 → engine)

| XER | Engine | Notes |
|---|---|---|
| PROJECT.proj_id (opts.projId, else export_flag=Y with most tasks) | project.name = proj_short_name | all projects listed in `meta.projects` |
| PROJECT.last_recalc_date | **day 0** (`meta.day0`, `meta.dataDate`) | P6's forward pass starts at the data date; `day0From:'planStart'` or `day0:'YYYY-MM-DD'` override |
| CALENDAR.clndr_data DaysOfWeek (1=Sun…7=Sat, day with a shift = work) | `makeCalendar('C'+clndr_id, name, weekMonFirst, day0Weekday, horizon)` | `day_hr_cnt` → `hoursPerDay` (falls back to the longest shift, then 8). Exceptions → `meta.calendars[].exceptions` only |
| PROJWBS parent chain (below proj_node_flag=Y) | `activity.wbs = 'A / B / C'` (short names) | full tree in `meta.wbs` |
| TASK.task_code | `activity.id` (duplicates suffixed `~2`) | `meta.taskIdMap[task_id] = id` |
| TASK.target_drtn_hr_cnt ÷ calendar hoursPerDay | `dur` (round, min 0); TT_Mile/TT_FinMile → 0 | TT_LOE imported as a task (warning) |
| TASK.act_start/act_end/remain_drtn/phys_complete_pct/status | `meta.actuals[id]` | `dur` keeps the ORIGINAL duration |
| TASK.cstr_type/cstr_date (+2) | `meta.constraints[]` + warning | engine has no constraints |
| TASK early/late dates, total_float_hr_cnt | `meta.p6Dates[id] = {ES,EF,LS,LF (ISO), ESd…LFd (day idx), TF_days, driving}` | for UI comparison |
| TASKPRED pred_type PR_xx, lag_hr_cnt ÷ hoursPerDay of the lag calendar | `preds[{id,type,lag}]` | lag calendar from SCHEDOPTIONS.sched_calendar_on_relationship_lag (default successor); duplicates dropped, inter-project links dropped + counted |
| RSRC short_name / RSRCRATE.max_qty_per_hr / cost_per_qty | `resources[{id,name,cap,rate}]` | only resources actually assigned; cap = max_qty_per_hr, else def_qty_per_hr, else 1 |
| TASKRSRC target_qty_per_hr (else target_qty ÷ duration h) | `req[rsrcId] = round(units) ≥ 1` | |
| CURRTYPE base currency | `project.currency` (GBP → '£') | |

## Export (`toXER`, backward compatible)
`opts.start` = ISO/Date of day 0 (default today); `opts.hoursPerDay` (default 8) drives `day_hr_cnt`, shift blob, and every hour field; `opts.cpm` gives late dates + `total_float_hr_cnt`; `activity.wbs` paths become a PROJWBS tree (one node per prefix, task in leaf); currency from `project.currency` (`£`→GBP, `€`→EUR, 3-letter codes pass through, else USD); milestones get their start-day stamp as finish; finishes are exclusive-day → `t-1` at end-of-shift. RSRCRATE emitted with `cap` and `rate/HPD`.

## Assumptions / limits
- Day grid: durations and lags rounded to whole days per calendar; P6 hour-level scheduling (10/22/24 h shifts) is lost.
- Weekly calendars only; holidays/working exceptions are recorded in meta but not scheduled.
- Constraints, actuals, LOE stretching, retained-logic/progress-override options are not applied — logic-only CPM from day 0.
- Round-trip compares activities / links / durations / lags / WBS paths (all 0 mismatches on every fixture).
- PSPLIB job ↔ XER: `task_code = 'J<jobnr>'` (engine convention); job number = trailing integer of the code.
- The PlanLab `j30.tgz` folder on this machine contains only macOS `._` AppleDouble stubs, so fixture 2 falls back to `psplib/j30.sm/j301_1.sm` and tests the XER produced from it.

## Measured (2026-09-23, `npm run test:xer`, 34/34 pass)
| Fixture | Tasks / links | Calendars h/day | P6 makespan (max EF − data date) | Our CPM | ES within ±1 d (not-started) |
|---|---|---|---|---|---|
| 1km_road_1.xer (Spider 5.0.0, cp1251 header) | 17 / 32 | 10 | 36 cd | 32 d | 35.3 % (76.5 % within ±3 d) |
| j301_1 (.sm ↔ XER) | 32 / 48 | 24 | — | 38 = 38 (refCPM) | identical durations + precedence |
| ClientA-REV B2 | 3342 / 3805 | 10 / 24 / 8 | 896 cd | 349 d | 0.0 % — 2367 constraints (960 MSO, 273 MEO, 1134 ALAP), 554 holidays |
| ClientB DWTS Rev C1 | 3108 / 3227 | 22 / 24 / 8 | 388 cd | 728 d | 4.1 % — 937 progressed, 579 constraints, 166 holidays, 7 leads |
| ClientC DWTS Rev C1 | 3115 / 3230 | 22 / 24 / 8 | 412 cd | 728 d | 4.2 % — same causes as ClientB |

Top detectable reasons for the gap (all printed by the test): date constraints (SNET/SO/FO/ALAP) · progressed activities + remaining durations from the data date · calendar exceptions · mixed hours/day and cross-calendar lags (P6 `rcal_Predecessor`) · sub-day granularity / leads / LOE.
