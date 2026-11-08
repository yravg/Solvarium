# New schedule wizard: research (NS-02)

Date 2026-11-08. Feeds PRD `docs/requirements/new-schedule.prd.md` (D7, Q1) and roadmap NS-04/05. Synthetic examples only.
Evidence tags: **FOUND** = read in this repo (file / field named); **ASSUMED** = public knowledge or inference, not confirmed here.
Limit: the Spider help CHM itself is not in the repo (only `docs/parity/spider-help/help-topic-audit-2026-10-15.md`, 679 topics); the audit rows 5, 17, 18 describe New project / Project properties and name the in-app code. Re-check against the CHM topic "New project" before NS-04 freezes defaults.

## 1. Spider Project: project card and new-project flow

### 1.1 What the repo shows (FOUND)
- Audit row 17 "New project": DONE as the F23 new-project wizard (`workspace/windows/F23Window.jsx`, testids `f23-new-*`, logic `workspace/logic/projectProps.js` `newProjectPayload`, `NEW_PROJECT_TEMPLATES` = blank / civil / marine). Audit row 18 "Project properties": name, code rules, version, data date, target, main calendar, notes, baseline, date format, decimals, recalc, critical hours + start/finish basis, current user, logbook depth, default duration, team name, key number, IFC path, chat. Row 5: "New projects and documents options" stores layout name, setup window, variance options (`wsSpiderOptions.js`).
- The app's current wizard is two steps. Step 1: code, name, version, "start from" (blank / civil / marine). Step 2: data date (+ time), target finish (+ time), calendar (5-day Mon-Fri 8 h or 24/7), date format (dd/mm/yyyy, mm/dd/yyyy, yyyy-mm-dd, dd-Mon-yy), critical-if hours, default duration (PROPS_DEFAULTS.defaultDur = 5 wd). Result: one root phase and one milestone, or the civil / marine sample. It does not ask resources, materials, cost, WBS, codes, contract.
- Project code rules (`checkProjectCode`): max 20 chars, allowed characters, unique (F23 rules list `len 20`, `chars`, `unique`).
- PROPS_DEFAULTS: dataTime 08:00, targetTime 08:00, critical hours 0, defaultDur 5, autoRecalc on, format dd/mm/yyyy HH:mm 2 decimals, thresholds highFloat 44 / upper 20 / average 8, baseline code/version/storage empty.

### 1.2 What a finished Spider project holds (FOUND in `public/uploads/spider-demo/1km_road_5.json`, key lists only)
- `project`: Code, Version, Name, Notes, CurTime (unix seconds = data date; ASSUMED from `io/CLAUDE.md` "DirTime read as unix seconds").
- Calendars: `calendars` (Code, Name, MeanWorkDay, WorkDays, WorkHours, Main, WeekCode, Mon..Sat hours), `weeks`, `days` (WeekCode, DayNumber, Start, Fin e.g. 8:00-18:00), `excepts`, `calendarsExcepts`. Demo: one "Work Calendar", 6 days x 10 h = 60 h/week, Main.
- Structure: `wbs` / `wbsCont` (Code, Name, Level, BSC, Calen), `wbsObjects`; `obs`/`obsCont` (departments), `rbs` (resource breakdown), `mbs` (material breakdown); `userFields` + `userFieldsValues` + `fieldsEnumerableValues` (activity codes / custom fields, Type, Enum).
- Work: `activities` (Code, Name, Calen, Type, DPH = Duration/Productivity/Quantity, Alap, Split, Start, Fin, Unit, f_KeyVolume, f_ContinuousWork, f_AutoMileStone, constraints StartDir/FinDir), `links` (PredCode, SuccCode, TypeSF, LagType, LagUnit, Calen, Severity).
- Resources: `resources` (Code, Name, Calen, Type, Number = count/capacity), `resourcesMults` (crews: ContentCodes like "3 mch R 100"), `resourcesSkills` + `resourcesSkillsCont` (skill pools), `assigns` (OperCode, ResCode, Number, Load, Variable), `teams`, `resCenters`.
- Materials: `materials` (Code, Name, SpendInt, SpendLess), `resourcesMaterials`, `activitiesMaterials`, `matSets`.
- Cost: `costs` (Code, Name, Cost, CostCur, e.g. Material / Machine / Labour / Indirect / External), `costCenters`, `activitiesCosts`, `assignsCosts` (PerVolume), `resourcesCosts`, `materialsCosts`.
- Progress / baseline: `performance*` tables (OperCode, Start, Fin, Vol, DurFact), `FactStart/FactFin`, versions via `project.Version`.
- Reports, filters, layouts, users, accessRights: skipped by the wizard.

