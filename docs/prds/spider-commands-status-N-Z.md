# Script commands N..Z: status

Branch `parity/w4-regB`. The alphabetical second half of the command list (N to Z, 224 names) that was unsupported at `parity/final2`. The first half (A to M) is in `spider-commands-status.md`.

Status words are the registry's (`cmdRegistry.js`): **implemented** runs the app logic a window uses; **stub** runs a shortened version and warns; **unsupported** stops the script (exit 2, or skipped with `--skip-unsupported`).
A rule that Spider's documentation does not state is marked ASSUMED in the code and in the notes below; none of them is a claim that Spider does the same. Where a number was checked against a Spider export of the probe pack it says so.

| Status | Names |
|---|---|
| implemented | 49 |
| stub | 4 |
| unsupported | 171 |

## Checked against Spider output

- **General Report by WBS** (`PROJSETSPENDREP*`, `PROJMAKESPENDREPWBS`): cell-exact against the GUI exports `spendrep_wbs_day.txt` and `spendrep_wbs_day_cum.txt` of probe MAT01 (suite `test-cmd-regb`), and, in a one-off measurement no suite repeats (ASSUMED figure), against 100 of the 152 probe runs that carry such an export (calendar-day columns, milestones, the levelled grid). The remaining 52 differ in resource cost attribution to cost components, financing sign, half-day durations and variable-load or skill resources (VolSum, WorkLoadSum).
- Everything else below was built from the command text in the PRD and the existing app logic, with synthetic hand-computed tests; there is no Spider output to compare with.

## Implemented

