# Spider Project PRD vs SchedMate: gap audit (R0)

Source: `E:\devReference\grok-review Spider Project\PRD Spider Project.html` (213 requirement rows). Static audit of the repo on 2026-10-06 (grep and code reading; no suites were run for it). Rows marked "not verified" in Gap need a run before being believed.

Why the Reports and diagrams menu was missed: the earlier Spider work (`docs/plans/spider-gantt-parity.prd.md`) was written from the help file and covered only the Gantt pages. The Spider PRD was never audited row by row against the repo until now.

**Totals:** done 116, partial 92, missing 5 of 213 (13 Oct 2026: RCS-015, FIN-002, MAT-003 done and RCS-004 partial inside the leveller; RCS-013 and ACT-005 missing to partial; APP-004 / KEY-002 / UI-005 moved by the tables and window-commands work; integration of parity chains, totals adjusted by the chains' stated deltas).

## Not done, by track


### R1 (1)

| ID | Pri | Status | Requirement | Gap |
|---|---|---|---|---|
| RPT-002 | P1 | partial | 2D reports (pivot), Aggregate, schedule statistics, resource availability and overload reports. | "Aggregate" report not found (grep aggregate hits only formula/resMaster); resource availability report not distinct from overload report |

### R2 (4)

| ID | Pri | Status | Requirement | Gap |
|---|---|---|---|---|
| PRG-001 | P0 | partial | Performance Input table scoped to a period; include activities in the period, activities added manually and optionally assignments/materials/teams; editable inp | Assignment/material/team input columns unconfirmed |
| RPT-001 | P0 | partial | Report templates (tabular) with period grids (day…year, custom), grouping by structure, totals; EVA, variance and SP-trend report templates. | Period grids day..year present but custom grid and SP-trend report templates not confirmed; F47Window.jsx:4 states variance/EVA runs, SP-trend and Monte Carlo command families not built in print/command path; EVA needs progress |
| CMP-003 | P1 | partial | Variance trends, re-creatable, with report templates, scriptable and producing output from scripts. | Script output/re-creation unverified |
| EVA-002 | P1 | partial | EVA lower pane (ACWP blue, BCWP red, BCWS green in Spider) and EVA report templates. | EVA lower pane exists (BCWS, BCWP; no ACWP line, actual cost is not stored); EVA report templates not checked |

### R3 (5)

| ID | Pri | Status | Requirement | Gap |
|---|---|---|---|---|
| RSK-002 | P0 | built | Analyze risks: calculate all three and build per-parameter distributions for project, phases and activities (dates, durations, costs, materials, centres, numeri | Closed 2026-10-13 (parity/scripts): per-parameter triples for centres, materials, user fields; test:risk-parity; no real Spider export |
| RSK-007 | P0 | built | Success-probability trends per version (dates and costs), re-creatable; lower-pane chart in the Gantt window. | Closed 2026-10-13 (parity/scripts): trendprob lower pane in the Gantt |
| RSK-005 | P1 | built | Buffers (time, cost) per activity, phase and project; buffer consumption indicators. | Closed 2026-10-13 (parity/scripts): verified by test:risk-parity |
| MC-002 | P2 | partial | Triggers (probabilistic events) and “Select most likely schedule”. | Select-most-likely-schedule is an option flag; engine effect unverified |
| REF-005 | P2 | partial | Opt/ML/Pess reference books to generate scenario versions. | No Opt/ML/Pess reference BOOKS (refBooks has none); generation by factors, not by book |

### R4 (2)

| ID | Pri | Status | Requirement | Gap |
|---|---|---|---|---|
| SCR-003 | P1 | partial | Every GUI calculation, import/export, monitoring and structure operation has a script command; GUI-only gaps in Spider (skill fixing, resource dependencies, LOB | Unsupported: PROJCALCPROB, PROJCALCPROBMC, PROJCALCIRR, PROJCALCMIRR, PROJCALCPAYBACK, PROJPORTFOLIODISTRIBUTE*, PROJTRUNCATE, PROJCONSOLIDATEPHASE, PROJDISTRIBUTEPHASE, PROJCREATEPAYMENTPHASE, SETDISTRPROJ, SETPROJMERGEOPTIONS. Stubs: PROJCALCEVA, PROJRECREATETRENDVAR, PROJSETCOST/SCHEDCOST/SCHEDMA |
| CMP-004 | P2 | partial | Project truncation for a period (snapshot project). | Script command PROJTRUNCATE unsupported |

### ENG (36)

| ID | Pri | Status | Requirement | Gap |
|---|---|---|---|---|
| ACT-001 | P0 | partial | Activity types Duration, Productivity, Hammock, Milestone (MVP); Switch, Trigger (v1/v2). | Switch/Trigger exist (v1/v2 scope fine); verify Productivity back-calc in day grid |
| ACT-002 | P0 | partial | Fields per §5.3, including ShortName, user Type, priority, relative priority, ASAP/ALAP, NET/NLT, calendar, scalable, key volume, interruptible (Split), continu | relative priority and ASAP/ALAP engine support absent (RCS_SUPPORT relativePriority 'no'; calcOptions asap alap 'no'); F23 cap on §5.3 field list not audited line by line |
| FLD-002 | P0 | partial | Unlimited user fields (text, number, date, enum, colour, link, note) with rollup rules, sort, “change values in tables”, use in comparison/risk/MC. | Colour/link/note types and "use in comparison/risk/MC" not confirmed (risk flags exist) |
| FRM-001 | P0 | partial | Formula language: arithmetic, comparison, logical, date and text functions; references to any field of the same object and aggregates over children/links (e.g.  | Date and text function coverage and recursive formulas (not only cycle rejection) not verified; Spider example DurSum[Code,7] second-arg form unconfirmed |
| NFR-001 | P0 | partial | CPM performance: full F9 on 10,000 activities / 15,000 links in ≤ 1 s; on 100,000 activities in ≤ 10 s (reference laptop, 4 cores). | 100k budget is in the monitor and ~99 ms edit solve up to 20k; no CI-gated full F9 100k <= 10 s on reference laptop |
| NFR-004 | P0 | partial | Determinism: identical inputs give bit-identical outputs across OSes and runs (including optimisation with a fixed seed). | repeat runs proven in one environment; cross-OS bit-identical not tested (CI Linux only) |
| NFR-006 | P0 | partial | Data safety: autosave journal every 30 s; crash recovery; backups on save (Spider-style Backup folder); atomic writes. | closed in `test:nfr-journal`: above 20k activities (or when localStorage refuses) the 30 s autosave goes to an IndexedDB journal, the next open offers recovery, a backup localStorage refuses is kept in the journal and listed on the Backups tab. Open: a browser unload may end before the async journal write commits; no file-system Backup folder (browser storage), atomic write only for localStorage |
| PRG-003 | P0 | partial | Progress rules: for Duration activities, progress = volume + actual finish; Productivity activities use volume done and remaining; remaining duration is recompu | Remaining duration from remaining volume and documented Spider deviation unconfirmed |
| RCS-001 | P0 | partial | Methods Standard, Advanced, Optimization, Optimization Plus, Previous version support. | Previous version runs from a chosen version of the same project (version store) or the plan on screen (`test:prev-version`); Advanced on the day grid runs the AIRL pass because Spider's operator is unpublished (Q11); Optimization(+) are our own variants/annealing, not Spider's |
| RCS-002 | P0 | partial | Priority model per §6.9: any field, asc/desc, propagation to predecessors, relative priority, phase priority from a chosen WBS, project priority in portfolios,  | In the app: effective priority (c30ecbe0) and phase priority (F18 Priority page option; the nearest WBS phase priority set in F21 per activity, ranks before the field; `phaseValues`, kept in the version level record, re-run on open; test-ws-c04) reach the Spider leveller, flags `effectivePriority` / `phasePriority` yes. Still open: relative priority (`relativePriority` stays no: the app reads no relative-priority column from a Spider file, `f_RelPrior` is not in the import tables, so there is no source; the engine option `priorityModel.relative` exists), phase priority from a chosen WBS other than the main one, project priority in portfolios |
| RCS-003 | P0 | partial | Levels renewable resources, skills (with skill priority order and skill fixing by WBS), crews, teams, variable workload (min/max) and minimize parallel activiti | variableLoad 'no', teams 'no'; skill priority order/skill fixing by WBS not evidenced |
| SCH-002 | P0 | partial | CPM forward and backward passes with the scope options all / after data date / after a date, direction forward or backward from target finish, and ASAP/ALAP pla | Solver options direction backward + targetFinish and asap alap done (res.placed, opt-in; test:spider-minute-cpm), not yet fed from F19; scope 'all' = 'same' |
| SCH-003 | P0 | partial | NET active; NLT soft (ignored if it extends the project); negative floats computed against NLT via estimated ALAP dates. | Spider minute CPM done and pinned by two Spider probes (CPM20_FNL, CPM48_FNL_pred_chain; test:sch003): NLT soft, negative float against the estimated ALAP dates, AlapStart / AlapFin = early dates, type M. Open: type of a float of exactly 0 under a binding NLT, the RSC leveller with a missed NLT, the day-grid AIRL path |
| SCH-007 | P0 | partial | Abort and warning rules exactly as §6.1, shown in a calculation report that lists offending objects with click-to-select. | Click-through from report rows to offending objects not verified; not every §6.1 rule |
| SCH-008 | P0 | partial | Productivity-type durations from volume ÷ Σ (prod × qty × load); Duration-type productivity/workload back-calculation with a > 100% warning. | Duration-type productivity/workload back-calc only partly evidenced |
| ASG-003 | P1 | partial | Teams: independent assignment sets with start lags, shared volume distribution, team priorities, team calendar = overlap rule. | In the app: F18 "Level with the teams" option feeds `opts.teams` from F51 / F11 (`teamsForEngine`: lag hours, priority number, maxTeams, volume; an activity with a team-less or crew assignment stays flat), kept in the version level record, re-run on open; `teams` flag yes; test-ws-c04 (hand calculation of test-spider-rsc 6g). Team calendar = overlap rule applied by the leveller (F51 team calendar joins the activity calendar, abort with a message when empty, CAL-002), F03 overlap option (activity / code) applies to team calendars like resource calendars, shared volume split by the F51 `teamModel` rule (rate / total rate, rate = units x productivity; manual percent; ASSUMED: productivity 1 when none, a team whose lag reaches the finish takes no volume), split shown in F51 (`levelledTeams`), `test-teams-level`. Still open: no real-export proof, optimise and verify ignore teams, team lag parts not in the usage |
| GRP-001 | P1 | partial | Users and access rights (per structure node and per field group: none / read / write); login when a project has users. | none/read/write enforced by screens and in logic, server roles are only owner/editor/viewer; no "login when project has users" gate in the engine; Spider users, access rights (names) and areas are imported into F74 since 2026-10-12 (W-68, `test:spider-import-portfolio`), per-node grants are not (`accessRightsCont` layout unseen), and imported users get the viewer role unless the right is named Admin |
| GRP-002 | P1 | partial | Distribution/consolidation of subprojects (phase → sub-file → merge back) with conflict report. | F74 Distribution tab (2026-10-12): per-user preview of what would be distributed / consolidated, conflict report on nodes two users can write, Record as sent / received (stamps + log). No transport: nothing is sent or merged, and no file read-back; FTP connectors still report ok:false (measure.js:19). F74 Areas tab for the imported areas |
| LNK-005 | P1 | partial | Restore broken dependencies options for progressed work. | Solver option net.options.restoreBroken inProgress done (test:spider-minute-cpm); not yet fed from the F19 record |
| NFR-002 | P1 | partial | RCS performance: Standard on 5,000 activities × 100 resources in ≤ 5 s; Optimization within its time budget (default 10 s) with the best-so-far result. | no gate for 5,000 activities x 100 resources <= 5 s; optimiser budget respected (test:pl2-optim) |
| NFR-007 | P1 | partial | Capacity: ≥ 100,000 activities, 10,000 resources, 1,000 user fields, 100 structures per project; portfolios of ≥ 500 projects. | portfolio of 500 projects tested (`test:nfr-journal`: create, list, portfolio report). 100,000 activities / 10,000 resources / 1,000 user fields / 100 structures not gated |
| NFR-010 | P1 | partial | Security: optional file encryption; user/role access rights enforced in the engine; embedded server bound to localhost by default with token auth; TLS when expo | encryption covers exports and backups only; roles enforced in screens not engine; no embedded localhost-bound token server (cloud server instead) |
| PRT-001 | P1 | partial | Portfolios: register, hierarchy, Projects Gantt, cross-project links, project priorities, portfolio-level CPM/RCS with shared resources, materials and financing | sharedLevel delays whole members; since 2026-10-12 an opt-in activity-level mode (`levelMode: 'activity'`, `portfolioActivity.js`, project priority as phase priority across projects) levels the members as one network, test-portfolio-activity; since 2026-10-13 reserves, shared materials and shared financing work in that mode (F68 / F64 delay-to-fit outer loop on the merged network, F75 toggles, test-portfolio-shared, rules ASSUMED, no Spider numbers); no true in-leveller portfolio RCS; a Spider PBS is imported into the F75 programme since 2026-10-12 (W-70) but UNVERIFIED: no real export we hold carries a pbs table, tested on a hand-built one |
| RCS-004 | P1 | partial | Levels materials, material sets, cost components, cost centres and total cost (funding constraints); consider portfolio expenses. | Inside the leveller since 13 Oct 2026 (F18 Level materials / Level funding, `test:spider-matfund`): F59 stock balance per material, sets through their members, F32 components flagged use-in-scheduling and the F64 total / periodic limit against cumulative funding. Not done: cost centres (no cap source in the app), portfolio expenses (W-69 portfolio levelling open) |
| RCS-011 | P1 | partial | Time budget per optimisation run (default 10 s, OURS target) with a progress bar and Cancel that keeps the best schedule found so far. | spiderOptimize uses fixed evaluation count, not wall-clock budget; budget/cancel keeps best only on AIRL path |
| RES-005 | P1 | partial | Resource periods (availability and cost with recurrence and % change); productivity periods. | Availability periods are enforced by the Spider leveller (W-04, test:spider-avail); productivity is month% + dated only, not general recurring productivity periods (W-07) |
| SCH-005 | P1 | partial | DRAG with a selectable calendar (activity / main / 24 h), and “Without calculating floats” for speed. | 'Without calculating floats' option absent |
| SCH-011 | P1 | partial | Interruptible activities, continuous minimum, restrict/disable interruptions, work-interruption stages, continuous-work flag. | Spider leveller: Split activities pause around shortages (activity + project minimum, restrict, disable), planned stages free their lags, working pieces booked and shown (parity/levB, test-spider-interrupt). Open: skill-pool activities stay whole, funding / material shortage interruptions, relative-priority interrupts (relprio branch), no real Spider export with an actual interruption |
| SCH-013 | P1 | partial | “Fill Reason for delay” populates a reason field per activity (resource, link/lag, constraint). | Reason is derived in levelling/Why trace, not stored as a per-activity reason field for CPM (resource/link/constraint) |
| SCH-014 | P1 | missing | Incremental recalculation: editing one activity re-runs CPM in ≤ 50 ms for 5,000 activities (OURS target); “Recalculate diagrams automatically” project flag. | No incremental recalc nor 50 ms/5,000-activity budget gate; no incremental CPM |
| ACT-005 | P2 | partial | Aggregated/satellite activities: a satellite hammock follows its main activity including interruptions. | Satellite hammock (f_IsSatellite) follows its main: pieces, Gantt cut, resource booking, F04 flag (parity/levB, test-satellite). Open: Spider names no main field (ASSUMED: the one activity all its links come from), aggregated activities (f_Aggregated, Aggregate phase) not modelled, no real-export gate |
| FIN-002 | P2 | done | Cost-constrained (financing) scheduling in Pro. | F18 Level funding: expense (whole cost drawn at the start, ASSUMED) never passes the cumulative funding (F64 tranches + a negative cost on a funding component, credited at the funding activity's finish, ASSUMED), the priority list trades activities; `test:spider-matfund`. The day-grid outer loop (constrain.js) stays for the other profile |
| MAT-003 | P2 | done | Material-constrained scheduling with warnings when the balance goes negative. | F18 Level materials: opening + deliveries - consumption never below 0, a consumer that would overdraw waits for the next delivery; a stock that is never replenished warns (run record, F18 result). Activity-made supply (negative F59 quantity) is credited at the supplier's finish (ASSUMED). `test:spider-matfund` |
| RCS-009 | P2 | partial | Previous version support keeps the activity order from a chosen version file (code, version, storage). | Order of the chosen version is recomputed from that version (a stored version keeps no placement order; ASSUMED); storage = the project version store only, no file path; MODE07 real-export check pending |
| RCS-012 | P2 | missing | Hammock minimum quantity/workload control under levelling (see §6.5 sensitivity). | Hammock min quantity/workload under levelling absent |
| RCS-013 | P1 | partial | Minimize parallel activities (RCS scheduling option, with variable workload): run fewer activities at once instead of many at reduced load. | F18 option reaches the Spider leveller (spiderRsc.js, test-spider-rsc 6e, test-ws-c04): ASSUMED rule, an activity with a Variable = Yes assignment does not start before the activity placed just before it. Spider publishes only the option name (PRD 6.9); in a review run over the 91 RSC / MODE probes of the probes pack the result was identical with the option off or on, so the rule is not proven. Open: reduced-load placement of variable workload (parity/varload), no real-export gate. Flag stays yes: effective on files with Variable = Yes assignments, a no-op elsewhere |
| RCS-014 | P1 | missing | Variable workload (Variable, NumberMin, LoadMin): the leveller tries max, then lower load with longer duration. | Levelled at Number x Load for the whole duration (spiderVariableLoad counts, import warns). Engine option `loadProfile` exists (25784fce) but no source in the app carries a load-over-time table (the import keeps only the Variable flag), so nothing is wired and `variableLoad` stays no |
| RCS-015 | P1 | done | Funding limits (cost per period) as a constraint inside the leveller, trading activities against each other. | In the app since 0a753120: F18 "Funding and material limits" (id, funding or material, cumulative, from/to/cap rows), checked by `normalizeLimits`, saved in ext F18 and the version level record, re-run on open, Spider profile only; amounts from F32 cost components flagged use-in-scheduling and F59 consumption; delay reason kind 'limit' in the Gantt delay text; `RCS_SUPPORT.limits` yes; test-ws-c04. Rules are assumed (whole amount drawn at start, no Spider spec); the outer SNET loop in constrain.js is the day-grid fallback; `whyTrace.js` names the limit delay (reason 'limit'); derived stock and funding limits: see MAT-003 / FIN-002 |
| SCH-012 | P2 | missing | Adjustable durations (start earlier / last longer at reduced workload) with Cancel adjustment. | Adjustable durations not applied by CPM; no Cancel adjustment |

### UI (28)

| ID | Pri | Status | Requirement | Gap |
|---|---|---|---|---|
| APP-001 | P0 | partial | Main window with a tree of open Projects / Portfolios / Documents and a right pane of grouped view launchers for the selected object; double-click opens the def | Not a Spider-style tree of Projects/Portfolios/Documents with grouped view launchers on a right pane; web tabs/rail instead |
| APP-002 | P0 | partial | Every project window exposes the same 11-menu project menu (§4.2) plus a toolbar, a selector bar (object view, structure, layout, time-scale slider, level) and  | 11-menu project menu not mirrored 1:1; ribbon/tab layout instead |
| APP-003 | P0 | partial | Multiple windows per project (e.g. Activity Gantt + Resources table + Links table) stay live-synchronised: an edit in one is visible in all within one frame. | No explicit multi-window sync test of edit-in-one-appears-in-others (Gantt+Resources+Links) beyond shared state |
| APP-005 | P0 | partial | Storages: named folders (e.g. My projects, Demo projects, My reference books, My reports) where projects/documents live, each with a Backup subfolder. “Open fro | User-created named storage folders (My reference books, My reports) not found; fixed 3 storages |
| APP-010 | P0 | done | Close with unsaved changes prompts once per project, listing the windows affected. | Leaving or closing the project with unsaved edits raises one Save / Discard / Cancel prompt (`wsGuard`, a second request while it is up is refused) that names every open window once; Window > Close all closes windows only, the edits stay in the open project, so it asks nothing; test:window-commands (2026-10-13) |
| GNT-002 | P0 | partial | Visual encoding per the legend figure (normal, critical, phase, project, baseline, actual portion, ALAP ghost, milestone, NET/NLT markers, hammock, data-date li | Legend now lists hammock, ALAP ghost, overload (workload pane red bands) and the actual portion (grey with two-tone, else the progress line); test:gantt-lowerpanes. Colours are not compared with a real Spider legend |
| GNT-003 | P0 | partial | Time-scale slider and settings: range, alignment (hour…year), two-tier headers, weekend shading, detailed schedule rendering of interruptions. | Two tiers at every zoom (hour..year) and the shading switch (days and hours) are pinned by test:gantt-lowerpanes; detailed interruption rendering (F69) not re-checked |
| KEY-001 | P0 | partial | Implement every shortcut in the table above with identical semantics; conflicts with OS shortcuts are documented per platform (macOS maps Ctrl→Cmd only where no | commands.js marks some rows status:alt (e.g. Ctrl+Shift+Plus -> Ctrl+Alt+Plus), so not every shortcut has identical semantics F10, Ctrl+M, Alt+R built (W-59); Alt+Ins, Ctrl+Alt+Ins, Alt+V, Alt+D, Alt+H built and Ctrl+W, Ctrl+Shift+W, Alt+I have an alternative key (Alt+W, Alt+Shift+W, Ctrl+Alt+I) because the browser or the inspector owns the Spider key (W-60, 2026-10-12). Only F4 import text, Alt+X exit and Shift+Alt+1 stay na, with true reasons. F11 is Main window (row 27 built, 2026-10-13); Ctrl+Shift+P is the palette. |
| NFR-003 | P0 | partial | UI responsiveness: Gantt/grid scrolling and zoom at 60 fps with 10,000 visible-tree rows; any edit echoes in ≤ 50 ms. | 60fps scroll at 1M proven in manual harness (not CI); edit echo <=50 ms not gated, 100k edit shown after ~5-6 s |
| TBL-001 | P0 | partial | One generic virtualised table component for all object types with field chooser, per-column menu, multi-column sort, fill/propagate, change values, search/repla | Fill/propagate down not found in tableEngine.js; Ctrl+W is reserved by the browser; autofit column / all are Alt+W / Alt+Shift+W (W-60); multi-column sort not confirmed; true virtualisation only for Gantt (rowWindow.js) and F84, not confirmed for F09 |
| UI-001 | P0 | partial | Virtualised grid: 100k rows × 200 columns, frozen columns, hierarchical indentation, per-cell formats, inline editors (text, number with units, date-time picker | row virtualisation proven; column virtualisation to 200 cols and per-cell typed editors (date-time to minute, colour, calendar picker) not confirmed; edits at >300k block page |
| UI-002 | P0 | partial | Multi-page property dialogs with a left page tree, OK / Cancel / Apply / Help, non-modal option (“pin”) so selection changes update the dialog. | not checked that every property dialog is multi-page; pin/selection-follow shown only for F01-style dialog |
| UI-005 | P0 | partial | Status bar: row filter, selection count, link filter, calculation state (dirty / calculated), data date. | Shell bar now shows the project data date (not only a cutoff record) and the Gantt link filter; the Gantt status line shows both; test:gantt-lowerpanes |
| WBS-004 | P0 | partial | Phase operations: new phase same level (Alt+Ins) / one level below (Ctrl+Alt+Ins), enclose selection into a new phase, exclude/include structure, add level by f | Alt+Ins / Ctrl+Alt+Ins are bound to new phase same / below level (W-60, `test-ws-w3.mjs`) |
| APP-004 | P1 | partial | Window commands: Next (F6), Previous (Ctrl+F6), Maximise/restore (F5), Cascade, Tile, Close all, Main window (F11). | Built (2026-10-13): Window > Cascade and Tile (`dock.arrange`, floating windows in the room the docks leave), Close all, Main window = F11 (back to Projects; focus mode keeps Ctrl+Alt+F), commands in the palette; test:window-commands. Left: F5 folds the interface (rails, KPI strip), the focused window maximises with Alt+Shift+Enter; the browser keeps F11 for full screen in a normal tab when the page does not receive it |
| CST-004 | P1 | partial | Cost centres (groups of components) that respect unit costs; derived centres such as Cash Flow = Funding − Total Cost. The UI shows “unit cost applied / ignored | Corrected 2026-10-13 (parity-structs): the indicator exists in F58 (`ws.cent.unit_applied` / `unit_ignored`); F09 now marks every cost column and every cost-centre column of the activity table the same way (`test:cost-tables`) |
| GNT-007 | P1 | partial | Print preview (Ctrl+P) with page setup, print templates, fit-to-pages. | Ctrl+P not registered as Spider hotkey (BROWSER_KEYS only); print templates exist (4 starters) but Gantt layouts/filters in preview are NOT built (F47Window.jsx header says so) |
| KEY-002 | P1 | done | Shortcut reference (Help ▸ Hotkeys) and a searchable command palette (Ctrl+Shift+P) that shows each command’s shortcut. | The palette answers Ctrl+Shift+P and Ctrl+K; the Project Window keeps F2 and moves to Ctrl+Alt+U (Ctrl+Alt+P is the Inspector Properties tab); Help ▸ Hotkeys (F28) lists both; test:window-commands |
| NFR-012 | P1 | partial | Localisation: UI strings externalised; EN and PT-BR at v1; locale-independent file formats; date order per project. | PT-BR is machine-draft marked; EN+PT reviewed status not confirmed |
| NFR-013 | P1 | partial | Accessibility: WCAG 2.2 AA for the default theme; keyboard-complete. | default theme muted labels below AA; keyboard-complete not proven for all windows |
| PRG-007 | P1 | partial | “Volume [Done from Start]” field and “Only activities in Performance Input” filter. | Filter label exists; no "Volume [Done from Start]" field located beyond volMode cum |
| RCS-008 | P1 | partial | “Show window before levelling” and a post-run report: finish, duration, cost, peak table, overloads, reasons, runtime. | Post-run report fields (peak table, overloads, reasons) partial |
| UI-004 | P1 | partial | Left rail of up to 16 customisable view shortcuts with tooltips. | rail exists; cap of 16 customisable shortcuts with tooltips not verified |
| UI-008 | P1 | partial | Accessibility: full keyboard operation, screen-reader names for grid cells and bars, WCAG 2.2 AA contrast in the default theme; colour is never the only critica | default-palette muted labels measure 3.4-3.8 (below AA 4.5) until raise-to-AA switch; PRD asks WCAG 2.2 AA default; screen-reader names for every grid cell not confirmed |
| UI-010 | P1 | partial | Localisation: EN, PT-BR at v1; number/date formats follow the project’s date-order setting, not the OS, for Spider-compatible exchange. | PT-BR present via "pt" with machine-draft marks; date order per project in F50; EN+PT complete only if parity test says so |
| LOB-002 | P2 | partial | Animation of the time-location and 2D views with a “time per second” rate, play/pause/scrub. | No explicit "time per second" rate control confirmed for LOB / 2D; playback shared only |
| LOB-003 | P2 | partial | 2D modeling: user-drawn zones mapped to activities, coloured by status at a scrubbed date. | User-drawn zones editing and zone-to-activity mapping UI not confirmed beyond lobEdit; no dedicated test seen |
| PRG-006 | P2 | partial | Mobile/WEB progress entry client using the same form definition. | Mobile client sharing form definition unconfirmed |

### IO (11)

| ID | Pri | Status | Requirement | Gap |
|---|---|---|---|---|
| EDN-006 | P0 | partial | Import Spider’s relational TSV table set (77 tables; §14), honouring a per-file date-order setting (M-D-Y / D-M-Y) and cp1252/UTF-8 detection. | acceptance.js:265 says TSV fidelity needs the 12-table importer; most tables carried raw not modelled (io/README-spider.md:65 ALAP/Split/Prior/cost/multiple WBS partly unmodelled); no full-77-table round-trip gate |
| EXP-001 | P0 | partial | Export a Spider-compatible TSV table set that Spider 23.08+ can load with CREATEPROJFILE(); round-trip test on CF-s1 with 0 differing cells. | Checked against the doc and a real Spider 26 export (`test:spider-tsv-export`, gate SKIPs without fixtures): a read set is written back byte for byte (name, encoding, BOM, EOL, date order kept); a set built here gets Spider's header column order, padded day times (` 8:00`), one space per CR/LF, `<code>_` prefix, cp1252 default, and a warning for a table file Spider does not know (CREATEPROJFILE stops at it). Still open: no Spider-load run (CREATEPROJFILE not run); 2-digit vs 4-digit year, cp1252 vs UTF-8 for non-ASCII and CSV encoding unverified; cost tables only lossless through the carried set |
| IMP-002 | P0 | partial | Import MSP XML: tasks, summary tasks → phases, links with lags, calendars, resources, assignments, baseline, UDFs; keep MSP UIDs as an alternate key; map WBS co | No ExtendedAttribute/UDF import, no MSP UID kept as alternate key found by grep, no WBS->activity code mapping found; link lags/resources/assignments unconfirmed |
| APP-009 | P1 | partial | Show file in folder; Save; Save as (new code/version/storage); Save without costs as (strips all cost data, for sharing with contractors). | Show file in folder not applicable on web; Save-without-costs-as UI hook is F05 `noCosts`; the script command `PROJSAVEWITHOUTCOSTS` is real since 2026-10-13 (parity-structs, `test:cost-tables`) |
| APP-011 | P2 | partial | A built-in guided tutorial that reproduces the vendor's "First project" flow (§18.1) on a sample, ending with a calculated, costed schedule. | First-project tutorial with asserted values is done (`tutorials.js`, `F42Window.jsx`; test:ws-c10). The gallery guides all 15 sections of PRD 18 (W-63: 14 complete, 1 partial): 18.3 now has its stakeholder-matrix screen (F49 tab, T-spider-tam); 18.Time x Location, 18.13 now imports financing instalments (F64) and Time x Location layouts (F72, name only), materials were already imported (F59); shapes assumed, test:spider-finmat. Only House A s1 and s2/s3 have a fixture; the others open the windows but have no shipped sample (APP-012) |
| APP-012 | P1 | partial | Ship the rebuilt workbook datasets (sw001, links, fragnet, river, pools, alloc, costs, House A s1–s3, control m1–m4, SDPM) as samples with their expected re | House A is a synthetic stand-in, not the real dataset. Nine more workflows now offer a small synthetic sample for download (`sampleSets.js`: properties, WBS and decision, calendars and constraint, resources, two updates, TSV tables; test:sample-sets, hand-computed dates), loaded with the Import wizard; they are NOT the vendor's sw001, river, pools, alloc, costs or SDPM data (not shipped). ctl, sdpm and finmat have no sample |
| PRG-005 | P1 | partial | Distribution and consolidation of input forms as files/JSON/FTP/WEB per phase manager; notifications of start and finish. | No FTP; start/finish notifications unconfirmed; script commands unsupported |
| PRJ-004 | P1 | partial | Backups: each save moves the previous file to Storage/Backup when enabled. | Backups go to browser storage, not Storage/Backup folder; capped at 8 per project |
| WEB-001 | P1 | partial | Embedded HTTP API (documented OpenAPI): read projects/tables, submit performance input, trigger calculations, fetch reports. | read-only REST; cannot submit performance input or trigger calculation via /api/v1 (engine run is POST /engine/run, scripts/run is separate); PRD wants read tables + submit input + calculations |
| FIN-006 | P2 | partial | First-class currencies with dated rates; export as multipliers for Spider compatibility. | Export as multipliers only warns, no actual multiplier export |
| WEB-002 | P2 | missing | Embedded web viewer: Gantt, dashboard, performance input forms; auth via product users. | server-hosted viewer behind login with input forms |

### OTHER (15)

| ID | Pri | Status | Requirement | Gap |
|---|---|---|---|---|
| EDN-002 | P0 | partial | Free tier with an activity cap (configurable; default 40 to match Spider’s demo) with all features, unlimited phases and no expiry. The cap counts activities, n | No enforced default 40-activity cap with all features; cap is a what-if only (decision 'cap_40_or_200' open, plansView.js:104) |
| EDN-004 | P0 | partial | A cap violation never corrupts data. Opening an over-limit file opens it read-only with a banner; editing that would exceed the cap is blocked with a dialog nam | No activity-cap read-only open with banner and 'delete to fit' edit path; no enforcement in edit commit |
| NFR-009 | P0 | partial | Platforms: Windows 10+ (x64, ARM64), macOS 13+, Linux (x64). 64-bit only; Spider is 32-bit APP. | web app so platform-agnostic; Windows/macOS/ARM listed with ci:false, not run in CI |
| WBS-002 | P0 | partial | Unlimited additional structures (WBS/OBS/RBS/MBS; PBS for portfolios), each switchable in the selector bar (“WBS 1 (Code: struct_main)”). | Spider tables cover multiple WBS only partially (README-spider.md:65); not verified unlimited structures round-trip in TSV |
| WBS-005 | P0 | partial | Phase rollups: dates, durations, costs, volumes (sum of key volumes only when “key volume” flags exist), resource-hours; phase-level costs and materials; phase  | Key-volume-only volume sum and resource rollup per phase not evidenced |
| ACT-003 | P1 | partial | Code validation mirrors the project code rules. Unlike Spider’s GUI, dotted codes (4.3.1) are allowed in the GUI, because P6/MSP users rely on them. | Code-rule validation vs dotted-code allowance not located |
| ACT-004 | P1 | partial | Default new activity: duration 5 working days (configurable in project properties), type Duration, ASAP. | Configurable default new-activity duration (5 wd) not found as a project property |
| EDN-001 | P1 | partial | Ship as feature-flagged editions: Pro, Standard (= Desktop Plus minus nothing we cannot build), Lite. Flags are enforced by the engine and the UI, not only by m | Plans are Free/Pro/Team by project count, not Pro/Standard/Lite feature-flag editions; F40 has only per-user flags (util/userPrefs.js) |
| NFR-014 | P1 | missing | Licensing: software licence keys (no hardware dongle), offline activation, edition flags, free-tier cap; Spider uses a HASP key DOC. | no licence keys, offline activation, edition flags or free-tier cap for desktop; SaaS plans only |
| NFR-016 | P1 | partial | Documentation: help covers every requirement ID; engine semantics documented with the formulas of §6 (unlike Spider’s proprietary optimisation). | help not shown to cover every requirement ID; section 6 formulas only partly documented |
| REF-001 | P1 | partial | Reference-book documents with typed tables (productivity norms, consumption norms, unit costs, crews, calendars, phases, scripts, filters, formulas, report temp | Only productivity/unit-cost style books; consumption norms, crews, calendars, phases, scripts, filters, formulas, report-template books not confirmed as book types |
| EDN-003 | P2 | partial | Academic licence type with 200-activity and 12-open-project caps and exact user-facing wording in the product’s own words. | Academic licence not built; no exact wording / enforcement |
| EDN-007 | P2 | partial | Free Viewer mode: opens, filters, reports and prints; cannot save changes except progress entry when enabled. | Viewer is a static spec table in F37, not a mode that gates the UI; no progress-entry exception |
| GRP-003 | P2 | partial | Notifications (e-mail) on scheduled starts/finishes per resource/manager, with a preview before sending. | preview + confirm exist; start / finish rules create pending notices from the plan (F74, W-67; user-run, not a background scheduler; recipients = users who see the node, not per resource manager); real mail only if MAIL_PROVIDER configured (delivered:false otherwise); the rule is SchedMate's own, no Spider spec beyond the PRD sentence |
| GRP-004 | P2 | partial | Chat per project/phase/activity (optional module). | chat threads off by default, per schedule/activity/agent thread; no per-phase scope, no live push chat |

## Done rows

| ID | Evidence |
|---|---|
| APP-006 | workspace/logic/shell.js:4 windowTitle '<View> - <code> [<ver>] - <name> - There are n activities in the project'; WindowHost.jsx:125 (test:ws-w1) |
| APP-007 | i18n en/id/pt + F50 runtime language switch with hot keys (workspace/features/F50.js; test:locale-parity, test:ws-c12) |
| APP-008 | F40 Workplace settings (decimals, backups, highlight overloads, calc report, flags) workspace/features/F40.js (test:ws-c12, test:ws-c12-ui) |
| ASG-001 | app/src/workspace/logic/assignCalc.js, resModel.js:141 (number, prod, load, numberMin, team, typeKey); F11Window |
| ASG-002 | app/src/workspace/logic/assignCalc.js solve/calculate:19,42, F11Window; cmdRegistry |
| ASG-004 | app/src/workspace/logic/resModel.js:141,184,336 typeKey/suggestTypeKey/norms; normBooks.js |
| CAL-001 | workspace/logic/calendarBook.js readBook/writeBook weeks with intervals, exceptions with recurrence; io/spider.js readSpiderCalendarModel (test:ws-c02, test:spider-minute-cpm) |
| CAL-002 | timeCpm.js/network.js effective calendar = activity AND resource calendars, lag calendars (test:spider-minute-cpm, test:cpm-float-calendars) |
| CAL-003 | minute CPM timeCpm.js; synthetic hand-computed moments with 24h and odd patterns (test:cpm-minutes, test:spider-minute-cpm) |
| CAL-004 | F03Window calendar table + editor (week code/name, day columns) (test:ws-c02-ui) |
| CAL-005 | workspace/logic/ics.js icsResources/working intervals as iCalendar, F12 export |
| CMP-001 | app/src/workspace/logic/compare.js runCompare/ganttRows; F36Window; KINDS baseline/project/previous; test:ws-c08 |
| CMP-002 | app/src/workspace/F36Window.jsx:2 create-missing-activities option (handler not run-verified) |
| CST-001 | app/src/workspace/logic/costModel.js:5,52 (discount, capital, sched, risk, funding, negative unit cost); F49Window; test:ws-c06 |
| CST-002 | app/src/workspace/logic/costModel.js:27-28 BASES fixed/hour/volume, ENTRY_KINDS activity/resource/assignment/material/phase/project; overtime via periods.js |
| CST-003 | app/src/workspace/logic/costFormula.js:8,29 Group:Code parser; checkFormulas:91 |
| CST-005 | app/src/workspace/logic/costModel.js:129 setPeriods, rateAt:144 |
| CST-006 | app/src/workspace/logic/costModel.js:226 calcModel; F8 command; test:ws-c06 |
| CST-007 | app/src/workspace/logic/versions.js:57 stripCosts, :152 noCosts; F05Window |
| DSH-001 | app/src/workspace/logic/indicators.js (tiles: finish, cost, SPI, CPI, success probability, buffer; signal colours), windows/F52Window.jsx; test:ws-c03 |
| EDN-005 | projects/schema.js:7-16 PAYLOAD_SCHEMA stamp, migrations, newer build refused with message; F05 FORMAT container versions.js; fidelity.js:91-99 newer .sprj flag (test:projects, test:ws-c08) |
| EVA-001 | app/src/workspace/logic/eva.js:104-123 indicators (ES, SV(t), SPI(t), TCPI, PF=1/CPI), PARAM_KINDS cost/resource/hours/volume/materials/centre/component; F46Window; test:ws-c08 |
| EVA-003 | app/src/workspace/logic/trendTable.js:56-63 seriesTable SPI/CPI per revision |
| EXP-002 | app/src/workspace/logic/exportFormats.js:39,147,213,286 (minutesPerDay, minutesPerWeek, daysPerMonth, deadline option), io/mspxml.js:133 writeMSPXML; test:ws-c07, test:pl4-io |
| EXP-003 | app/src/workspace/logic/exportFormats.js:40 (cutCodes, codeLen, codeMode, resourceLinks), io/xerExport.js, io/xerCheck.js; planlabai IMP-003; test:xer, test:ws-c07 |
| EXP-004 | app/src/io/p6xmlWrite.js, exportFormats.js:27 format p6xml; test:xml, test:ws-c07 |
| EXP-005 | app/src/workspace/logic/tableExport.js, exportFormats.js (csv/xlsx/html/svg), ics.js (resource periods ICS), io/xlsxGantt.js, offlineHtml.js; test:ws-c07, test:xlsx |
| FIN-001 | app/src/workspace/logic/fundingActs.js; finance.js:162-190 fundingVsExpense/shortfallRuns; F64Window |
| FIN-003 | app/src/workspace/logic/finance.js:21-93 npv/irr/mirr/payback, month/quarter/year, simple/complex, start/end; test:ws-c06-finance |
| FIN-004 | app/src/workspace/logic/payments.js:14-146 period/phases modes; F73Window |
| FIN-005 | app/src/workspace/logic/finance.js:105 costOfMoney, F64Window:142; handCalculation:245; test:ws-c06-finance |
| FLD-001 | app/src/workspace/logic/tableEngine.js field catalogue (groups, alt names, modifiers), F09 chooser, spiderCols.js; test:ws-c01 |
| FRM-002 | app/src/workspace/windows/F61Window.jsx (switch state by formula with live evaluation), logic/switches.js, costFormula.js; test:ws-c02, test:ws-c06 |
| FRM-003 | app/src/workspace/logic/filterBuilder.js, filterMenu.js, windows/F24Window.jsx (value, entries, beam, topology, link filters, invert, saved filters, status-bar chips); analysis/gantt/filters.js; test:ws-c01 |
| GNT-001 | app/src/workspace/windows/F07Window.jsx + workspace/logic/ganttPanes.js (split panes, lower panes, SP-trend panes l.147), analysis/gantt/resource.js costPanel; test:ws-c03, test:pl9-panes |
| GNT-004 | app/src/workspace/windows/F20Window.jsx, logic/selectorBar.js, layouts.js; objects view Activities/Assignments/Materials (state/ganttView.js:407); test:ws-c01 |
| GNT-005 | app/src/analysis/gantt/linkPath.js, filters.js; gantt settings linkBeam/linkDrivingOnly (settings.js:31); F24 link filters; test:ws-c03, test:pl4-gantt |
| GNT-006 | app/src/workspace/windows/F07Window.jsx:133-134 (asgRows, showMaterials, Ctrl+M); state/ganttView.js:407; F68 Material Gantt; test:ws-c03, test:ws-c06 |
| HIS-001 | app/src/workspace/windows/F14Window.jsx:111,293 (resource/material/cost/user-field histograms, overload), logic/histogram.js, loading.js; analysis/gantt/resource.js:54-61 cumulative cost S-curve; test:ws-c05, test:ws-c05-ui |
| IMP-001 | app/src/workspace/logic/spiderTsv.js (encoding detect UTF-8/UTF-16/cp1252 l.24-33, date order opts l.164, carry bag io/spiderCarry.js, extra tables l.71), F13Window; test:ws-c07, test:spider |
| IMP-003 | app/src/io/xer.js (PROJECT, WBS, TASK, TASKPRED, calendars, RSRC, TASKRSRC, UDF xerUdf.js, baseline l.261); planlabai IMP-001/003 rows; test:xer, test:xer-fidelity, test:pl3-io |
| IMP-004 | app/src/workspace/logic/importWizard.js:259 (our schema: tables as arrays, oper), keys.js:113 importJson; Spider JSON io/spider.js; test:spider, test:ws-c07 |
| IMP-005 | app/src/workspace/logic/importWizard.js (detect, mapping preview, dry-run report per table, loadImport/undoImport l.336), windows/F16Window.jsx; test:ws-c07, test:pl7-import |
| KEY-003 | app/src/workspace/logic/keys.js per-user remap in localStorage, exportable; F28 Settings>Keyboard; test:ws-w3 |
| LNK-001 | network.js/timeCpm.js FS/SS/FF/SF, lags on lag calendar (default predecessor), negative lags (test:spider-minute-cpm, test:ws-c02) |
| LNK-002 | spiderDrag.js volume lags scale with reference; links.js lagType Volume, % of volume, reference rule (test:spider-golden, test:ws-c02) |
| LNK-003 | network.js:286-289 double lags f_Lag2/f_LagUnit2/f_Calen2; links.js double (test:spider-minute-cpm, test:ws-c02) |
| LNK-004 | F15 links.js strict, Use-in-scheduling (predsOff), kind, driving flag, cycle refusal with path, multi-link (test:ws-c02) |
| LNK-006 | views/GanttInteract.jsx:8 draw link from bar-end handle, FS/Shift SS/Ctrl FF/Alt SF, forbidden on phase rows; F22; F55 diagrams dragLink (test:pl3-gantt, test:e2e-gantt) |
| LOB-001 | app/src/workspace/logic/lob.js, windows/F72Window.jsx, F72Library.jsx (series by field, colour, line form, axis setup); analysis/tlchart/derive.js; test:ws-c03, test:pl2-shell |
| MAT-001 | app/src/workspace/logic/materials.js:14-17 MODES fixed/hour/volume/profile, KINDS, sets+centres; F68Window; test:ws-c06 |
| MAT-002 | app/src/workspace/logic/materials.js:167 balanceSteps; F68Window balance, Material Gantt, flows; test:ws-c06 |
| MAT-004 | app/src/workspace/logic/materials.js actuals; eva.js:56 materialActualCost; F34Window |
| MC-001 | app/src/workspace/logic/mcSetup.js:16-107 modes sched/rcs/none, dist tri/pert/logn/uni, corr, iterations, seed; analysis/risk/mc.js; F66Window; test:montecarlo, test:ws-c10 |
| MC-003 | app/src/workspace/F66Window.jsx tabs (criticality, histogram+cumulative, scatter:248, data table); trendTable.js MC trend |
| MC-004 | app/src/workspace/logic/mcSetup.js:174 tornado, :180 riskGantt, :199 common risks; F66Window |
| NET-001 | app/src/workspace/windows/F55Window.jsx + logic/diagrams.js (layered layout, drag-to-link proposal with Accept/Reject, predecessor/successor diagram, zoom, critical); test:ws-c03 |
| NET-002 | app/src/workspace/windows/F55Window.jsx (WBS/OBS org charts with roll-ups) + logic/diagrams.js; test:ws-c03 |
| NFR-005 | .github/workflows/test.yml; test:acceptance, F08 runner, acceptanceCatalogue.js |
| NFR-008 | F29Window offline status, offline ZIP, single-file build; test:offline-zip, singlefile-size, ws-c10 |
| NFR-011 | .github/workflows/test.yml; acceptanceCatalogue AT-090..094; test:xer, xml, spider, pl3-io, xer-fidelity |
| NFR-015 | F29Window privacy card: telemetry off, no analytics lib; app/src/crash; test:ws-c10 |
| PRG-002 | app/src/workspace/logic/perfApply.js:37 applyPeriod (reschedule, level, eva); test:ws-c08 |
| PRG-004 | app/src/workspace/windows/F34Window.jsx:2 archive with drill-down, actual material costs |
| PRJ-001 | F23 Project properties (code, name, data date, target finish, main calendar, baseline ref, risk classes) workspace/features/F23.js; versions.js baselineOf (test:ws-c02, test:ws-c08) |
| PRJ-002 | versions.js saveAs CODE.VERSION never overwrites, superseded immutable (lifecycleOf, transitions :21) (test:ws-c08) |
| PRJ-003 | versions.js baselineOf/withBaseline/baselineStatus relink check, project.ext.F23.baseline (test:ws-c08, test:baselines) |
| PRJ-005 | F31 Undo list and logbook, state/history.js histLogbook(depth) configurable depth, views/UndoMenu.jsx (test:ws-c08) |
| PRT-002 | app/src/workspace/windows/F75Window.jsx dash+report tabs (CSV, print page) logic/portfolio.js; test:ws-c11, ws-c11-ui, test:portfolio |
| RCS-005 | spiderRsc.js generated FS resource dependencies blocker->activity; RCS_SUPPORT resourceDeps yes; f_ResourLink in io/spider.js; levelRun (test:spider-rsc) |
| RCS-006 | spiderLevel.js RC FLT (total float incl. generated dependencies); rscDrag (test:spider-rsc) |
| RCS-007 | spiderOptimize.js fixed seed and evaluation count; deterministic runs (test:pl2-optim, test:spider-rsc, F25 determinism) |
| RCS-010 | calcOptions.js levelRes, setResourceLevelling -> f_UseInSched=No (unlimited, still reported); F18 window (test:ws-c04) |
| REF-002 | app/src/workspace/logic/normBooks.js:6,92 (apply productivity book to assignments, diff preview, Accept/Reject, reasons crew/no_key/no_norm/unit), F48 Norm application tab |
| REF-003 | app/src/workspace/windows/F52Window.jsx (types table: six DPH types colour + line form); lob.js uses styles |
| REF-004 | app/src/workspace/logic/fragnets.js, windows/F48Window.jsx (copy phase as fragnet, library, insert with multiplier, code rules, validated tie-in links); test:ws-c07; docs GNT-020..022 F84 |
| RES-001 | app/src/workspace/logic/resModel.js:94-122 readResources (peak/aggregate flags, notify, email), logic/resMaster.js, windows/F17Window.jsx; test:ws-c05 |
| RES-002 | app/src/workspace/logic/crews.js:24,122 setCrew futureOnly/started (Update participants), windows/F51Window.jsx; test:ws-c05 |
| RES-003 | app/src/workspace/logic/crews.js:46-227 skills quantity/productivity, member priority/prod; F51Window; test:ws-c05 |
| RES-004 | app/src/workspace/logic/resMaster.js:200-230 centres with simple-sum limit; F17Window; test:ws-c05 |
| RES-006 | app/src/workspace/logic/overtime.js, periods.js:175-210 setOvertime/overtimeEffect, F57Window; test:ws-c05 |
| RES-007 | app/src/workspace/logic/periods.js:72-100 production events date/start/finish; F57Window |
| RES-008 | app/src/workspace/windows/F14Window.jsx:1 Ctrl+F8 peaks, overload strip/window; logic/loading.js peakTable:50; F10Window.jsx:112 |
| RPT-003 | app/src/workspace/logic/tableExport.js (CSV, JSON, self-contained HTML, XLSX, projectTables), exportFormats.js; io/xlsxGantt.js, offlineHtml.js; test:ws-c07, test:xlsx |
| RSK-001 | app/src/workspace/logic/riskVersions.js:8-100 _opt/_exp/_pes; F60Window; test:ws-c09 |
| RSK-003 | app/src/workspace/logic/riskTargets.js:26-40 targetRows/probOfValue; F43Window; test:ws-c09 |
| RSK-004 | app/src/workspace/logic/riskTargets.js:91 criticalSchedule; F63Window "Copy as new project" (i18n c09:398) |
| RSK-006 | app/src/workspace/logic/riskVersions.js:100 syncVersionsPlan; F60Window:88; cmdAll PROJSYNCACTUALDATA |
| RSK-008 | app/src/workspace/logic/riskCurves.js:11 spider/tri/pert/uniform, A20_REFERENCE; F43Window curve tab |
| RSK-009 | app/src/workspace/riskTargets.js exportRows/toCsv/toMarkdown; F43Window export tab; script cmds in cmdAll |
| SCH-001 | analysis/parity/timeCpm.js minute arithmetic (test:cpm-minutes, test:spider-minute-cpm, test:spider-golden) |
| SCH-004 | analysis/parity/spiderFloats.js total/finish/free/super/negative/FLEX hours+days (test:spider-floats) |
| SCH-006 | workspace/logic/critThreshold.js, spiderFloats criticality threshold start/finish (test:spider-floats) |
| SCH-009 | activityTypes.js:60-63 abort without finish condition; F04 hammock panel (span, resource-hours, cost); network.js non-driving hammock (test:ws-c02, test:spider-minute-cpm) |
| SCH-010 | analysis/parity/branches.js branchState, F61 switches.js applyBranches, mostLikely (test:ws-c02) |
| SCR-001 | app/src/workspace/logic/cmdScript.js (; , KEY : value, //, <<macro>>, #include, #CurrentDate/#DataDate/#ProjCode std macros), cmdAll.js catalogue; test:ws-c11 |
| SCR-002 | app/src/../scripts/schedmate-cli.mjs (run script --macros --quiet --root, exit code), F30Window, cmdSession.js:397 (aborted -> exit 2), JSON reports; test:ws-c11, test:ws-c11-server |
| SCR-004 | app/src/workspace/windows/F71Window.jsx (editor, highlight, completion with signature, library, run, batch tabs), logic/scriptLib.js; F10 favourite per commands.js:104 is status na; test:ws-c11, test:ws-c11-ui |
| SCR-005 | app/src/workspace/windows/F71Window.jsx:145 recorder tab; test:ws-c11-ui |
| SCR-006 | app/src/workspace/logic/scriptApi.js (JS ES-module binding run/command) |
| SIG-001 | app/src/workspace/logic/signals.js, windows/F52Window.jsx (signals + markers in table cells, Gantt bars, bands, tiles; gantt signalMarkers setting); test:ws-c03, test:ws-c03-ui |
| SIG-002 | app/src/workspace/logic/layouts.js, windows/F20Window.jsx (save to project, to file via LA.toFile l.51, load, duplicate, publish); test:ws-c01 |
| TBL-002 | app/src/workspace/windows/F09Window.jsx:3-4,124 (Enter/F2, Esc, Ins, Del, validation reason in cell); logic/activityProps.js; test:ws-c01, test:ws-c01-ui |
| TBL-003 | app/src/workspace/logic/bulkEdit.js, windows/F26Window.jsx (edit field for all selected); test:ws-c01 |
| UI-003 | project docs/checkpoints pl9-ui003; F26 bulk edit (src/workspace/logic/bulkEdit.js); test:pl9-panes, ws-c01 |
| UI-006 | app/src/workspace/windows/F10Window.jsx, logic/calcReport.js; test:a11y-i18n, pl4-engine |
| UI-007 | app/src/workspace/windows/F53Window.jsx, logic/whyTrace.js/whyReason.js; test:ws-c03, ws-c03-ui, ws-whytrace (funding / material limit delays, W-64) |
| UI-009 | app/src/workspace/logic/a11y.js THEMES light/dark/system, motion.js reduced motion, F56 scale preview; test:ws-c12-ui |
| WBS-001 | workspace/logic/structures.js main WBS path + one node per extra structure (a.struct[code]) (test:ws-c02) |
| WBS-003 | structures.js kind 'fields' byFields {fields,delimiter,filter,sort,includeNew} line 8 (test:ws-c02) |
| WEB-003 | app/src/workspace/logic/publish.js viewerHtml, windows/F65Window.jsx; test:ws-c07, ws-c07-ui, offline-zip |
## R0 done: Reports and diagrams menu (T-59-13)

The Spider menu is the 12th group of the ☰ Menus button (UX-12), not a new ribbon tab. Registry: `app/src/workspace/logic/reportsMenu.js`; strings `app/src/i18n/ws/rpt.js` (EN + ID); suite `npm run test:reports-menu`. Every entry has `data-testid="reports-menu-<id>"`. A `soon` entry is disabled and its tooltip names the track that builds it; nothing opens a fake window.

| # | Spider item | Status | Target (existing window) | Track |
|---|---|---|---|---|
| 1 | General reports and diagrams ▸ | open | Gantt, S-curve (Time-cost tab), F14 cost and resource histograms, F64 cash flow, F68 material, F55 WBS / OBS / network, F72 linear, F47 templates | R1 |
| 2 | Earned value analysis ▸ | open | F46 (indicators table, EVA chart, control trend, EVA templates) | R2 |
| 3 | Variance trends ▸ | open | F62 (variance, trend, finish trend, re-create) | R2 |
| 4 | Success probability trends by 3 scenarios ▸ | open | F63 trends, F60 results | R3 |
| 5 | Success probability trends by Monte Carlo ▸ | open | F62 probability tab, F66 results | R3 |
| 6 | Probability distribution ▸ | open | F66 results, tornado, risk Gantt | R3 |
| 7 | Data distribution on the graph ▸ | soon | no children yet | R3 |
| 8 | Resource overloads bar | open | F14 Gantt tab | R1 |
| 9 | Schedule statistics | open | F47 stats tab | R1 |
| 10 | Resources availability report | soon | not distinct from the overload report | R1 |
| 11 | Resource overloads report | open | F14 report tab | R1 |
| 12 | Create project truncation | open | F54 truncation tab | R4 |
| 13 | Copy critical schedule as a new project | open | F63 critical tab (copy button) | R4 |
| 14 | Aggregate | soon | no report exists (F17 only has the aggregate flag) | R2 |
| 15 | 2D Reports | open | F47 pivot tab | R2 |
| 16 | Transfer data to the results statistics | soon | no results-statistics store | R4 |

The brief says 14 items but the Spider list has 16 labels (PRD 4.2); all 16 are present, separators before items 7, 9 and 12. Open: 12 of 16 (R0 only wires existing windows; the track column is the track that deepens or builds it). Soon: 4 (Data distribution on the graph, Resources availability report, Aggregate, Transfer data).