### 1.3 What the Spider card asks and defaults (ASSUMED from the above; confirm in CHM)
Spider asks few things at creation (code, name, version, calendar, data date) and builds the rest in tables afterwards. The "standard good" the owner means is the **finished-project shape** in 1.2, so the wizard must collect the ingredients of 1.2 that Spider users always end up filling: calendar, WBS, resources/crews, materials, cost items, codes. Default hours: the demo uses 10 h x 6 d; the app's own default is 5 d x 8 h (`ws.props.cal_5`). Packs override (road pack: 6 d x 10 h).

## 2. P6 and MS Project new-project flows (ASSUMED, public knowledge)
- **Primavera P6 (Professional) New Project wizard**: select EPS node; project ID and name; planned start; must-finish-by (optional); responsible manager (OBS); rate type (price/unit set); then Finish. Later, by hand: calendar assignment (global/project), WBS, activity defaults (duration type, % complete type, activity ID prefix and increment, default "Activity type"), resources/roles, codes, baseline. Settings that matter: activity ID prefix/suffix/increment (default prefix "A", increment 10), default duration 5 d, scheduling options (retained logic, progress override), data date = planned start.
- **MS Project New project**: blank, from template, or from existing; then Project Information: start date (or finish date, schedule from), calendar (Standard 8 h, Night shift, 24 h), status date. Options: new tasks auto/manual scheduled, default task type (fixed units/duration/work), default duration unit, currency. Resources: Resource Sheet (name, type work/material/cost, max units, std rate, overtime rate, cost per use).
- **Common core** (all three): identity (id, name), start date, data/status date, calendar, duration unit, currency, WBS structure, resources and rates, activity ID rule. Spider adds crews, skills, materials, cost items, activity codes. Our existing builder (`agent/scheduleBuilder.js` STEPS describe, type, location, start, calendar, milestones, exclude, detail) covers none of the units, WBS mask, ID rule, rates or data date.

## 3. FINAL standard question list (11 questions)
Engine facts (FOUND): project = `{ key, name, unit:'wd', horizon, defaultCal, calendars:{id: makeCalendar(id,name,week[7],day0,horizon)}, resources:[{id,name,cap,rate,color}], activities:[{id,name,wbs,dur,preds:[{id,type,lag}],req:{resId:qty},cal,cstr?,crash,materials?,cost?}], dayCost, deadlineWd, penaltyPerDay, currency, dataDate (day index), ext:{F21 wbs codes, F16 activity codes, F189 contract} }`. Day 0 = project start; durations integer working days. Per-activity `status`, `actStart`, `actFinish`, `remain` give progress (engine.js header ~204). Pack fields (FOUND, `agent/industry/*.js`): `label, detect, scopes[{id,label,wbs,milestones}], calendar{workdays,hoursPerDay,note}, resources[{name,kind,exclusive}], milestones, sequences, dcma{highFloatDays}, cadence, kpis, contracts[], standards[], reference.spec{name,workdays,wbs,activities,caps}`.

Every question: has a default, can show "what this changes" under the field, is skippable unless marked, and writes only on Accept. Pack default source names the pack field.