| Command | Notes |
|---|---|
| `OPENDOC (code, ver, storage)` | makes a session document current (ASSUMED: documents live in the session, storage is not read; ver -1 = the document as it is) |
| `OPENPROJ (code, ver, storage)` | opens storage/<code>.<ver>.sprj.json (ver -1 = the highest whole-number version found) |
| `PROJAPPLYREFALL ()` | ASSUMED: applies every reference book loaded in the session in the order loaded, each on what the previous left; a book that fails the plan gate stops the run and applies nothing (cmdRef.js) |
| `PROJCALCRISK ()` | ASSUMED report: the three versions (optimistic, most likely, pessimistic) evaluated by the engine CPM: finish in working days, cost, activity count; warns on activities not in all three and on durations out of order |
| `PROJCOMPAREBASEPROJ ()` | compares with the project set by PROJSETBASEPROJ (F36); the result is reported and kept in the session |
| `PROJCOMPAREPREVPROJ ()` | compares with the project set by PROJSETPRECPROJ (F36); the result is reported and kept in the session |
| `PROJCOMPAREPROJ (code, ver, storage)` | compares the open project with a saved version (forensic diff, F36); the result is reported and kept in the session, the project is not changed |
| `PROJDELCOMPARE ()` | clears the comparison kept in the session |
| `PROJDELETEGROUPS (code1, ..., codeN, strcode, type)` | ASSUMED: deletes a phase or node that holds no objects (an error otherwise); main WBS and manual structures only |
| `PROJDELRISK ()` | clears the result kept by PROJCALCRISK; the optimistic / pessimistic versions stay |
| `PROJEXCLUDEGROUPS (code1, ..., codeN, strcode, type)` | ASSUMED: removes a phase or node with its sub-groups; its objects stay in the project outside the structure; main WBS and manual structures only |
| `PROJEXCLUDEOBJECTS (code1, ..., codeN, strcode, type)` | ASSUMED: takes activities out of the main WBS (they stay in the project outside any phase) or out of a manual structure |
| `PROJIMPORTFACT (code, ver, storage)` | ASSUMED: merges the performance archive (F34) of the other version: periods (start, finish) the open project lacks are added with new ids, the ones it has are kept |
| `PROJMAKESPENDREPOBS (code)` | ASSUMED layout: as the WBS report over an OBS (nodes, their activities and assignments); the numbers come from the engine checked on MAT01 for the WBS report |
| `PROJMAKESPENDREPOPER (code1, ..., codeN)` | ASSUMED layout: a row per chosen activity followed by its assignments |
| `PROJMAKESPENDREPPHASE (phasecode1, ..., phasecodeN, strcode)` | ASSUMED layout: the chosen groups of a structure, each with its sub-groups, activities and assignments |
| `PROJMAKESPENDREPRES (code1, ..., codeN)` | ASSUMED layout: a row per chosen resource over every activity that needs it; volume is the sum over those activities |
| `PROJMAKESPENDREPWBS (code)` | builds the General Report of a structure (rows: node, its activities, their resources; columns per period) and makes it the current document; checked cell by cell against Spider exports of one probe (MAT01); a levelled (Spider RSC) plan is reported on its levelled dates; one-off measurement on the probe pack, no suite repeats it (ASSUMED figure): 100 of 152 runs matched cell by cell, the rest differ in cost attribution to Spider cost components, financing sign, half-day durations and some resource volumes |
| `PROJMONITORDOCEXPORT (path)` | ASSUMED: makes the table the current document MONIT_<code>; path is not used (documents live in the session) |
| `PROJMONITORDOCIMPORT (filename)` | ASSUMED: filename is the code of a session document with the columns of the text export |
| `PROJMONITORJSONEXPORT (path)` | writes <folder>/<code>_monit.json: { kind: schedmate-monitor, period, rows } (the rows of the text export) |
| `PROJMONITORJSONIMPORT (path)` | reads <folder>/<code>_monit.json into the Performance Input rows; PROJMONITORAPPLY then applies them |
| `PROJMONITORREMOVEOPER (code1, ..., codeN)` | takes activities out of the performance input table (and out of imported rows) |
| `PROJMOVEGROUPSLEVELLOWER (code1, ..., codeN, pcode, strcode, type)` | ASSUMED: the groups become children of the destination group (main WBS paths follow, codes are kept) |
| `PROJMOVEGROUPSLEVELSAME (code1, ..., codeN, pcode, strcode, type)` | ASSUMED: the groups take the parent of the destination group (main WBS paths follow, codes are kept) |
| `PROJMOVEOBJECTS (code1, ..., codeN, pcode, strcode, type)` | ASSUMED: objects are activities, the group is a phase of the main WBS (outline code) or a node of a manual structure; the structure type must fit; derived structures (resources, fields, programme) are refused |
| `PROJOPENPROJ (code)` | opens a member of the open portfolio from the file it was added from (PROJADDPROJ) |
| `PROJSETOPTPROJ (code, ver, storage)` | ASSUMED: reads the version file; every activity whose duration differs becomes a duration override of the optimistic version (F60) |
| `PROJSETPESSPROJ (code, ver, storage)` | ASSUMED: reads the version file; every activity whose duration differs becomes a duration override of the pessimistic version (F60) |
| `PROJSETSPENDREP (PERIOD : period, FROMTO : fromto, DATEFROM : datefrom, DATET)` | PERIOD DAY / WEEK / MONTH / QUARTER / YEAR (ASSUMED values), CUMULATIVE, DELBLANKROW, DELBLANKCOL are applied; FROMTO, DATEFROM, DATETO, ACTUAL, PLAN, USERFIELDS, REVPOSITIVE, DELONLYCHILDBLANKROW are kept and warned as not applied |
| `PROJSETSPENDREPCOMMON (code1, ..., codeN)` | General Report parameter, kept in the session until PROJSETSPENDREPRESET: the listed general fields |
| `PROJSETSPENDREPCOMMONALL ()` | General Report parameter, kept in the session until PROJSETSPENDREPRESET: CostTotal, DurSum, WorkLoadSum, VolSum (ASSUMED: the PRD list is cut off) |
| `PROJSETSPENDREPCOST (code1, ..., codeN)` | General Report parameter, kept in the session until PROJSETSPENDREPRESET: the listed cost components |
| `PROJSETSPENDREPCOSTALL ()` | General Report parameter, kept in the session until PROJSETSPENDREPRESET: all cost components |
| `PROJSETSPENDREPMAT (code1, ..., codeN)` | General Report parameter, kept in the session until PROJSETSPENDREPRESET: the listed materials |
| `PROJSETSPENDREPMATALL ()` | General Report parameter, kept in the session until PROJSETSPENDREPRESET: all materials |
| `PROJSETSPENDREPPAR (RES : res, RESCENT : rescent, MAT : mat, MATCENT : matcent, )` | ASSUMED: RES, MAT, COST and COMMON act as the single SET commands; the other keys are named in a warning |
| `PROJSETSPENDREPRES (code1, ..., codeN)` | General Report parameter, kept in the session until PROJSETSPENDREPRESET: the workload (WorkLoadSum) of the listed resources (ASSUMED) |
| `PROJSETSPENDREPRESALL (code)` | General Report parameter, kept in the session until PROJSETSPENDREPRESET: one general field (default WorkLoadSum) of every resource (columns <Res>_<field>) |
| `PROJSETSPENDREPRESCOMMON (rescode, code)` | General Report parameter, kept in the session until PROJSETSPENDREPRESET: one general field of one resource |
| `PROJSETSPENDREPRESET ()` | clears the General Report parameters |
| `PROJSETSTRUCTCREATECODES (FILTER : filter, SKIPBLANK : skipblank, SHORTNAMES : shortna)` | ASSUMED: FILTER (a saved filter, F24) limits the members of structures made by PROJSTRUCTCREATECODES; SKIPBLANK and SHORTNAMES are kept but have no counterpart (a blank value is the group Other) and are named in a warning |
| `PROJSTRUCTCREATECODES (strcode, code, name, type, code1, ..., codeN)` | ASSUMED: a structure by fields (F21) with the given code, name, type and field codes; the source structure only has to exist, delimiter / sort / filter are the window defaults |
| `PROJSTRUCTUPDATECODES (code, type, code1, ..., codeN)` | ASSUMED: replaces the field list of a structure by fields; an empty list changes nothing (the tree is built from the data on every read) |
| `PROJTABFILEEXPORT (tab)` | exports one project table (activities, links, resources, assignments, costs) as CSV, the same file PROJTABTEXTEXPORT writes (cmdRef.js) |
| `PROJUPDATEREF (code1, ..., codeN)` | ASSUMED: raises the version label of the named loaded books (refBooks.nextVersion: 3 -> 4, A -> A.1) (cmdRef.js) |
| `PROJVERINC ()` | ASSUMED: raises the version label of the open project by 1 (whole numbers only); nothing is written until PROJSAVE |
| `SAVEALL ()` | writes every open project to storage/<code>.<ver>.sprj.json |
| `SETCURRDOC (code, ver, storage)` | makes a session document current (ASSUMED: documents live in the session, storage is not read) |

