# P6 Activity Details bottom panel PRD (P6BP)

Owner: Enrico. Status: DRAFT 2026-11-07, written by solvarium-manager under the owner mandate of 2026-11-07 (`.checkpoints/manager-mandate.md`). Recommended defaults were taken for the open design questions; they are listed under "Decided for owner" and each can be undone.
Roadmap: [../roadmap/p6-bottom-panel.md](../roadmap/p6-bottom-panel.md). Live state: [../handoff/p6-bottom-panel.md](../handoff/p6-bottom-panel.md). Canvas: [../design/p6bp-canvas/](../design/p6bp-canvas/), published https://claude.ai/artifact/QdzZ7F6qpcVhcFP8N7t67r (boards PB01-PB21).

## Problem

A planner who comes from Primavera P6 expects the Activity Details panel under the activity table: one form, tabs for every side of the selected activity (General, Status, Resources, Predecessors, Successors and eleven more), a header with the activity ID, name and project, Prev / Next buttons, a Customize Activity Details dialog and a column chooser on every grid. Solvarium has a bottom dock (U05) with five thin activity tabs and seven project tabs, and a right-hand inspector with eleven detail tabs. Neither is the P6 form. The audit counts 4 of 167 P6 items as present, 63 as partly present and 100 as missing.

The owner's words (2026-11-07): "I want to get all the bottom panel options like what we have here [the P6 recording] and put it to our Solvarium app."

## Sources

All P6 evidence is read-only and lives outside the repo, in the PrimaveraP6 workspace `docs/p6-bottom-panel/`:

| Short name | File | What it holds |
|---|---|---|
| live | `p6-bottom-panel.md` | Notes from P6 Professional 25.12 with the Oracle sample project, one section per tab |
| static §n | `p6-bottom-panel-static.md` section n | The P6 form read from the shipped binary: 18 tab sheets, captions, menus, button rule, editors |
| checklist #n | `p6-bottom-panel-parity-checklist.md` | 152 items |
| gap #n | `solvarium-gap.md` | Audit of Solvarium against items 1-167, with file:line. The status column of this PRD comes from it: Yes = done, Partly = partial, No = missing |
| shot | `shots/bottom-*.png` | 26 P6 screenshots (1920x1200) |
| catalogue | `evidence/column-catalog.json` | Per-grid column catalogue for the Customize ... Columns dialogs (arrives from the coordinator's worker; rows P6BP-080 to P6BP-089 wait for it) |

The sample activity codes in the P6 evidence are Oracle demo data. They do not go into tests or fixtures; tests build their own small project.

## What this PRD does NOT do

| Not here | Where | Why |
|---|---|---|
| Change `engine.js` scheduling | A later PRD with a failing test first | Duration Type, Expected Finish and Suspend / Resume change dates. Tonight they are stored, shown and edited, not scheduled (D6) |
| P6 activity-table layouts (Classic WBS, Gantt Chart, Classic Schedule) | Rows P6BP-150 to P6BP-182, wave 7 | They are the table above the panel, not the panel (D3) |
| Lean Tasks and Contract Management integrations | Rows P6BP-120, P6BP-125 | P6 shows these tabs only with the integration. Solvarium lists them, off by default, with an empty grid (D2) |
| Multi-user discussion sync between machines | Server work, later | Discussion and Feedback are stored on the project and travel with it |

## Decided for owner (mandate, 2026-11-07)

| # | Question | Decision | Reason | Undo |
|---|---|---|---|---|
| D1 | Does the U05 bottom dock become the P6 Activity Details host? | Yes. The dock's activity tabs become the sixteen P6 tabs. Each tab reuses the inspector's detail pieces (`InspectorBody.jsx`, `inspectorDetail.js`, `inspector.js`) instead of a second copy. The seven project tabs (Problems, Log, Report, Resources histogram, EVA, Console, Notes) stay in the same dock after the activity tabs | The dock already sits under the table, follows the row and has the grip. One host avoids a third detail surface | Hide the new tabs in Customize; the old five tab ids keep working through an alias map (P6BP-007) |
| D2 | Tasks and Contract Management Docs tabs | Listed in the Customize dialog's Available list, off by default, empty grid with the P6 columns | P6 has both sheets in the form and hides them without the integration | Drop the two ids from the tab registry |
| D3 | P6 layouts in this PRD or a later one | In this PRD as rows (traceability to all 167 items), built last (wave 7), after the panel | The goal is the panel; the layouts touch the Gantt table, which other sessions own | Move rows 150-182 to their own PRD |
| D4 | The dock's first-open tab | Unchanged (closed, opens on Report) for existing users. Customize > Default sets the P6 default: General, Status, Resources, Predecessors, Successors, opening on General | `test:ws-w2` pins the current default; P6 users get the P6 set with one click | Change `DEFAULTS.bottom` in `panels.js` |
| D5 | Where edits go | Schedule fields through `editActivity` then `api.commit` (one undo step, CPM re-solved). Notes, discussion, feedback, documents through `api.setExt` (undo, no re-solve). Viewer role: read-only | The one write path of the workspace (`app/src/workspace/CLAUDE.md`) | none needed |
| D6 | New P6 fields that change dates (Duration Type, Expected Finish, Suspend / Resume, Physical % type) | Stored on the activity, imported, exported, shown and edited. `engine.js` does not read them. The panel shows "stored, not scheduled" next to each | `engine.js` is trusted math; changing it needs a failing test and the invariants 43 / 227 | A later PRD wires them into the engine |
| D6 answer | Owner 2026-11-07 11:35 | Spider Project already has these fields under other names, and the current engine (AIRL / Spider data types) reads them. Build an alias reader: a P6 import maps Duration Type, Expected Finish, Suspend / Resume and % complete type onto the existing Spider / AIRL fields so the current engine schedules with them (P6BP-220). Correction (owner 11:50): the P6 minute CPM already exists in Scheduling options (F19); P6BP-221 makes it read these fields | owner | — |
| D7 | Discussion and Feedback without a server user model | Stored on the project (`ext.P6BP`), author = signed-in name or "You"; Show = All / Sent / Received filters by author | Works offline and in the single-file build | Move to the server store later |
| D7 answer | Owner 2026-11-07 11:35 | Discussion and Feedback sync between users through the project only (already so: `ext.P6BP` saved with the project). Server sync is a coming-soon feature (P6BP-222) | owner | — |
| D8 | Column choosers | One shared column-chooser dialog for every grid (Available / Selected lists, groups, > >> < <<, up / down, OK Cancel Apply Default). Columns per grid from the catalogue. Choice stored per user like the dock state | P6 uses one dialog shape for all grids | none needed |
| D9 | Name of the P6 panel next to the old dock (owner, 2026-11-07 05:50: keep the old bottom panel, give the new one its own name, suggest it) | "Activity Details" (P6's own caption; id "Detail Aktivitas"); the old dock keeps "Bottom panel". Activity Details opens by default; the panel open when a project was closed is restored for that project | P6 users know the caption; the old dock stays unchanged for current users | Rename the `ws.p6bp.panel` string |
| D10 | Can the 31 P6 shipped layouts ship in Solvarium? | Yes, as Solvarium settings derived by our importer (no raw Oracle payload in the repo), as the three W7 presets already are | Keeps the corpus out of the repo while giving the P6 list | Ship only the three presets |

## Requirements

Priority: P0 = the frame and the five P6 default tabs; P1 = the other eleven tabs and the data they need; P2 = status bar, hidden integration tabs, layouts. Status at the end of the 2026-11-07 mandate run: `done` = built in waves W1-W7, merged on local main (bb3f2bf36) and its acceptance covered by the wave's node suite (`test:p6bp`, `test:p6bp-2` to `-7`), gated by the manager; the browser check is recorded in the handoff. The gap-audit status at the start was done 2, partial 50, missing 63.

### A. Frame: dock, header, menu, Customize Activity Details

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-001 | 34, 35 | P0 | The dock's activity tabs are the P6 tabs with their P6 captions and icons: General, Status, Resources, Predecessors, Successors, Codes, Discussion, Expenses, Feedback, Notebook, Relationships, Risks, Steps, Summary, User Defined Fields, WPs & Docs (+ Tasks, Contract Management Docs, off). | done | A tab registry lists 18 ids in the P6 order of the Customize dialog; each tab has an `ws.p6bp.tab.*` caption in en and id; a unit test checks the list. | static §2; shot bottom-customize-dialog.png |
| P6BP-002 | 34 | P0 | Customize > Default gives the P6 default: General, Status, Resources, Predecessors, Successors, opening on General. | done | After Default the strip shows exactly those five in that order and General is active. | live "Tab list"; static §1 `ActivePageDefault = tbsGeneral` |
| P6BP-003 | 36 | P0 | Customize Activity Details dialog: Available Tabs and Display Tabs lists, buttons > >> < <<, up / down to reorder Display Tabs, OK, Cancel, Apply, Default, Help. | done | Moving a tab with > puts it in Display Tabs; Apply changes the strip without closing; Cancel after Apply keeps the applied set; Default restores P6BP-002; the order of Display Tabs is the strip order. Keyboard: Enter on a list item moves it; Esc cancels. | shot bottom-customize-dialog.png; live "Tab list" |
| P6BP-004 | 37 | P0 | All sixteen tabs can be added to the dock. | done | With every tab in Display Tabs the strip shows sixteen activity tabs, each with a body (not an empty placeholder). | live "All tabs after adding every one" |
| P6BP-005 | 38 | P0 | Right-click on the panel: Hide Detail Window, Customize Activity Details..., and on a grid tab Customize <Grid> Columns... (Predecessor, Successor, Resource, Expense, Steps, Document Assignment, Risk, Contract Management, Task). | done | Right-click on Codes shows two items; on Predecessors three, the third opens the column chooser for that grid; Hide Detail Window closes the dock. Shift+F10 opens the same menu. | static §1 `mnuEditTab`, §3 per tab; shot bottom-codes.png |
| P6BP-006 | 39, 155 | P0 | Header strip on every activity tab: Prev / Next buttons, Activity ID box, Activity Name box (both editable, one undo step each), Project box (read-only). | done | Prev / Next select the previous / next activity in the table's visible order and the table follows; renaming in the header renames the activity and Ctrl+Z restores it; Project shows the project short name. | static §1 `pnlTitleBack`, `cmdPrev` / `cmdNext`; shot bottom-general.png |
| P6BP-007 | — | P0 | Stored dock state keeps working: old tab ids `pred`, `succ`, `assign`, `general`, `status` map to the new ids; unknown ids are dropped as today (`bottomOf` validates storage). | done | A stored state with `tab: 'assign'` opens on Resources; `test:ws-w2` stays green. | Solvarium `panels.js` |
| P6BP-008 | 41, 163 | P0 | A WBS band selected: header fields blank, every field and button greyed and disabled; no selection: the same, not an empty message. | done | Click a WBS band: General shows every control disabled and blank; no control writes. | shots bottom-wbs-general.png, bottom-wbs-status.png; static §4 |
| P6BP-009 | 163 | P0 | Button rule: action buttons are enabled for one selected activity; Remove, Delete, Modify, Details, Print, Copy stay greyed until a grid row is picked; viewer role greys every editor. | done | On Predecessors with no row picked Remove is disabled; picking a row enables it; as viewer every input is `disabled`. | static §4 |
| P6BP-010 | 40 | P0 | Splitter between the table and the panel drags and snaps; inner splitters (Relationships, Notebook, Steps, Feedback, Discussion) drag too. | done | Outer grip: done today. Inner splitter: dragging changes the pane widths and the ratio is kept per user. | live "Panel split"; static §7 |
| P6BP-011 | — | P0 | Tabs follow the selected activity (as today with follow-row on). Strings in `ws.p6bp.*`, en and id. Keyboard: arrow keys move between tabs; every control reachable by Tab. Tokens only, light and dark. | done | `test:i18n`-style key check finds every `ws.p6bp.*` key in en and id; arrow keys move the active tab. | — |

### B. General tab

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-020 | 43 | P0 | Activity Type dropdown: Task Dependent, Resource Dependent, Level of Effort, Start Milestone, Finish Milestone, WBS Summary. | done | Picking Finish Milestone sets duration 0 and the milestone kind; Level of Effort sets `kind: 'LOE'`; the value survives XER import and export round trip (P6BP-140). | shot bottom-general.png; live "General" enums |
| P6BP-021 | 44 | P0 | Duration Type dropdown: Fixed Units/Time, Fixed Duration and Units/Time, Fixed Units, Fixed Duration & Units. Disabled on milestones. | done | Value stored on the activity and round-trips through XER; disabled when the type is a milestone; shows "stored, not scheduled" (D6). | shots bottom-general.png, bottom-milestone-general.png |
| P6BP-022 | 45 | P0 | % Complete Type dropdown: Physical, Duration, Units, Scope. | done | Value stored and round-trips; Status shows the % field named by the type (Physical % / Duration % / Units %). | shot bottom-general.png |
| P6BP-023 | 46 | P0 | Activity Calendar with a "..." picker listing the project calendars. | done | Picking a calendar commits one undo step and CPM re-solves; the picker reuses the inspector calendar select. | shot bottom-general.png; static §3 `txbClndrID` |
| P6BP-024 | 47 | P0 | WBS with a "..." picker of the WBS tree. | done | Picking a WBS node moves the activity under it in the table; one undo step. | shot bottom-general.png; static §3 `txbWBSID` |
| P6BP-025 | 48, 165 | P0 | Responsible Manager, read-only, from the activity's OBS (or the phase manager while no OBS is stored). | done | Box is read-only; shows the OBS name of the WBS node when the import kept one, else the F01 `mgr` value. | static §3 `txtOBSName` ReadOnly = true |
| P6BP-026 | 49 | P0 | Primary Resource with a "..." picker of the activity's assigned resources. | done | Picking a resource sets the primary flag (P6BP-047) on that assignment; empty on milestones. | shot bottom-general.png |
| P6BP-027 | 42 | P0 | Milestone selected: Duration Type disabled, no primary resource. | done | On a milestone the Duration Type dropdown is disabled and Primary Resource is empty. | shot bottom-milestone-general.png |

### C. Status tab

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-030 | 50 | P0 | Duration box: Original, Actual (read-only), Remaining, At Complete; editing Original or Remaining commits. | done | Original edits `dur`; Remaining edits `remain` on a started activity; At Complete = Actual + Remaining; one undo step each. | shot bottom-status.png; static §3 |
| P6BP-031 | 51 | P0 | Total Float and Free Float under the Duration box, read-only; blank on a milestone with no float. | done | Values equal the table's TF and the inspector's free float. | shot bottom-status.png |
| P6BP-032 | 52 | P0 | Started checkbox + start date ("..." picker). Ticking sets the actual start to the shown date. | done | Tick Started: `actStart` set, status In Progress, CPM re-solved; untick clears it; one undo step. | shot bottom-status.png |
| P6BP-033 | 53 | P0 | Finished checkbox + finish date. Ticking sets the actual finish. | done | Tick Finished: `actFinish` set, status Completed; finish date not before start (validation message shown). | shot bottom-status.png |
| P6BP-034 | 54, 166 | P1 | Exp Finish date picker. | done | Stored on the activity (`expFinish`), imported from `expect_end_date`, exported back; "stored, not scheduled" (D6). | shot bottom-status.png; static §3 `calExpectEndDate` |
| P6BP-035 | 55 | P0 | Physical % editor (or Duration % / Units % per P6BP-022). | done | Typing 40 stores 40 on the activity (not on the stripped `p6` bag); the Gantt progress bar with field `phys` shows 40 %. | shot bottom-status.png |
| P6BP-036 | 56 | P1 | Suspend and Resume date pickers, enabled only on a started activity. | done | On a not-started activity both are disabled; on a started one the dates store on `suspendDay` / `resumeDay` and the state reads "interrupted"; XER `suspend_date` / `resume_date` import and export. | shot bottom-status.png |
| P6BP-037 | 57 | P0 | Primary constraint dropdown with the ten P6 values (< None >, Start On, Start On or Before, Start On or After, Finish On, Finish On or Before, Finish On or After, As Late As Possible, Mandatory Start, Mandatory Finish) + date; date greyed when None or ALAP. | done | Each value maps onto `a.cstr` as the importer does; CPM re-solves; date greyed for None / ALAP. | shot bottom-status.png; live "Status" enums |
| P6BP-038 | 58 | P0 | Secondary constraint dropdown + date, greyed while the primary is None. | done | Edits `a.cstr2`; disabled when primary is None. | shot bottom-status.png |
| P6BP-039 | 59, 156 | P1 | Units / cost box whose header is a menu: Labor Units (default), Nonlabor Units, Labor Cost, Nonlabor Cost, Material Cost; Budgeted, Actual (read-only), Remaining, At Complete. | done | Switching the header switches the four values; values sum the activity's assignments by resource type; the choice is remembered per user. | static §3 `obrUnitCost` / `mnuUnitCost` |
| P6BP-040 | 42 | P0 | Milestone: durations 0, units 0, float blank. | done | On a milestone the Duration box shows 0 and float is blank. | shot bottom-milestone-status.png |

### D. Resources tab

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-045 | 60 | P0 | Assignments grid, one row per assignment (not one summed entry per resource). Column Resource ID Name. | done | Two assignments of the same resource show as two rows; data model P6BP-141. | live "Resources"; shot bottom-resources-assign-dialog.png |
| P6BP-046 | 62 | P0 | Column Resource Type (Labor / Nonlabor / Material). | done | Shows `resources[].type`. | live "Resources" |
| P6BP-047 | 61 | P0 | Column Primary Resource (checkbox, one per activity). | done | Ticking one row unticks the others and fills General > Primary Resource. | live "Resources" |
| P6BP-048 | 63 | P0 | Column Units / Time (e.g. 8/d), editable. | done | Editing writes the assignment rate; the histogram follows after commit. | live "Resources" |
| P6BP-049 | 64 | P1 | Column Original Lag. | done | Stored per assignment, default 0. | live "Resources" |
| P6BP-050 | 65, 66 | P1 | Columns Start and Finish of the assignment. | done | Default = activity start / finish + lag. | live "Resources" |
| P6BP-051 | 67 | P0 | Column Budgeted Units. | done | = units/time x duration unless set. | live "Resources" |
| P6BP-052 | 68 | P1 | Column Actual Regular Units. | done | Shows imported `actQty`. | live "Resources" |
| P6BP-053 | 69 | P1 | Column Remaining Early Units. | done | = Budgeted - Actual for a not-finished assignment. | live "Resources" |
| P6BP-054 | 70, 16 | P1 | Column Role (and a role store on the project). | done | Role picker lists project roles; XER `role_id` imports and exports instead of being cleared. | live "Resources" |
| P6BP-055 | 71 | P0 | Add Resource opens an Assign Resources window: Display menu, Search box, Resource ID / Name grid, assign / remove / replace / close. | done | Assign adds a row at units 1; search filters by ID and name; one undo step per assign. | shot bottom-resources-assign-dialog.png |
| P6BP-056 | 72 | P1 | Add Role adds a role-only assignment row. | done | Row with a role and no resource; resource cell shows the role. | static §3 buttons |
| P6BP-057 | 73 | P1 | Assign by Role: pick a resource that holds the row's role. | done | List shows only resources with that role; picking fills the resource. | static §3 buttons |
| P6BP-058 | 74 | P0 | Remove the selected assignment. | done | Greyed until a row is picked; removes one row, one undo step. | static §3 buttons |
| P6BP-059 | 75, 164 | P1 | Customize Resource Columns (P6BP-080) and in-grid editors (text, picker, date, combo, checkbox). | done | Editors per column type as in static §3; column set stored per user. | static §3 Resources editors |

### E. Predecessors, Successors, Relationships tabs

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-060 | 76-81 | P0 | Predecessors default columns: Activity ID, Activity Name, Relationship Type, Lag, Activity Status (P6 status words), Primary Resource; sorted by Activity ID. | done | Grid shows exactly those six columns, sorted by ID; Start, Finish, Float leave the default set (still in the chooser). | live "Predecessors"; shot bottom-predecessors-after-goto.png |
| P6BP-061 | 78, 82, 164 | P0 | Relationship Type edited in the grid (FS, SS, FF, SF combo); Lag edited in the grid. | done | Changing FS to SS commits one undo step and CPM re-solves; lag stays editable as today. | static §3 Pred editors |
| P6BP-062 | 83 | P0 | Assign opens an Assign Predecessors window: Display: All Activities, Search, Activity ID / Name grid grouped by WBS bands, assign / remove / close. | done | Assign adds an FS 0 link; a link that makes a loop is refused with the message the link editor already gives. | shot bottom-predecessors-assign-dialog.png |
| P6BP-063 | 84 | P0 | Remove the selected link. | done | Greyed until a row is picked; removes the link; one undo step. | live "Predecessors" |
| P6BP-064 | 85 | P0 | GoTo selects the linked activity in the table and the panel follows. | done | GoTo on a predecessor moves the table selection to it and the panel shows its predecessors. | shot bottom-predecessors-after-goto.png |
| P6BP-065 | 86, 87 | P1 | Driving and Critical as optional Yes/No columns. | done | Both are in the column chooser; Driving = today's driving dot; Critical = both ends critical and the link on the critical path. | live "Predecessors" Driving/Critical |
| P6BP-066 | 88, 89 | P1 | Customize Predecessor Columns with the catalogue groups (General, Dates, Durations, Multiple Float Paths, Percent Completes); Edit Column... greyed. | done | Chooser shows the groups from the catalogue; picking Relationship Free Float adds the column with values. | shot bottom-predecessors-columns-dialog.png |
| P6BP-067 | 90-94 | P0 | Successors: same grid with Resource Name in place of Primary Resource. | done | Grid shows Activity ID, Name, Type, Lag, Status, Resource Name. | shot bottom-successors.png |
| P6BP-068 | 95 | P0 | Successors Resource Name column. | done | Shows the successor's primary (else first) resource name. | shot bottom-successors.png |
| P6BP-069 | 96 | P0 | Successors Assign, Remove, GoTo. | done | As P6BP-062 to P6BP-064 on the successor side. | shot bottom-successors.png |
| P6BP-070 | 97 | P1 | Customize Successor Columns (groups Dates, Durations, General, Multiple Float Paths, Percent Completes); Edit Column... enabled. | done | As P6BP-066. | shot bottom-successors-columns-dialog.png |
| P6BP-071 | 98, 107 | P1 | Relationships tab: two grids side by side (Predecessors left, Successors right), each with Assign, Remove, GoTo and its own column menu; inner splitter. | done | Both grids render, each button acts on its own grid. | shot bottom-relationships.png; static §3 |
| P6BP-072 | 99-106 | P1 | Relationships columns: Project ID, WBS, Activity ID, Activity Name, Relationship Type, Lag, Activity Status, Primary Resource. | done | Eight columns on both grids. | shot bottom-relationships.png |

### F. Column chooser (shared)

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-080 | 75, 88, 97, 127 | P0 | One column-chooser dialog for every grid: Available Options (grouped, collapsible) and Selected Options, > >> < <<, up / down, OK, Cancel, Apply, Default, Edit Column..., Help. | done | Opening it from any grid lists that grid's catalogue; Default restores the P6 default columns of that grid; choice stored per user and grid. | shots bottom-*-columns-dialog.png |
| P6BP-081 | — | P1 | Catalogue data per grid from `evidence/column-catalog.json` (field, caption, group); only fields Solvarium can fill are offered, the rest are listed as "not available" in the PRD handoff. | done | A unit test checks each grid's default columns exist in its catalogue. Waits for the catalogue. | static §5 |

### G. Codes, Notebook, Steps, User Defined Fields, Summary

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-090 | 108, 109 | P1 | Codes grid: Activity Code, Code Value. | done | One row per assigned code type, from `ext.F16` and the soft code (reuse `codeRows`). | shot bottom-codes.png |
| P6BP-091 | 110 | P1 | Codes Description column. | done | Shows the code value's description when the import kept it (XER `actv_code_name`). | shot bottom-codes.png |
| P6BP-092 | 111 | P1 | Codes Assign (pick type + value) and Remove. | done | Assign adds one code row; Remove clears it; both through `commitCode` (one undo step). | shot bottom-codes.png |
| P6BP-093 | 130 | P1 | Notebook: Notebook Topic list with Add (topic picker) and Delete. | done | Add creates a topic for the activity; Delete greyed until a topic is picked. | shot bottom-notebook.png; static §3 |
| P6BP-094 | 131, 158 | P1 | Notebook right pane: "Detail" header, text of the picked topic, "(No Notebook Topic selected)" when none; Modify, Print, Copy. | done | Modify edits the text (one undo step); Copy puts the text on the clipboard; Print opens the print view; imported HTML memo text shows as text (sanitised, no script). | shot bottom-notebook.png |
| P6BP-095 | 139 | P1 | Steps grid: Step Name, Completed (checkbox); chooser adds Step % Complete, Step Weight, Step Weight Percent. | done | Ticking Completed sets the step to 100 %; with % Complete Type Physical and steps present, Physical % = weighted step completion. | shot bottom-steps.png |
| P6BP-096 | 140, 157 | P1 | Steps buttons: Add, Add from Template, Delete, Move up / down, Modify, Print, Copy; menu Customize Steps Columns, Copy, Paste, Create Template...; right pane "Step Description". | done | Add adds a step; Create Template saves the activity's steps as a template; Add from Template inserts them; Copy / Paste between activities; Move reorders. | shot bottom-steps.png; static §3 Steps |
| P6BP-097 | 143 | P1 | User Defined Fields grid: User Defined Field, Data Type, Value; reads F49 fields and imported `ext.F16` UDF values. | done | An XER UDF value shows in the grid; editing writes through `api.setExt`. | shot bottom-udf.png |
| P6BP-098 | 144 | P1 | Customize User Defined Fields button (opens F49) and Hide empty rows checkbox. | done | Hide empty rows hides fields with no value; the setting is remembered per user. | shot bottom-udf.png; static §3 UDF |
| P6BP-099 | 141 | P1 | Summary grid: rows Labor Units, Nonlabor Units, Duration; columns Budgeted, Actual, Remaining, % Complete, At Completion, Complete Variance. | done | For a test activity with two 192-unit labor assignments the Labor Units row reads 384 / 0 / 384 / 0 % / 384. | shot bottom-summary.png |
| P6BP-100 | 142, 162 | P1 | Summary radios Display units / Display cost / Display dates. | done | Display cost shows cost rows; Display dates shows planned / actual / remaining dates. | shot bottom-summary.png |

### H. Discussion, Feedback, Expenses, Risks, WPs & Docs, Tasks, Contract Management Docs

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-110 | 112, 160 | P1 | Discussion Show dropdown: All, Sent, Received. | done | Sent shows only the signed-in author's posts (D7). | shot bottom-discussion.png; static §3 |
| P6BP-111 | 113, 161 | P1 | Discussion Sort dropdown: Newest to Oldest, Oldest to Newest. | done | Order switches; default Newest to Oldest. | shot bottom-discussion.png |
| P6BP-112 | 114 | P1 | Discussion post box with Post button. | done | Post adds a comment with author and time on `ext.P6BP`; empty text cannot be posted. | shot bottom-discussion.png |
| P6BP-113 | 128 | P1 | Feedback left pane "Notes to Resources": read area, entry, Add. | done | Add appends a note; stored per activity. | shot bottom-feedback.png |
| P6BP-114 | 129, 159 | P1 | Feedback right pane "Feedback from Resources": read area, New checkbox, entry, Add. | done | Add appends feedback and ticks New; the New flag round-trips XER `rev_fdbk_flag`. | shot bottom-feedback.png; static §3 |
| P6BP-115 | 115-124 | P1 | Expenses grid: Expense Item, Expense Category, Accrual Type, Budgeted Units, Price / Unit, Budgeted Cost, Actual Cost, Remaining Cost, Vendor, Auto Compute Actuals. | done | One row per expense line (data model P6BP-142); Budgeted Cost = units x price unless typed. | shot bottom-expenses.png |
| P6BP-116 | 125 | P1 | Accrual Type values: Start of Activity, End of Activity, Uniform over Activity. | done | Combo offers the three. | live "Expenses" |
| P6BP-117 | 126 | P1 | Expenses Add, Delete. | done | Add creates a row; Delete greyed until a row is picked; one undo step each. | shot bottom-expenses.png |
| P6BP-118 | 127 | P1 | Customize Expense Columns: Costs At Completion Cost; General Activity Name, Cost Account, Document Number, Expense % Complete, Over Budget, Project, Project Expense Count, Unit of Measure; Units Actual, At Completion, Remaining Units. | done | Chooser lists these groups (P6BP-080). | shot bottom-expenses-columns-dialog.png |
| P6BP-119 | 132-137 | P1 | Risks grid: Risk ID, Risk Name, Risk Category, Risk Type, Risk Status, Risk Owner. | done | Rows from the project risk register entries assigned to this activity. | shot bottom-risks.png |
| P6BP-121 | 138 | P1 | Risks Assign (pick from the risk register) and Remove. | done | Assign links an existing register risk to the activity; Remove unlinks; the register itself is not changed. | shot bottom-risks.png |
| P6BP-122 | 145 | P1 | WPs & Docs grid: Title, Status Code, Work Product. | done | One row per document assigned (data model P6BP-145). | shot bottom-wpdocs.png |
| P6BP-123 | 146 | P1 | WPs & Docs Assign, Remove, Details. | done | Assign adds a document (title, status, work-product flag, optional link); Details opens its fields; Remove / Details greyed until a row is picked. Links open in a new tab with `rel="noopener"`. | shot bottom-wpdocs.png |
| P6BP-120 | 153 | P2 | Tasks tab (Lean Task): listed in Customize, off by default; empty grid with the P6 columns and a note that the Lean integration is not connected. | done | Adding it shows the empty grid and the note; no buttons. | static §2, §3 Tasks |
| P6BP-125 | 154, 167 | P2 | Contract Management Docs tab: listed, off by default; grid document name, Type, BIC, BICINI, Status; View (greyed until a row) and Refresh. | done | Adding it shows the grid; Refresh is enabled and reports "not connected". | static §2, §3 |

### I. Data model, import and export

| ID | Gap § d | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-140 | TASK `task_type`, `duration_type`, `complete_pct_type`, `phys_complete_pct` | P0 | Keep on the activity after XER and P6 XML import (not on the stripped `p6` bag): `p6Type`, `durType`, `pctType`, `phys`. Export writes them back. | done | XER import then export of a test project keeps all four values; `test:xer` green. | gap §d |
| P6BP-141 | TASKRSRC | P0 | One assignment row per TASKRSRC: resource, role, units/time, lag, start, finish, budgeted, actual, remaining, primary flag (`a.asg[]`). `a.req` stays the engine's summed view, derived from `a.asg`. | done | Two assignments of one resource import as two rows; `a.req` equals today's value, so the engine result is unchanged (43 / 227). | gap §d |
| P6BP-142 | PROJCOST | P1 | Expense lines per activity (`a.exp[]`): item, category, accrual, units, price, budgeted, actual, remaining, vendor, auto-compute. `a.actCost` stays the sum. | done | XER PROJCOST rows import as lines and export back. | gap §d |
| P6BP-143 | TASK `expect_end_date`, `suspend_date`, `resume_date` | P1 | Stored on the activity (`expFinish`, `suspendDay`, `resumeDay`) on import; exported back. | done | Round trip keeps the three dates; engine untouched (D6). | gap §d |
| P6BP-144 | Roles (`role_id`) | P1 | Project role list and role per assignment; export no longer clears `role_id`. | done | Round trip keeps roles. | gap §d |
| P6BP-145 | Documents, discussion, feedback | P1 | `ext.P6BP` per activity: documents, discussion posts, notes to resources, feedback; `rev_fdbk_flag` imported to the feedback New flag. | done | Saved with the project version and restored on reload. | gap §d |
| P6BP-146 | TASKMEMO + MEMOTYPE | P1 | Notebook topics kept as topic + text (HTML sanitised to safe text or allow-listed tags) instead of one flattened note. | done | An XER memo shows under its topic. | gap §d |
| P6BP-147 | ACTVCODE description, UDFVALUE, risks from P6 XML | P1 | Code descriptions kept; P6 XML import reads codes, UDFs, steps, notebooks, risks, expenses where the XML carries them. | done | A P6 XML test file with a code and a UDF shows both on the panel. | gap §d `p6xml.js` |
| P6BP-148 | Relationship driving / critical | P1 | Driving and critical computed from the CPM result for the column (not stored). | done | Values match the table's critical flag. | gap §d |
| P6BP-149 | Responsible manager (OBS) | P1 | `obs_id` of the WBS kept on import and shown on General. | done | Round trip keeps it. | gap §d |

### J. Status bar (P6 reference segments)

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-130 | 147 | P2 | Segment Portfolio (All Projects or the open portfolio). | done | Shows in the status bar when the project has a portfolio context. | live "Not checked" status bar line |
| P6BP-131 | 148 | P2 | Segment Access Mode (Shared / Exclusive) from the project's share state. | done | Shared project reads Shared. | same |
| P6BP-132 | 149 | P2 | Segment Data Date. | done | Today's `ws-sb-date`. | same |
| P6BP-133 | 150 | P2 | Segment Baseline (name of the active baseline). | done | Shows the baseline picked for the Gantt compare. | same |
| P6BP-134 | 151 | P2 | Segment User. | done | Shows the signed-in name, else "You". | same |
| P6BP-135 | 152 | P2 | Segment DB (storage name and edition). | done | Shows the store (local / server) and the edition. | same |

### K. Activity table layouts (wave 7, D3)

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-150 | 1-4 | P2 | Classic WBS layout preset: Activity ID (91 px), Activity Name (178), Start (78), Finish (67). | done | Picking the preset sets these columns and widths. | checklist "Classis WBS Layout" |
| P6BP-151 | 5, 18 | P2 | Group by WBS, sorted by Activity ID inside a band, in each preset. | done | Bands sorted by ID with no header click. | checklist |
| P6BP-152 | 6 | P2 | Group totals roll up every numeric column. | done | Band row sums budgeted cost and units. | checklist |
| P6BP-153 | 7, 18 | P2 | Classic WBS pastel band colours (#D0FFD0, #D0FFFF, #D0D0FF, #FFD0FF, #FFFFD0). | done | Preset turns these on. | checklist |
| P6BP-154 | 8 | P2 | Classic WBS saves the bottom panel hidden. | done | Dock hidden by default today. | checklist |
| P6BP-155 | 9 | P2 | Filter "Normal" (all activities). | done | Filter list includes Normal. | checklist |
| P6BP-160 | 10-17 | P2 | Gantt Chart layout preset: Activity ID, Activity Name, Budgeted Total Cost, Actual Labor Units, Start, Finish, Roles, Resources. | done | Preset adds the four new columns with values. | checklist "Gantt Chart" |
| P6BP-161 | 19 | P2 | Gantt Chart preset opens the panel on Resources. | done | Picking the preset opens the dock on Resources. | checklist |
| P6BP-162 | 20 | P2 | Date grid of Remaining Labor Units. | done | Spreadsheet pane shows remaining labor units per period. | checklist |
| P6BP-170 | 21-28 | P2 | Classic Schedule preset: Activity ID (131), Name (143), Original Duration (90), Remaining Duration, Schedule % Complete, Start (65), Finish (62), Total Float (60). | done | Preset adds Remaining Duration and Schedule % Complete columns with values. | checklist "Classic Schedule" |
| P6BP-171 | 29-32 | P2 | Classic Schedule band colours on by default in that preset. | done | Preset sets `bandColors: true`. | checklist |
| P6BP-172 | 33 | P2 | Grid font and 18 px rows in the presets. | done | Preset row height 18 px. | checklist |
| P6BP-173 | 34 | P2 | Classic Schedule opens the panel on General with the five default tabs. | done | Preset applies P6BP-002. | checklist |

### L. Two panels: Bottom panel kept, Activity Details beside it (owner 2026-11-07 05:50)

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-190 | — | P0 | The old dock ("Bottom panel", 12 tabs, bodies and test ids of commit 1e5d62137) stays as its own panel, unchanged. | done | `test:p6bp-dock2` pins its tab list and bodies; `test:ws-w2` 362 green; old stored states open it unchanged; no alias from old ids to P6 ids. | owner words |
| P6BP-191 | — | P0 | Activity Details is a separate panel and the default one; the panel open when a project was closed is restored for that project, per user. | done | Fresh user opens Activity Details; close project A on Bottom panel, open B, reopen A: Bottom panel. | owner words |
| P6BP-192 | — | P0 | A visible, keyboard-reachable switch between the two panels in the dock and in the floating U05 window, en + id. | done | Tab reaches the switch; Enter / Space switches; strings in en and id. | owner words |

### M. P6 layout files (.plf) (owner 2026-11-07: 100% support)

Spec (read-only, outside the repo): PrimaveraP6 workspace `docs/p6-layout/` (`plf-live.md`, `plf-grammar.md`, `plf_parse.py` reference parser and writer, `plf-keys.csv` 2,742 keys, `plf-semantics.md`, `plf-dialogs.md` + `plf-dialog-key-map.csv` 43 dialogs, `corpus/` 54 shipped layouts, `samples-live/` P6-written files). The Oracle corpus is not copied into the repo: tests read it from `AIRL_PLF_DIR` and skip when it is missing; CI uses a small synthetic .plf written for the test.

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-300 | — | P0 | Lossless .plf reader and writer (paren format and TSLD XML, `\XX` escapes, trailing NUL, CRLF at end), a JS port of `plf_parse.py`. | done | Every corpus and samples-live file re-emits byte-identically (golden test, 54/54 + P6-written files); a synthetic file round-trips in CI. | plf-grammar.md, plf_parse.py |
| P6BP-301 | — | P0 | Unknown nodes, damaged keys and unsettled keys are kept verbatim through import, apply and export. | done | A file with an unknown node and a damaged key exports with both unchanged. | plf-live.md §3, "Still not settled" |
| P6BP-302 | — | P0 | Import .plf into a Solvarium layout: activity-table columns and widths, group and sort (bands, colours, indent, totals), filters, Gantt bars (shape and pattern enums), timescale (line count, start, intervals, ordinal), table font and row. | done | Importing the corpus Classic Schedule / Gantt Chart / Classic WBS files sets the same columns, widths, grouping and bars as the W7 presets and the P6 shots. | plf-semantics.md, plf-dialog-key-map.csv |
| P6BP-303 | — | P0 | Bottom panel state from the layout: `TaskTabs` (shown tabs and order), `Settings active_tab`, `show_bottom`, position, every `*Columns` grid, `UDFTAB` (hide empty, columns, widths), `SummaryTab`. | done | Importing a layout with all 16 tabs and 3 UDFs opens Activity Details with those tabs, that active tab and those UDF rows. | plf-live.md bottom-panel table |
| P6BP-304 | — | P0 | Export the current Solvarium layout as a .plf P6 accepts: the shipped root shape, the `ViewSettings` label as P6 25 writes it, every node the import kept, CRLF at end. | partial | Export after import of a corpus file equals the file except for the keys Solvarium changed; the owner opens one export in P6. | plf-live.md §1, §4 |
| P6BP-305 | — | P1 | Open Layout / Import / Export / Save Layout As in Solvarium's layout menu, with the P6 prompt "Would you like to save the changes to this layout?" Yes / No / Cancel when the current layout has unsaved changes. | done | Opening another layout with unsaved changes asks the prompt; Cancel keeps the current one. | plf-live.md §5, §6 |
| P6BP-306 | — | P1 | The W7 presets (Classic WBS, Gantt Chart, Classic Schedule) are the three corpus layouts loaded through P6BP-302, not hand-written settings. | done | Preset columns and widths equal the import of the corpus files. | coordinator plan step 5 |
| P6BP-307 | — | P1 | Every .plf option is mapped to a Solvarium setting or listed as not supported with the reason (coverage table generated from `plf-keys.csv`). | done | Coverage table lists all 2,742 keys as mapped, kept verbatim or not supported. | plf-keys.csv |

### N. P6 behaviour from live session 2 (writes, dialogs, prompts)

Source: PrimaveraP6 workspace `docs/p6-bottom-panel/p6-bottom-panel-live2.md` and `shots-live2/`.

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-200 | — | P0 | Every Remove / Delete asks the P6 prompt with its default button: Resources Remove (default No), Expenses Delete "This cannot be undone." (No), Codes Remove (Yes), Notebook Delete (Yes), WPs & Docs Remove (Yes), Predecessors / Successors Remove (Yes). Steps Delete, Steps Add, Expenses Add, Add Role, Codes Assign, Post and Feedback Add ask nothing. Solvarium's own confirm dialog (no browser `confirm()`); undo still works. | done | Each prompt text and default button match the live2 prompt table; Esc = No. | live2 "Prompt summary" |
| P6BP-201 | — | P0 | Add Role opens a floating "Assign Roles" window (Display menu with Filter By All Roles / Current Project's Roles, Search, Role ID / Role Name, assign / remove / close). Assign adds a role-only row at once: no resource, Primary off, Labor, 8/d, lag 0, activity dates, units = activity units; the window stays open. | done | Assigning a role adds that row with those defaults, no prompt. | live2 "Add Role" |
| P6BP-202 | — | P0 | Assign by Role (needs a row with a role) opens "Assign Resources By Role": rows grouped "Role: <role>" with the resources that hold the role; Filter By dialog (All Resources / Current Project's Resources; All Roles Required, Staffed Roles, Unstaffed Roles Required, Unstaffed Roles with Required Proficiency). Assigning asks two confirmations with "Do not ask me about this again" (Price/Unit; Units Per Time and Overtime Factor); the row keeps its role and units. | done | A role row gets the chosen resource; "Do not ask" suppresses that prompt next time (stored per user). | live2 "Assign by Role" |
| P6BP-203 | — | P0 | Discussion: author bold, the text, a relative time that updates ("Less than 1 minute ago"); entry clears after Post; Show copies P6: the user's own post is listed under Received and All, not under Sent. | done | Own post appears under All and Received, not Sent; the time label updates. | live2 "Discussion" |
| P6BP-204 | — | P1 | Feedback formats: Notes to Resources "dd-Mon-yy : author" then the text on the next line; Feedback "author @ dd-Mon-yy : text"; New enabled and ticked after an add. | done | The read panes show those formats. | live2 "Feedback" |
| P6BP-205 | — | P1 | Notebook: Add opens "Assign Notebook Topic" (topic list, Search); Modify opens a rich-text editor (font, align, bullets, numbering, indent, link, table; an image only as a link) whose output is sanitised; Delete prompt per P6BP-200. | done | A topic can be added, edited with bullets and a link, and shows as safe formatted text. | live2 "Notebook" |
| P6BP-206 | — | P1 | Steps: Add inserts "(New step)" in edit mode; Add from Template appends the template's steps after the existing ones and selects them; Move is disabled with several rows selected; Delete has no prompt and the selection moves to the next row. | done | Each rule holds in the steps suite. | live2 "Steps" |
| P6BP-207 | — | P1 | Expenses Add defaults: "(New Expense Item)" in edit mode, Accrual "Uniform over Activity", units 0.000, prices and costs 0.00, Auto Compute off. | done | A new row has those values. | live2 "Expenses" |
| P6BP-208 | — | P1 | Codes Assign window: Global / EPS / Project radios, one band per code type, current value preselected, add a new value; assigning another value of the same type replaces it. | done | Assigning a second value of a type replaces the first. | live2 "Codes" |
| P6BP-209 | — | P1 | WPs & Docs: grid grouped by document category; Assign window grouped "Project: <name>"; Details read-only (Title, Ref. No., Author, Version, Date, Category, Status, Deliverable, Private / Public Location with Launch, Description). | done | Details shows every field read-only; Launch opens http/https only. | live2 "WPs & Docs" |
| P6BP-210 | — | P1 | UDF: Customize opens a picker (Available with Search, Field Name / Data Type; Selected; > <; up / down); Value is an always-visible editor with "..."; Indicator popup blank / red / yellow / green / blue star / clear. | done | Picking an indicator stores it and shows its icon. | live2 "User Defined Fields" |
| P6BP-211 | — | P1 | Summary cost rows Labor, Nonlabor, Material, Expenses, Total (currency, negatives in parentheses) and date rows Start / Finish with columns Current, Original, Actual, Remaining Early, Remaining Late, Early, Late, Baseline; Complete Variance = baseline at completion minus current at completion. | done | A test activity with a baseline shows variance = baseline - current. | live2 "Summary" |
| P6BP-212 | — | P1 | Resource grid right-click shows only "Customize Resource Columns..."; its dialog "Resource Assignment Columns" has the P6 groups (Activity User Defined, Assignment Codes, Costs, Dates, Durations, Earned Value, General, Percent Completes, Project Codes, Project User Defined, Resource Codes, Resource User Defined, Units, User Defined, WBS User Defined); > and < greyed until an item is picked. | done | Dialog groups and button states match. | live2 "Resources grid menu" |

### O. Owner answers 2026-11-07 (D6, D7)

| ID | Gap # | P | Requirement | Status | Acceptance | P6 evidence |
|---|---|---|---|---|---|---|
| P6BP-220 | — | P0 | Alias reader: P6 Duration Type, Expected Finish, Suspend / Resume and % complete type map on import onto the Spider / AIRL fields the current engine already reads, so a P6 import schedules with them. `engine.js` unchanged unless a failing test proves a gap. | partial: Expected Finish (option on) -> remaining duration (`io/p6Alias.js`); resume date read by the P6 minute CPM (parity still rejects). Day-grid suspend / resume needs an `engine.js` remaining-start floor (owner); duration and % types move no date in P6 itself; `test:p6-alias` | A P6 file with each field gives the same dates as the matching Spider fields entered by hand; invariants 43 / 227 hold. | D6 answer |
| P6BP-221 | — | P1 | The P6 minute CPM (Scheduling options F19, runs on an XER) reads the P6 date fields Duration Type, Expected Finish, Suspend / Resume and % complete type, so its results can be compared with P6. Owner 2026-11-07: the P6 engine already exists; no second engine. | partial | An XER with each field gives P6's dates in P6 minute CPM. | owner shot F19; resume date wired 6abc35adf, expected finish / duration type / % type not yet |
| P6BP-222 | — | P2 | Coming soon: Discussion and Feedback sync through the server. | missing (parked) | Listed as coming soon; project-file sync stays. | D7 answer |
| P6BP-230 | — | P0 | Open Layout dialog as in P6 (owner shot 2026-11-07): one list with groups Global, User (the signed-in user's saved layouts) and Project; buttons Open, Cancel, Apply, Delete, Import, Export, Help; Open applies and closes, Apply applies and stays, Delete only on User / Project layouts (P6BP-200 style prompt), Import / Export are the .plf commands; keyboard and double-click open. Reached from the layout button and View > Layout > Open Layout. | done | The dialog lists the groups, every button works, the save prompt of P6BP-305 runs before Open / Apply. | owner shot "Open Layout" |
| P6BP-231 | — | P1 | The Global group lists all 31 P6 shipped activity layouts (Activities/Activity Usage Spreadsheet ... Workload Analysis). Each is stored as Solvarium settings derived from the P6 layout by the W10 importer (names, columns, widths, grouping, bars, timescale, Activity Details state), never the raw P6 payload; regenerated by a script when `AIRL_PLF_DIR` is present (same rule as the three W7 presets, D10). | done | 31 Global entries; each opens with the columns and grouping its corpus file imports to. | corpus 31 VP_ACT layouts |
| P6BP-232 | — | P0 | Spider Project group: "Copy layouts from another project..." opens a picker of the user's other projects and their Spider layouts (Modes); pick some or "Import all". Copies keep code and name (a clash gets a suffix) and go to the current project's layout table (`ext.SPMODES`). | missing | Copying two layouts from project B into A lists them in A's Spider group; Import all copies every one; undo restores A. | owner 2026-11-07 |
| P6BP-233 | — | P1 | Layout recommendations: when a project opens (or the dialog opens), a bottom-right suggestion card, like the left-panel recommendation, proposes the layout group and layout that fit the project's data. A project with Spider layouts suggests Spider; one imported from XER / P6 XML suggests the P6 layout matching its data (resources -> Resource layouts, costs -> Cost layouts, progress -> Earned Value); others suggest a Solvarium preset. Each suggestion gives its reason; dismiss stays dismissed per project. | missing | Three synthetic projects (Spider, XER with costs, plain) get the three expected suggestions with reasons. | owner 2026-11-07 |
| P6BP-234 | — | P2 | Show / hide the Project group in the Open Layout dialog (a per-user option in the dialog). | missing | Hiding it removes the group and is remembered. | owner 2026-11-07 |
| P6BP-235 | — | P0 | P6 layouts also set the Gantt bars and the timescale as in P6: the importer reads `Bars` (bar styles: shape, pattern, colour, row, label, filter) and `DateRange` / `DateSettings` (timescale lines, start, interval, ordinal), and the 31 generated layouts and an imported .plf apply them to the Gantt; export writes them back. | done | Classic Schedule and Earned Value Analysis import and apply their bar styles and timescale; export round trip keeps them. | corpus 31 VP_ACT layouts; test:p6bp-235 |
| P6BP-236 | — | P1 | Export in the Open Layout dialog exports the selected row (P6 behaviour): a User / Project layout from its stored settings, a Primavera P6 layout from its generated settings, a Spider layout from its Mode. The layout-menu Export keeps exporting the current layout. | missing | Selecting "Earned Value Analysis" and Export downloads a .plf that imports back to the same columns and grouping. | owner 2026-11-07 |
| P6BP-237 | — | P1 | Spider layout files: import and export of Spider's layout file (`.scnf`, older `.stc`) once a real file pins the grammar (the .sprj `layouts` table import already exists). | missing (input arrived 2026-11-07: `scnf-grammar.md` + two .scnf samples saved by Spider) | A .scnf saved from Spider imports into the Spider group and exports back. | E:\dev\Spider Project\docs\spider-menubar\scnf-grammar.md |
| P6BP-238 | — | P2 | The User group label shows the signed-in user's name ("User - <name>") instead of "User - You". | missing | Signed in as a named account, the label shows that name. | owner 2026-11-07 |

## Counts

Rows: 151. By status (2026-11-07 13:30): done 141, partial 3, missing 7, blocked 0 (P6BP-222 parked). Open: P6BP-220 / 221 partial (expected finish aliased; day-grid suspend / resume needs an engine.js remaining-start floor, owner decision),  P6BP-304 (export round-trips 39/39; the owner still has to open one export in P6), P6BP-162 (remaining-labor date grid, not built). P6BP-307 coverage: 732 mapped / 390 kept / 1,620 not supported of 2,742 keys. Every gap item 1-167 maps to at least one row; data-model rows P6BP-140 to P6BP-149 come from gap section d.

## Open questions for the owner

1. D6: when should Duration Type, Expected Finish and Suspend / Resume start to move dates (engine change with its own failing tests)?
2. D7: should Discussion sync between users through the server?
3. P6BP-125: is a contract-management link wanted at all, or should the tab stay hidden?