| # | Question (text) | Spider / P6 field | Pack default source | What it changes | Skip | Validation | Writes |
|---|---|---|---|---|---|---|---|
| Q1 | What is the project called and what kind of work is it? | Spider `project.Code/Name/Version`; P6 Project ID/Name/EPS | `pack.id` via `detectIndustry(text)`; `pack.label` | picks pack (WBS, logic, resources); names the project | no | code 1-20 chars, allowed chars, unique (`checkProjectCode`); name non-empty; pack in `INDUSTRY_PACKS` or "none" | `project.name`, `key`, F23 code/version in the projects store |
| Q2 | Which scope variant? (e.g. new road / widening / resurfacing) | Spider phases chosen; P6 n/a | `pack.scopes[0]` | sets which WBS phases and milestones the template builds | yes (first scope) | id in `pack.scopes` | template parameters -> `activities[].wbs`, milestones |
| Q3 | When does work start, and what is the data date? | Spider `CurTime`/Start; P6 planned start, data date | none; today if blank; data date = start | day 0 and `day0` weekday of calendar; progress cut-off | no | yyyy-mm-dd valid; data date >= start; finish target >= start | calendar `day0`, `project.dataDate` (day index), `deadlineWd` |
| Q4 | What is the working week? | Spider `calendars` MeanWorkDay/WorkDays/WorkHours, `weeks`; P6 calendar | `pack.calendar.workdays` (road 6) and `hoursPerDay` (road 10) | which days count as work; hours per day (informational: engine grid is days) | yes (5 d x 8 h) | workdays 5/6/7 (the engine `week[7]`); hours 1-24 | `calendars.main` via `makeCalendar`; hours stored in `calendars.main.hoursPerDay` ASSUMED (new field; engine ignores) |
| Q5 | Holidays and non-working days? Extra calendars (night shift, 24/7 plant)? | Spider `excepts`, `calendarsExcepts`, resource `Calen`; P6 exceptions | none (pack `calendar.note` text only) | holidays removed from the grid; up to 3 extra calendars | yes | each date valid and inside horizon; calendar id unique; max 4 calendars total | `makeCalendar(..., { nonWorkDays })` (engine.js ~29), `calendars{}`, `activity.cal` per override |
| Q6 | Units, currency and formats? | Spider `format` (date, decimals), `costs.CostCur`; P6 currency; MSP currency | project default: unit wd; currency per language ('$' en, 'Rp' id from builder) | display only plus cost symbol | yes | currency 1-4 chars; date format in the F23 list (4 formats) | `project.unit='wd'` fixed (D5), `currency`, `ext`/props `format` (PROPS_DEFAULTS.format) |
| Q7 | How is the work broken down (WBS levels, ID rule)? | Spider `wbs`/`wbsCont` Level/BSC; P6 WBS, activity ID prefix + increment | `pack.scopes[].wbs` order; prefix 'A', step 10 (P6 default, ASSUMED) | WBS tree and activity ids | yes | levels 1-5; prefix 1-4 chars [A-Z0-9]; step >= 1 | `activities[].wbs` ('A / B' paths), `ext.F21.codes` via `wbsCodes`; ids generated |
| Q8 | What resources and crews do you have, how many, at what rate? | Spider `resources` Number, `resourcesMults`, `resourcesSkills`, `costs` rates; P6 resources/roles, MSP Resource Sheet | `pack.resources[{name,kind,exclusive}]`, `reference.spec.caps`; rates: none (ASSUMED 0 until entered) | resource roster, capacity, levelling on/off | yes (roster without counts = cap 1) | cap integer >= 0; rate >= 0; name unique; activity demand <= cap (same check as builder `over_cap`) | `project.resources[{id,name,cap,rate}]`, `activities[].req`; crews (multi-skill): `ext` ASSUMED, v1 may flatten to resources |
| Q9 | Which materials and cost items matter? | Spider `materials`, `costs` (Material/Machine/Labour/Indirect/External), `costCenters`; P6 expenses; MSP cost per use | none in packs (ASSUMED gap: add `pack.materials` in NS-05); builder detail level `materials`/`cost` | adds qty/unit and cost per activity, cost columns | yes | qty >= 0; unit text <= 8; cost >= 0 | `activities[].materials[{name,qty,unit}]`, `activities[].cost` (shape used by builder `buildProject`), `dayCost`, `penaltyPerDay` |
| Q10 | Which key dates and contract apply? | Spider `activities` milestones + constraints (StartDir/FinDir); P6 milestones, must-finish-by; Contract tab F189 | `pack.milestones`, `pack.scopes[].milestones`, `pack.contracts[]` (ids into `contracts.js`, 19 forms) | milestones with constraints, LD hooks, contract form | yes | dates valid and >= start; contract id in `contractById`; LD >= 0 | milestone activities (dur 0) with `cstr {type, day}` (FNLT etc.), `deadlineWd`, `penaltyPerDay`, `project.ext.F189` (`analysis/contract/devAgreement.js withDevAgreement`), `project.contract.keyDates` ASSUMED shape |
| Q11 | Quality bar and baseline? | Spider baseline version/`project.Version`; F23 baseline code; DCMA thresholds | `pack.dcma.highFloatDays` (road 60; default 44), `pack.cadence`, `pack.standards` | DCMA 14 strict on/off, highFloat limit, set v1 as baseline candidate on Accept | yes | highFloat 1-365; baseline code per `checkProjectCode` | `props.thresholds.highFloat`, baseline code in projects store (F23 `baseline.code`), version 1 saved on Accept |

Activity codes (Spider `userFields` + `userFieldsValues`; P6 activity codes) are folded into Q7: "Add code lists? (area, discipline, responsible)" optional line writing `project.ext.F16.codes` (shape FOUND in `io/xer.js` ~1004, "activity code edited in SchedMate"). Scope parameters (floors, km, vessels) are Q2's pack parameters (PRD story 6) and appear only when the scope needs them.