## Stub (runs a shortened version and warns)

| Command | What is shortened |
|---|---|
| `PROJDELPROB ()` | PROJCALCPROB reports and writes no project fields: there is nothing to clear |
| `PROJDELPROBMC ()` | PROJCALCPROBMC reports and writes no project fields: there is nothing to clear |
| `PROJSETMONITORFILEIMPORT (DURATION : duration, WORKLOAD : workload, COST : cost, COSTF)` | Y / N options are kept in the session, not used by PROJMONITORAPPLY (it applies the F34 progress rules) |
| `PROJSETPROBPROJ (code, ver, storage)` | the open project is the most likely version; the reference is kept, the file is not read |

## Unsupported

One line per command: why it stays unsupported.

| Command | Reason |
|---|---|
| `PROJAPPLYREFGROUP (type1, ..., typeN)` | Reference books carry no type in the app (refBooks.js: code, version, name, rules), so there is nothing to select by type. |
| `PROJCALCRESCENT ()` | Resource centre columns: resource centres are not modelled. |
| `PROJCREATESTANDARDDOC (TYPE : type, VOLUME : volume, ACTUAL : actual, FILTER : filt)` | Creates a standard reference book from the project; the book model holds duration rules only and the PRD parameters (volume, cost, materials, colour) have no counterpart. |
| `PROJFOLDGROUP (code, strcode, fold, type)` | Gantt view state (folding, sorting, layout): no effect on a headless run and no model for it in a session. |
| `PROJFOLDOPER (code, fold)` | Gantt view state (folding, sorting, layout): no effect on a headless run and no model for it in a session. |
| `PROJFOLDRES (code, fold)` | Gantt view state (folding, sorting, layout): no effect on a headless run and no model for it in a session. |
| `PROJGANTTPLACEDIAGRAMSTODASHBOARD (tab)` | Gantt view state (folding, sorting, layout): no effect on a headless run and no model for it in a session. |
| `PROJGANTTSORTCOLUMNSINSIDEGROUPS (code1, tab)` | Gantt view state (folding, sorting, layout): no effect on a headless run and no model for it in a session. |
| `PROJGANTTSORTCOLUMNSLEVELGROUPS (code1, tab, level)` | Gantt view state (folding, sorting, layout): no effect on a headless run and no model for it in a session. |
| `PROJGANTTSORTINSIDEGROUPS (code1, tab)` | Gantt view state (folding, sorting, layout): no effect on a headless run and no model for it in a session. |
| `PROJINSPROJASPHASEDOWN (phasecode, strcode, code, ver, storage)` | Inserting a project one level lower: the app inserts at the top level only (insertProjectAsPhase) and the PRD does not say how the level is chosen. |
| `PROJMAKEEVAREPOPER (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKEEVAREPOPERPATT (code1, ..., codeN, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKEEVAREPPHASE (phasecode1, ..., phasecodeN, strcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKEEVAREPPHASEPATT (phasecode1, ..., phasecodeN, strcode, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKEEVAREPWBS (code)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKEEVAREPWBSPATT (code, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKESPENDREPDEPT (deptcode1, ..., deptcodeN, strcode)` | General report by department: departments (resource centres) have no model in the app. |
| `PROJMAKESPENDREPDEPTPATT (deptcode1, ..., deptcodeN, strcode, repcode)` | General report by department: departments (resource centres) have no model in the app. |
| `PROJMAKESPENDREPMAT (code1, ..., codeN)` | General report with materials as rows: the per-material layout (consumption, cost, volume per period) is not documented and not in the probe exports. |
| `PROJMAKESPENDREPMATGROUP (matgroupcode1, ..., matgroupcodeN, strcode)` | General report with materials as rows: the per-material layout (consumption, cost, volume per period) is not documented and not in the probe exports. |
| `PROJMAKESPENDREPMATGROUPPATT (matgroupcode1, ..., matgroupcodeN, strcode, repcode)` | General report with materials as rows: the per-material layout (consumption, cost, volume per period) is not documented and not in the probe exports. |
| `PROJMAKESPENDREPMATPATT (code1, ..., codeN, repcode)` | General report with materials as rows: the per-material layout (consumption, cost, volume per period) is not documented and not in the probe exports. |
| `PROJMAKESPENDREPMBS (code)` | General report with materials as rows: the per-material layout (consumption, cost, volume per period) is not documented and not in the probe exports. |
| `PROJMAKESPENDREPMBSPATT (code, repcode)` | General report with materials as rows: the per-material layout (consumption, cost, volume per period) is not documented and not in the probe exports. |
| `PROJMAKESPENDREPMULTIPROJ (code1, ..., codeN, strcode)` | General report with projects as rows: needs the portfolio members and their roll-up layout, which the PRD does not give. |
| `PROJMAKESPENDREPMULTIPROJPATT (code1, ..., codeN, strcode, repcode)` | General report with projects as rows: needs the portfolio members and their roll-up layout, which the PRD does not give. |
| `PROJMAKESPENDREPOBSPATT (code, repcode)` | Report pattern (template) variant: the app stores no report patterns, so there is no template to name by repcode. |
| `PROJMAKESPENDREPOPERPATT (code1, ..., codeN, repcode)` | Report pattern (template) variant: the app stores no report patterns, so there is no template to name by repcode. |
| `PROJMAKESPENDREPPBS (code)` | General report over the programme PBS: its nodes hold projects, not activities, and the multi-project roll-up layout is not documented. |
| `PROJMAKESPENDREPPBSPATT (code, repcode)` | General report over the programme PBS: its nodes hold projects, not activities, and the multi-project roll-up layout is not documented. |
| `PROJMAKESPENDREPPHASEPATT (phasecode1, ..., phasecodeN, strcode, repcode)` | Report pattern (template) variant: the app stores no report patterns, so there is no template to name by repcode. |
| `PROJMAKESPENDREPPROJ (code1, ..., codeN)` | General report with projects as rows: needs the portfolio members and their roll-up layout, which the PRD does not give. |
| `PROJMAKESPENDREPPROJPATT (code, repcode)` | General report with projects as rows: needs the portfolio members and their roll-up layout, which the PRD does not give. |
| `PROJMAKESPENDREPRESPATT (code1, ..., codeN, repcode)` | Report pattern (template) variant: the app stores no report patterns, so there is no template to name by repcode. |
| `PROJMAKESPENDREPWBSPATT (code, repcode)` | Report pattern (template) variant: the app stores no report patterns, so there is no template to name by repcode. |
| `PROJMAKETRENDMCREPOPER (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDMCREPOPERPATT (code1, ..., codeN, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDMCREPPHASE (phasecode1, ..., phasecodeN, strcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDMCREPPHASEPATT (phasecode1, ..., phasecodeN, strcode, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDMCREPWBS (code)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDMCREPWBSPATT (code, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDREPOPER (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDREPOPERPATT (code1, ..., codeN, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDREPPHASE (phasecode1, ..., phasecodeN, strcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDREPPHASEPATT (phasecode1, ..., phasecodeN, strcode, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDREPWBS (code)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDREPWBSPATT (code, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDVARREPOPER (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDVARREPOPERPATT (code1, ..., codeN, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDVARREPPHASE (phasecode1, ..., phasecodeN, strcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDVARREPPHASEPATT (phasecode1, ..., phasecodeN, strcode, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDVARREPWBS (code)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJMAKETRENDVARREPWBSPATT (code, repcode)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJRECREATETRENDPROB ()` | Success-probability / variance trend archive: no documented content, and the trend reports it feeds are not built. |
| `PROJRECREATETRENDPROBMC ()` | Success-probability / variance trend archive: no documented content, and the trend reports it feeds are not built. |
| `PROJSETCOMPARE (BASELINE : baseline, COMPARED : compared)` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPARECOMMON (code1, ..., codeN)` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPARECOMMONALL ()` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPARECOST (code1, ..., codeN)` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPARECOSTALL ()` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPARECOSTCENT (code1, ..., codeN)` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPARECOSTCENTALL ()` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPAREMAT (code1, ..., codeN)` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPAREMATALL ()` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPAREMATCENT (code1, ..., codeN)` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPAREMATCENTALL ()` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPAREMATSET (code1, ..., codeN)` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPAREMATSETALL ()` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPAREUSERFIELD (code1, ..., codeN)` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETCOMPAREUSERFIELDALL ()` | Comparison field selection: the app compares by fixed groups (F36); the PRD gives no mapping from Spider field codes to them. |
| `PROJSETEVAREP (PF : pf, DEFPF : defpf, PERIOD : period, USERFIELDS : userfi)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPADDCOLUMN (code, tab)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPCOLRESET ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPCOMMON (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPCOMMONALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPCOST (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPCOSTCENT (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPMAT (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPMATCENT (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPMATSET (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPPAR (code, type, par)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPRESET ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETEVAREPUSERFIELD (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETGANTT (STRUCT : struct, GROUP : group, OBJECT : object, LEVEL : lev)` | Gantt view state (folding, sorting, layout): no effect on a headless run and no model for it in a session. |
| `PROJSETP3EEXPORT (COSTCENT : costcent, P3ECOSTCENT : code)` | P3E cost centre options for the XER export: cost centres are not modelled and the XER writer has no such option. |
| `PROJSETPORTFOLIO (code, ver, storage)` | Two readings (join the open project to a portfolio, or open a saved portfolio) and the saved portfolio file keeps no member references to re-open; not guessed. |
| `PROJSETRISKCOMMON (code1, prob1, ..., codeN, probN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKCOST (code1, prob1, ..., codeN, probN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKCOSTCENT (code1, prob1, ..., codeN, probN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKMAT (code1, prob1, ..., codeN, probN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKMATCENT (code1, prob1, ..., codeN, probN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKMATSET (code1, prob1, ..., codeN, probN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKMCCOST (code1, ..., codeN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKMCCOSTCENT (code1, ..., codeN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKMCMAT (code1, ..., codeN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKMCMATCENT (code1, ..., codeN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKMCMATSET (code1, ..., codeN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKMCUSERFIELD (code1, ..., codeN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETRISKUSERFIELD (code1, prob1, ..., codeN, probN)` | Required probabilities per report field or centre: no command consumes them (PROJCALCPROB and PROJCALCPROBMC take no per-field probabilities), so storing them would change nothing. |
| `PROJSETSPENDREPADDCOLUMN (code, tab)` | General report extra columns (user fields, additional fields, formula): no documented column names or evaluation rule for the report table. |
| `PROJSETSPENDREPCOLRESET ()` | General report extra columns (user fields, additional fields, formula): no documented column names or evaluation rule for the report table. |
| `PROJSETSPENDREPCOSTCENT (code1, ..., codeN)` | General report parameter for cost centres, material centres / sets or resource centres: those objects are not modelled, so the selection has nothing to act on. |
| `PROJSETSPENDREPCOSTCENTALL ()` | General report parameter for cost centres, material centres / sets or resource centres: those objects are not modelled, so the selection has nothing to act on. |
| `PROJSETSPENDREPFORMULA (formula)` | General report extra columns (user fields, additional fields, formula): no documented column names or evaluation rule for the report table. |
| `PROJSETSPENDREPMATCENT (code1, ..., codeN)` | General report parameter for cost centres, material centres / sets or resource centres: those objects are not modelled, so the selection has nothing to act on. |
| `PROJSETSPENDREPMATCENTALL ()` | General report parameter for cost centres, material centres / sets or resource centres: those objects are not modelled, so the selection has nothing to act on. |
| `PROJSETSPENDREPMATSET (code1, ..., codeN)` | General report parameter for cost centres, material centres / sets or resource centres: those objects are not modelled, so the selection has nothing to act on. |
| `PROJSETSPENDREPMATSETALL ()` | General report parameter for cost centres, material centres / sets or resource centres: those objects are not modelled, so the selection has nothing to act on. |
| `PROJSETSPENDREPRESCENT (code1, ..., codeN)` | General report parameter for cost centres, material centres / sets or resource centres: those objects are not modelled, so the selection has nothing to act on. |
| `PROJSETSPENDREPRESCENTALL (code)` | General report parameter for cost centres, material centres / sets or resource centres: those objects are not modelled, so the selection has nothing to act on. |
| `PROJSETSPENDREPRESCENTCOMMON (rescode, code)` | General report parameter for cost centres, material centres / sets or resource centres: those objects are not modelled, so the selection has nothing to act on. |
| `PROJSETSPENDREPUSERFIELD (code1, ..., codeN)` | General report extra columns (user fields, additional fields, formula): no documented column names or evaluation rule for the report table. |
| `PROJSETSPENDREPUSERFIELDALL ()` | General report extra columns (user fields, additional fields, formula): no documented column names or evaluation rule for the report table. |
| `PROJSETTRENDREP (FROMTO : fromto, DATEFROM : datefrom, DATETO : dateto, USERF)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPADDCOLUMN (code, tab)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPCOLRESET ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPCOMMON (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPCOMMONALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPCOST (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPCOSTALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPCOSTCENT (code1, ..., CodeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPCOSTCENTALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPMAT (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPMATALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPMATCENT (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPMATCENTALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPMATSET (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPMATSETALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPRESET ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPUSERFIELD (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDREPUSERFIELDALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREP (FROMTO : fromto, DATEFROM : datefrom, DATETO : dateto, USERF)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPADDCOLUMN (code, tab)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPCOLRESET ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPCOMMON (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPCOMMONALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPCOST (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPCOSTALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPCOSTCENT (code1, ..., CodeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPCOSTCENTALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPMAT (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPMATALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPMATCENT (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPMATCENTALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPMATSET (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPMATSETALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPPAR (code, type, par)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPRESET ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPUSERFIELD (code1, ..., codeN)` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSETTRENDVARREPUSERFIELDALL ()` | Earned-value / trend report: the PRD lists parameter names only, no column layout, period rule or worked example; the probe pack has no EVA or trend export to check a number against, so none is guessed. |
| `PROJSTRUCTCOPYFILTERED (strcode, code, name, type)` | Copies a structure by the filter on the Gantt: the Gantt filter is view state with no session model. |
| `PROJSTRUCTSETPROP (code, type, pcode, val)` | Structure properties: the list of allowed property codes and values is cut off in the PRD text. |
| `PROJSYNCACTUALDATA (VER : ver)` | The PRD text for the VER values ends after "EQU - make equal current project", so the other values are unknown. |
| `PROJTABCLEARFILTER (tab)` | Table view state or printing (columns, sort, filter, tab, print): no effect on a headless run; the table exports write the full table. |
| `PROJTABDELETEOBJECTS (code1, ... , codeN, tab)` | Deleting objects from a project table: the app's delete lives in the window handlers (links, assignments and costs cleaned up with it) and was not extracted into a tested routine; a plain filter removal would leave dangling links. |
| `PROJTABDELETEOBJECTSALL (tab)` | Deleting objects from a project table: the app's delete lives in the window handlers (links, assignments and costs cleaned up with it) and was not extracted into a tested routine; a plain filter removal would leave dangling links. |
| `PROJTABDELETEOBJECTSFILTERED (tab)` | Deleting objects from a project table: the app's delete lives in the window handlers (links, assignments and costs cleaned up with it) and was not extracted into a tested routine; a plain filter removal would leave dangling links. |
| `PROJTABHIDECOLUMNS (code1, ..., codeN, tab)` | Table view state or printing (columns, sort, filter, tab, print): no effect on a headless run; the table exports write the full table. |
| `PROJTABINVERTFILTER (tab)` | Table view state or printing (columns, sort, filter, tab, print): no effect on a headless run; the table exports write the full table. |
| `PROJTABPRINT (tab)` | Table view state or printing (columns, sort, filter, tab, print): no effect on a headless run; the table exports write the full table. |
| `PROJTABSHOW (tab)` | Table view state or printing (columns, sort, filter, tab, print): no effect on a headless run; the table exports write the full table. |
| `PROJTABSHOWCOLUMNS (code1, ..., codeN, tab, part)` | Table view state or printing (columns, sort, filter, tab, print): no effect on a headless run; the table exports write the full table. |
| `PROJTABSORT (code, tab)` | Table view state or printing (columns, sort, filter, tab, print): no effect on a headless run; the table exports write the full table. |
| `PROJTABSORTCOLUMNS (code1, order1, ... , codeN, orderN, tab)` | Table view state or printing (columns, sort, filter, tab, print): no effect on a headless run; the table exports write the full table. |
| `PROJTABUPLOADTOWEB (tab, remoteconnect, subfolder)` | Needs a web connection (remoteconnect); test-ws-c11 keeps it unsupported on purpose. |
| `PROJTRANSFERDATATOSTATISTICS ()` | Results statistics: no such store in the app and no documented content. |
| `PROJUPDATECONTENTMATCENT (code1, ..., codeN)` | Updates resource / material centre, multi-resource or skill content from a reference book: those objects are not modelled. |
| `PROJUPDATECONTENTRESCENT (code1, ..., codeN)` | Updates resource / material centre, multi-resource or skill content from a reference book: those objects are not modelled. |
| `PROJUPDATECONTENTRESMULT (code1, ..., codeN)` | Updates resource / material centre, multi-resource or skill content from a reference book: those objects are not modelled. |
| `PROJUPDATECONTENTRESPOOL (code1, ..., codeN)` | Updates resource / material centre, multi-resource or skill content from a reference book: those objects are not modelled. |