Order rationale: identity -> dates -> calendar -> structure -> resources -> cost -> dates/contract -> checks. Q1-Q4 are required to build; all others skip to pack defaults. A dropped file (section 4) prefills Q1-Q11 and removes answered questions from the queue; only unanswered ones are asked.

## 4. Dropped-file mapping

### 4.1 Excel / CSV headers (readers: `workspace/logic/importWizard.js` `guessMapping`, `importMapping.js` `excelGrid`, `io/xlsxTemplates.js` `normHeader`)
FOUND: the existing mapper recognises only `id, name, duration, start, finish, float, progress` (`MAP_FIELDS`); WBS comes from indentation (`indentWbs`) or the sheet name (`xlsxTemplates.js` wbs = stack label or sheet name). Predecessors, resource, qty, unit, cost are **not** mapped today: that is the NS-04 extension (`merge.js` input adapter), not new reader code.

| Header seen (normalised) | Maps to | Fills question | Today | Note |
|---|---|---|---|---|
| ID, Activity ID, Task ID, Code | `activities[].id` | Q7 (ID rule inferred: prefix/step from the ids seen) | yes (`GUESS.id`) | `WBS` header also matches `GUESS.id`: treat as WBS when values contain dots/slashes |
| Name, Activity Name, Description, Task | `activities[].name` | none | yes | |
| Duration, Dur, Original Duration | `dur` (wd) | Q4 unit check | yes | "5d", "5 days", "40h": convert to wd with the project hours/day (Q4); hours need Q4 |
| Predecessors, Pred, Depends on | `preds[{id,type,lag}]` | none | no (new) | accept "A10, A20FS+2, 30SS" (same grammar as `projectProps.js` `pr()`); unknown id -> report |
| Start, Early Start, Planned Start | day index from Q3 start | Q3 (earliest start = project start) | yes | dates off the calendar are reported (D5) |
| Finish, End, Early Finish | cross-check only | Q3 target finish (latest finish) | yes | never overrides logic |
| WBS, Phase, Section, Level | `wbs` path | Q7 (levels = depth) | partial | indentation also |
| Resource, Crew, Trade | `req` key | Q8 roster | no (new) | "Excavator x2" -> res + qty; comma/semicolon split |
| Qty, Quantity | `materials[].qty` or `req` qty | Q8/Q9 | no | decided by Unit |
| Unit, UoM | `materials[].unit` | Q9 | no | m3, m, t -> material; "crew"/"men" -> resource |
| Cost, Budget, Amount | `cost` | Q9 + Q6 currency symbol | no | strip symbol, set Q6 |
| % Complete, Progress, Physical % | `status`, `remain`, `actStart` | Q3 data date required | yes (`progress`) | without a data date, ask Q3 |
| Calendar | `cal` | Q4/Q5 | no | unknown name -> new calendar proposal |
| Constraint, Must finish | `cstr` | Q10 | no | |

Headers matched by the learned mapping (`learnedMapping(templates, headers, fingerprint)`) are reused first; unmapped headers are listed, never dropped silently (`importMapping.js` rule).

### 4.2 Structured files: which answers they fill directly (readers FOUND: `io/readSchedule.js` detectFormat; `xer.js`, `p6xml.js`, `mspxml.js`, `sprj.js`, `spider.js`)
| Source | Fills directly | Not in the file (ask) |
|---|---|---|
| XER (P6) | Q1 name/code (PROJECT), Q3 data date (last_recalc_date) + start, Q4/Q5 calendars (CALENDAR `clndr_data`, `day_hr_cnt`, exceptions), Q7 WBS (PROJWBS) + activity ids, Q8 resources + rates (RSRC, TASKRSRC `cost_per_qty`), Q10 constraints + milestones (`cstr_type`), progress (`phys_complete_pct`, `act_start_date`), activity codes (ACTVCODE, `ext.F16`) | Q2 scope, Q6 currency (CURRTYPE partly), Q11 |
| P6 XML | same set as XER via `p6xml.js` | same |
| MSP XML | Q1 name, Q3 start/status date, Q4 calendars (Calendars/WeekDays/Exceptions), Q7 outline, Q8 resources + rates (Resource StandardRate), links with lag, constraints | Q9 materials (MSP has material resources), Q10 contract, Q11 |
| Spider (.json/.sprj/tables) | Q1 `project.Code/Name`, Q3 `CurTime`, Q4/Q5 `calendars/weeks/days/excepts`, Q7 `wbs/wbsCont`, Q8 `resources/resourcesMults/resourcesSkills/assigns`, Q9 `materials/costs`, links, progress `FactStart`; this is the richest source | Q10 contract, Q11 |
| PSPLIB .sm | activities, logic, resource demand/capacity only | everything else |
Rule: values read from a structured file are shown on the question as "from file" (editable); the question is auto-answered but still visible in the summary (PRD S5 review).

## 5. Merge-plan edge cases (for `analysis/newschedule/merge.js`, PRD D2/D3)
Plan = pure function (templateProject, fileProject, options) -> `{ matched, added, keptFromTemplate, dropped, warnings, errors }`. Each case below needs a hand-computed test.

| # | Case | Rule | Test example (synthetic) |
|---|---|---|---|
| E1 | ID match | same `id` (case-insensitive, trimmed): file wins for dur, dates, progress, calendar, preds; template keeps wbs unless file has WBS | template A100 "Excavate" 5 wd, file A100 "Excavate" 8 wd -> 8 wd, 1 matched |
| E2 | ID match, different names | still a match by ID; warn "name differs" (not an error) | A100 "Excavate" vs "Dig trench" -> matched + warning |
| E3 | WBS+name match | no ID match: normalise (lowercase, collapse spaces, drop punctuation) wbs path + name; exact only; fuzzy is off by default | "Site / Piling zone A" vs "site/piling zone a" -> match |
| E4 | Duplicate IDs in file | second and later get suffix `-2`, `-3` and a warning; never merge two file rows into one | two rows "A10" -> A10, A10-2 |
| E5 | Duplicate WBS+name in template | ambiguous: match none, report "ambiguous", add file row | two "Inspection" under same WBS |
| E6 | One file row matches two template rows (ID vs name) | ID match takes priority; the name match is dropped from the plan with a warning | |
| E7 | Unmatched file row | added under its WBS, else under "Imported" WBS | |
| E8 | Template row with no match | stays flagged "from template" by default (PRD Q2); option drops them; counts must add up: matched + added + kept + dropped = rows in result + dropped | |
| E9 | Calendars differ | file calendar id unknown to project: create a project calendar from the file (weekly pattern + holidays) and map; a file calendar that equals the project main (same week and holidays) reuses it; a file duration in hours converts with the file calendar hours/day, not the project's | file 8 h/day 40 h = 5 wd; project 10 h/day: report "converted with file calendar" |
| E10 | Unknown predecessor | link to an id in neither file nor template: drop the link, warn with the row id; if that leaves a non-start activity with no predecessor, DCMA #1 will flag it | pred "Z9" |
| E11 | Cycle | after merge run Kahn peel (the `loopMembers` pattern in `scheduleBuilder.js`); list members, error blocks Accept; nothing written | A->B->A |
| E12 | Self link / duplicate link | self link removed with warning; duplicate (same pred, type) keeps the last lag | |
| E13 | Dates outside calendar | file start on a non-working day: report, snap by calendar rule `firstIdxAtOrAfter` only after preview; never move silently (D5) | start on Sunday, 5-day week |
| E14 | Progress vs data date | percent complete with no data date: ask Q3; actual dates after the data date: warn; completed activity with open predecessors: warn | |
| E15 | Units / types | duration "0" -> milestone; negative or non-integer duration -> round with warning, negative -> error | |
| E16 | Resource over capacity | file demand > Q8 capacity: raise capacity? default no, report `over_cap` as builder does | demand 3, cap 2 |
| E17 | Big or hostile file | `io/uploadGuard.js` limits; reader error text shown in the wizard, wizard state kept, no partial write (PRD A5) | |
| E18 | Determinism | same inputs + order of rows stable-sorted by (wbs order, id) -> byte-identical project (PRD A4) | |

## 6. Open items
1. Spider help CHM topic "New project" / "Project properties" not re-read: Q1-Q11 defaults for hours per day, ID prefix and step are ASSUMED (P6-like). Confirm before NS-04 freezes `questions.js`.
2. Storage of per-calendar `hoursPerDay`, crews (multi-resource) and skills in the day-grid project: no field found; v1 proposal = flatten crews to resources, keep hours as informational on the calendar. Owner/lead to confirm or route through `spiderSyncEdit` for Spider-source projects.
3. Packs carry no materials, rates or cost items: NS-05 must add `pack.materials`, `pack.rates` (synthetic) or Q9 stays empty by default.
4. `project.ext.F189` / `project.contract.keyDates` shapes taken from file headers only; read `analysis/contract/model.js`, `seed.js` before wiring Q10.
5. Mapper gap: predecessors, resource, qty, unit, cost, calendar columns are not mapped by `importWizard.js` today (section 4.1); decide whether NS-04 extends `MAP_FIELDS` (touches F16) or keeps a wizard-local mapper.
6. Owner questions from PRD section 8 (Q1-Q3) unchanged; defaults taken.
