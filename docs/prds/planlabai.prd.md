# PRD: PlanLab AI parity ("PlanLab features plus ours")

Status: coverage audit v1 · 2026-10-04 · Owner: Enrico · Source: `PRD planlabai (Grok).html` (Grok Bot executor, 3 Oct 2026; local copy in `E:\devSchedule\planlab.ai\`)
Related: [README.md](README.md) · `STATE.md` · `HANDOFF.md` · `docs/WORKSPACE.md` · `docs/plans/canvas-alignment/README.md` · design canvas https://claude.ai/artifact/1MrkeNLectNJjwzs9nv3bv (27 boards A01-A27, agent named "Skedy")

## 1. Goal

The owner wants every PlanLab (planlab.ai) feature covered by SchedMate, plus what SchedMate already has beyond it (Spider and P6 parity, AIRL, drag, forensics, billing). The source PRD is a rebuild spec of PlanLab written from public pages, videos and Enrico's files; nothing in it comes from inside PlanLab. It holds 264 requirements with stable IDs, a priority (P0 must, P1 parity, P2 nice) and a phase (MVP, v1, v2).

The loop it specifies: import (XER, MPP, XML, OPC, PDF, Excel, text) -> health check -> model and enrich -> optimise -> baseline / tag -> watch and alert -> recommend -> compare and accept -> risk (QSRA) -> report and sync -> progress update. Every stage reads and writes one live CPM model, and every agent change is a reviewable, undoable proposal.

## 2. Non-goals and rules

- No PlanLab name, logo or colours in the product. The design canvas follows PlanLab layout and anatomy only, with SchedMate light chrome and the agent named "Skedy".
- The agent never edits directly (existing rule): the model can only propose; the rules and explicit #mentions win.
- Status is "done" only when code exists in this repo (and, where a suite is named, that suite asserts it). "partial" means part is built or the evidence is a screen, not a test. "missing" means nothing found. The basis is a read of module names and file headers on 2026-10-04, not a test run.
- Agent answers for QSRA, TIA and progress read the open project (`agent/analysisLive.js`, lazy; `test:pl2-agent`). The demo table answers only on the construction demo or with no project open, and says "Demo data: not this project." The offline single file has no lazy chunk for them and gives the short built-in answer.

## 3. State of the work

- Design: session 5729878a produced a 27-board canvas (agent tab, turn states, review edits, alerts and recommendations, QSRA, optimise, skills, time-location chart, reports, skill lab, agent team). Canvas only: nothing under `app/` changed for it and nothing was committed.
- The Grok PRD and the PRD that session used carry the same requirement IDs and headings; no Grok-only text was found (diagram labels were not compared).
- Code: two waves on 2026-10-04 (HANDOFF.md, the two "PlanLab" sections). New screens F76, F80, F84, F85, F86, F87; suites `test:pl-*` and `test:pl2-*`.
- Chrome decision pending (Q-UI-1): PlanLab navy or SchedMate light. The canvas assumes light.

## 4. Coverage summary

| Status | Requirements |
|---|---|
| done | 181 |
| partial | 76 |
| missing | 7 |
| total | 264 |

Counts as of the second wave on 2026-10-04 (afternoon). What is still open, by reason:

- Owner decision: OPT-004 (objective builder, F18 not added), REC-034 (compare overlay), OPT-001 (Q-OPT-1 "strict"), SCN-001 (unlimited scenarios against the `backups` cap), UI-004 (tab set per tenant), GEN-001 (PDF reader is a new dependency), AGT-003 (an Agent mode that applies without Accept), DRG-004 (marketing page).
- Live outside service: RSK-003, IMP-005, INT-001, INT-002, ALR-010, ALR-017, HCK-006, HCK-007, RPT-004, ADM-001, KB-002, SEC-002 (identity provider), ENG-004 (trigger host).
- Operations, certificate or SLA: SEC-001, SEC-004, SEC-005, SEC-006, SEC-009, NFR-006, ADM-012, WS-001.
- Source text not in the repo (layout, column list): UI-001, UI-003, WS-002, WS-003.
- Still to build: TLC-006 (chart editor), COL-004 / COL-005 / COL-006 (screens), COL-001 (live transport), ENG-012 (CPM worker, server engine endpoint), ENG-016 (no-split flag, needs an `engine.js` test), GNT-013, GNT-020, INT-003, GEN-006, IMP-004 (.mpp), NFR-003, NFR-007; the rest are rows whose evidence cell names a smaller open part.

Strongest: Gantt grid and bars (SPG parity), CPM and drag engine, AIRL levelling, XER / XML import and export, DCMA checks, Monte Carlo and risk register, forensic TIA with fragnets, agent proposals with Accept / undo / sessions, audit log, tenants and billing.

## 5. Requirements and coverage

Columns: ID, requirement (from the source), Pri, Phase, status, evidence in this repo or the gap. Feature ids (F01-F75, U01-U12) are the screens in `app/src/workspace/registry.js`.


### 3. Information architecture and navigation

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| UI-001 | The app is a single-page web app with a left rail, a breadcrumb, centre tabs and right actions as above. | P0 | MVP | partial | shell F02 / U01-U03, ribbon (Option A); no PlanLab breadcrumb + right-action set |
| UI-002 | Every view state (schedule, scenario, left view, right view, sort, columns, open thread, wiki page) is in the URL so that a link reopens the same view. | P1 | MVP | partial | `state/viewUrl.js` + `viewState.js`: tab, project, version, scenario in the URL hash, read at start and on hashchange, unknown keys dropped; test-ws-pls + test-ws-pls-ui. Left / right view, sort, columns, thread, wiki page have no view in the app yet |
| UI-003 | The schedule workspace is a split view. Left pane: grid + Gantt. Right pane: a selectable view (time-location chart, combined, evaluation, summary, progress, POAP, map). Right side: agent panel. Each pane can close. | P0 | MVP | partial | Gantt + agent drawer; F72 beside Gantt; right-pane view chooser not found |
| UI-004 | The tab set is configurable per tenant (some tenants see DCMA Checks, others Health Checks; Alerts and Optimize appear only when enabled). | P1 | v1 | partial | `header.nav` groups / tabs, F37 plans |
| UI-005 | Toasts confirm long operations (“Rescheduling finished”, “Report shared! Your team has been notified.”). | P1 | MVP | done | U11 Activity centre jobs + toasts (w12) |

### 4. End-to-end pipeline (flowchart)

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| ENG-001 | Every stage reads and writes the same live schedule model. No stage works on an export. | P0 | MVP | done | one live project model across agent, Gantt, analysis |
| ENG-002 | Every stage that changes the schedule produces a change set (proposal). A person accepts or rejects it. Accepted change sets are named, undoable transactions. | P0 | MVP | done | agent proposals, Accept / Reject, undo (`state/history.js`) |
| ENG-003 | CPM reruns after every accepted change, and on every proposal preview. | P0 | MVP | done | CPM re-solve after Accept and on preview |
| ENG-004 | Every stage can be started three ways: by a button, by a chat request to the agent, or by a trigger (email in, schedule update, routine). | P1 | v1 | partial | button + chat; routines (F86) run from a button only, no host fires the email / schedule-update / cadence triggers |

### 5. Workspace, projects, schedules and scenarios

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| WS-001 | Multi-tenant workspaces, each on its own subdomain. Single-tenant VPC deployment is also possible (§30). | P0 | MVP | partial | tenants on the server (`server/`); no per-tenant subdomains |
| WS-002 | Workspace home with the sections listed in §5.1. Sections can be hidden per tenant. | P1 | v1 | partial | Projects tab (`src/projects/store.js`): projects x versions |
| WS-003 | Project page with the Schedules table and columns as in §5.1. Clones show as a tree under their source. | P0 | MVP | partial | F05 Versions tab is the project page: one row per schedule (name, file, data date, activities, state, Baseline, Editors, Last update), tags and clones (scenarios) as a tree under their source (`logic/schedulePage.js` scheduleRows); test:pl2-shell. The column list of §5.1 is not in the repo, so the exact set is not checked, and a version does not record which version it was cloned from |
| WS-004 | “Open ▾” opens the schedule. The caret offers open in new tab, clone, set baseline, rename, delete. | P1 | MVP | done | F05 Versions tab: Open plus a caret with open in new tab (view link), clone, set as baseline, rename, delete; an item that cannot run is greyed with its reason, delete asks first (`schedulePage.openMenu`, store saveVersion / patchCutoff / deleteCutoff); test:pl2-shell |
| WS-005 | Clone schedule creates a full copy with a parent link. Edits to the clone never touch the parent. | P0 | MVP | done | Save version clones forward; scenarios are clones |
| WS-006 | Set baseline: any schedule or tag can be the baseline of another. The Baseline column shows it. | P0 | MVP | partial | any stored version of any project can be the baseline of the open schedule (F05, `versions.withBaseline / baselineStatus`) and the Baseline column of the Schedules table names the baseline of every schedule (`schedulePage.baselineName`); test:pl2-shell. A tag cannot be a baseline yet (the comparison windows resolve a baseline by version) |
| WS-007 | Save as tag: freeze the current state with a name. Tags are listed under Saved Tags. | P1 | MVP | done | F05 Save as tag: the schedule on screen frozen under a name (who, when), listed as Saved tags under its schedule, Restore as one undoable edit, delete; empty, duplicate and over-long names refused (`schedulePage.saveTag / listTags / tagProject`, kept as a record of the version); test:pl2-shell |
| WS-008 | Derived schedules panel lists schedules produced from the selected one, with an Outdated flag when the source changed after production. | P2 | v1 | done | F80 Derived tab: scenarios forked from the selected schedule with an Outdated flag from the logic hash (`derived.js`); test-ws-pls + test-ws-pls-ui |
| WS-009 | Bookmarks save the full URL state with a name and can be shared. | P2 | v1 | done | F80 Bookmarks tab: name, open, copy link, delete (`viewState.js`, localStorage); test-ws-pls + test-ws-pls-ui |
| WS-010 | Every schedule records who edited it (“Editors”) and when (“Last Update”). | P0 | MVP | done | every edit, accept, undo, redo, save and import lands in the append-only audit trail with user and time (`state/history.js`, `projects/auditLog.js`); the Schedules table shows Editors and Last update per schedule from it (`schedulePage.editorsOf`, F05); test:pl2-shell. Server side: `server/audit.mjs`, F74 |

### 6. Import, export and integrations

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| IMP-001 | Import P6 XER with all tables needed for CPM, resources, codes, UDFs, calendars, WBS, relationships, constraints, expenses and risks. Keep unknown tables for round-trip. | P0 | MVP | partial | XER import done (`io/xer.js`, test:xer, test:pl-analysis for UDFs; expenses in `timecost/costs.js` xerCostRows). Export to P6 with the source file (`writeBackXER`) carries every source table the export does not write and re-points each key at the exported row: activity, project, WBS node (by path), resource, calendar, resource assignment, and UDFVALUE.fk_id by the table of its UDF type; a row whose key has no exported row (removed activity, another project, unused resource, WBS node without activities) is dropped, with the codes and values that hang on it; test:pl3-io (IMP-001), test:pl2-shell. Still open: P6 risks (RISKTYPE / PROJRISK / TASKRISK) are carried through the export but not read into the risk register; a table with an fk_id outside UDFVALUE is left out; the result was not loaded into P6 (not checkable in the repo) |
| IMP-002 | Import resource assignment quantities exactly as in TASKRSRC. Test with the PSPLIB j120 file used in the comparison video. | P0 | MVP | done | test:pl2-schedule (IMP-002) on `public/uploads/j12051_2.sm`, the j120 file of the comparison: one TASKRSRC row per demand, every quantity read back exactly, `target_qty_per_hr` = demand, `target_qty` = units x duration x 8 h, capacities kept; test:xer for real P6 files |
| IMP-003 | Export XER that P6 opens without errors. Round-trip test: import → export → import gives identical CPM dates, logic, codes, UDFs and resources. | P0 | MVP | partial | Round trip proven in CI without fixtures: test:pl2-schedule (IMP-003) `xer.roundTrip` on j12051_2 and the construction demo gives identical CPM start / finish / makespan, logic and resource assignments; test:pl3-io (IMP-003) adds activity codes (ACTVTYPE / ACTVCODE / TASKACTV, type and value per activity) and UDF values identical after import, export, import on the construction demo and a generated 60-activity project whose source file has its own id ranges, and the same for a version exported without its source file (`xerUdf.js` writes the codes and UDFs the import kept on the project). Only open part: "P6 opens it without errors" cannot be checked in the repo (no P6 here); it needs a manual load in P6 by the owner |
| IMP-004 | Import P6 XML and MSP XML/MPP. | P1 | v1 | partial | `p6xml.js`, `mspxml.js` (MSP XML); no .mpp |
| IMP-005 | OPC connector: pull schedule and risk register; push changes; inherit OPC permissions. | P1 | v1 | partial | `opc.js`: connector contract, permission mapping, push guard, synthetic stub flagged demo; test-ws-pls. No real OPC connector (needs a tenant and OAuth) |
| IMP-006 | Reschedule on import. Show a processing dialog and a “Rescheduling finished” toast. | P0 | MVP | done | the import runs as an activity-centre job (processing notice with the file name while it works, `state/io.js` importFile / wsJobs), re-solves the CPM of the imported schedule and then shows the toast "Rescheduling finished · N activities" (en + id) beside the import summary; test:pl2-shell (wiring and wording; the toast is not clicked in a browser) |
| IMP-007 | Open and edit 1,000,000 activities. Scroll at 60 fps on a modern laptop. CPM in a Web Worker. Lazy cell computation. | P1 | v1 | partial | CPM on 10,000 activities in well under 3 s and the grid renders a row window only (test:pl2-schedule NFR-001, GNT-017); F25 performance, `spiderDragPool` workers. 1,000,000 rows and 60 fps not verified (needs a browser trace) |
| INT-001 | Connectors: SharePoint, Egnyte, Slack, Teams, email (in and out), Excel/CSV, REST API. Each sync event is logged for audit. | P1 | v1 | partial | Excel / CSV import-export done; no SharePoint, Egnyte, Slack, Teams, email |
| INT-002 | Inbound email address per workspace (for example alert@…) that turns emails into alerts (§16). | P0 | v1 | partial | server/inbound.mjs webhook + inbox + src/alerts/inbound.js, alert+<org>@domain address; test-alerts-server.mjs. No real mail provider wired |
| INT-003 | Public REST API and webhooks for schedules, change sets, alerts and reports. | P2 | v2 | partial | API tokens (`013-api-tokens.sql`), `test:plan-api`, F30 hosted script API |

### 7. Schedule generation

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| GEN-001 | Generate a schedule from PDF, XER, Excel/CSV, template or plain text, through the agent chat (drag-and-drop or paperclip). | P0 | v1 | partial | plain text through the builder chat; XER, P6 XML, MSP XML, Excel and Spider files open through the importer (paperclip on the Agent tab, `io/readSchedule.js`), not through the builder. PDF is open: the repo has no PDF text reader, and adding one is a new dependency (owner decision) |
| GEN-002 | Confirm key parameters (scope, phasing, constraints, resources, outputs) before generating when the source is ambiguous. | P1 | v1 | done | builder asks up to six scope questions (skippable) |
| GEN-003 | Output is a proposal (“Edits — N changes”) applied only on Accept, as one transaction. | P0 | v1 | done | the builder result is a proposal headed "Edits — N changes" (`scheduleBuilder.changeCount`: activities, links, resources); generating writes nothing to the store, Accept (`openBuilt`) writes the whole schedule as one project or version, a result with problems is refused, Undo removes exactly what Accept added; test:pl2-shell + test:schedule-builder |
| GEN-004 | After generation, compare CPM dates to any dates in the source and list differences in the reply. | P1 | v1 | done | `scheduleBuilder.generate` compares the calculated dates with every start / finish date the source gave (`genSource.compareSourceDates`) and the preview lists the differences, largest first, or says the dates match (`differenceReply`, en + id); test:pl2-shell + test-ws-pls |
| GEN-005 | Generation applies constraints and resource rules (“constraint-aware builds”). | P1 | v1 | done | `scheduleBuilder.checkSpec`: an activity's date constraint becomes the engine constraint, a resource limit (`caps`) becomes the capacity and the dates are then the levelled ones (AIRL); an unreadable constraint and a demand above the limit are named problems that block Accept; the model prompt asks for both; test:pl2-shell |
| GEN-006 | Parametric template instantiation: fill a corporate template from project parameters. | P2 | v2 | partial | `genSource.instantiateTemplate`: parameters, formula durations, repeat; test-ws-pls. No template picker screen |
| GEN-007 | Generated activities carry a source reference (page/table of the PDF) in a note or UDF. | P2 | v1 | done | an activity's source (document, page, table) from the generator lands on the built activity as `srcRef` and a note line (`genSource.withSourceRef`, called by `scheduleBuilder.generate`) and is stored with the schedule; test:pl2-shell + test-ws-pls. No PDF reader yet (GEN-001), so the reference comes from the model or the spec |

### 8. Schedule view: activity grid and timeline Gantt chart

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| GNT-020 | An inserted fragnet shows as a group of new activities with a distinct fill and a “fragnet” tag, linked into the network with its tie-in links drawn in a distinct colour. | P1 | v1 | partial | F84: activities added since the reference are the fragnet group with their own fill and a fragnet tag; tie-in links (host to fragnet, fragnet to host) are told apart from inner links and listed in their own colour (`scheduleView.fragnetView`); test:pl2-schedule. Not drawn as link lines on the main Gantt |
| GNT-021 | After insertion, ghost bars show pre-insertion dates and the Change column shows the shift for every affected activity. | P0 | v1 | done | F84: every activity moved by the insertion shows a ghost bar at its pre-insertion dates and its shift in the Change column (`scheduleView.fragnetView.affected`); test:pl2-schedule (+18.0 wd case) |
| GNT-022 | The project finish milestone shows its shift (for example “+18 d”) and the critical path recolours. | P1 | v1 | done | F84: finish chip on the activity that ends the project (`+N d`, `finishShift`), bars recolour with the new critical path and newly critical ones are counted; also the F80 chip; test:pl2-schedule + test-ws-pls. The main Gantt recolours its critical path on every re-solve as before |
| GNT-001 | Grid + Gantt in one scroll. WBS tree with collapse. Columns configurable; defaults Name, ID, Start, End, Duration. | P0 | MVP | done | GanttTab: WBS tree, F09 column chooser |
| GNT-002 | Column header menu: sort asc/desc, remove sort, filter, hide. | P0 | MVP | done | F24 filters and sort, header sort |
| GNT-003 | Inline edit of duration, dates, name; edit triggers reschedule. | P0 | MVP | done | `state/ganttEdit.js`, F22, F26 |
| GNT-004 | Change column: start Δ / finish Δ vs baseline or parent in working days, one decimal. | P0 | MVP | done | F84 Schedule changes: Change column start / finish delta against the state before the last change or a scenario, working days of the activity's own calendar, one decimal, sign and arrow (`scheduleView.changeRows`, `fmtDelta`); test:pl2-schedule |
| GNT-005 | Changed rows: green status dot, bold changed values, old→new dates. | P0 | MVP | done | F84: green dot on a changed row, changed values bold, old → new dates and duration (`scheduleView.changeRows`); test:pl2-schedule (logic + server-rendered window) |
| GNT-006 | Ghost bars for prior or baseline position. Toggle on/off. | P0 | MVP | done | baseline layer (SPG-03) |
| GNT-007 | Milestone diamonds; critical milestones red. | P0 | MVP | done | milestones, critical colouring |
| GNT-008 | Data date line. | P0 | MVP | done | SPG-05: the line is drawn whenever the layer is on, at day 0 when the schedule has no status (`timescale.dataDateLine`, `ganttView.js`); test:pl2-schedule + test:gantt-layers |
| GNT-009 | Relationship lines; driving relationships red; toggle “Show all drivers”. | P0 | MVP | done | link arrows, driving links (SPG-13, SPG-14) |
| GNT-010 | Critical path highlighting using longest path with calendars (§28). | P0 | MVP | done | critical path with own calendars (`test:cpm-float-calendars`) |
| GNT-011 | Zoom −/+/fit and pan. | P0 | MVP | done | timescale zoom / fit (SPG-01) |
| GNT-012 | Floating KPI cards (Effort, Cost) that update after each reschedule. | P1 | MVP | done | F84 (a floating window over the Gantt): Effort (resource unit-days) and Cost cards with the change since the reference, recomputed from the open schedule on every reschedule (`scheduleView.kpiCards`); test:pl2-schedule. The KpiStrip stays as it is |
| GNT-013 | Detail tabs: General, Status, Resources, Predecessors, Successors, Trace Logic, Notebooks, Codes, UDFs, Tags, Expectations. | P1 | v1 | partial | U04 inspector, F53 Why? trace, F01 |
| GNT-014 | Search box searches activities, codes, resources and WBS. | P0 | MVP | done | F84 Search and views: one box over activities (id, name), activity codes, resources and WBS, each hit selects its activities (`scheduleView.searchSchedule`); test:pl2-schedule. F28 palette and F24 filter unchanged |
| GNT-015 | Left views: Activities, Resources, Roles, WBS, Codes, UDFs. | P1 | v1 | done | F84 Search and views: Activities, Resources, Roles (resource.role), WBS, Codes, UDFs (F49 user fields) as groups that select their activities (`scheduleView.leftView`); test:pl2-schedule. They are groupings in a window, not a second grid beside the Gantt |
| GNT-016 | Critical Path Comparison tab: list activities on the critical path of A, of B, of both, with added/removed markers. | P1 | v1 | done | F84 Critical path comparison tab: activities critical in A (reference), in B (open schedule) and in both, marked added / removed / both (`scheduleView.critCompare`); test:pl2-schedule |
| GNT-017 | Virtualised rendering to 1M rows (see IMP-007). | P1 | v1 | partial | `scheduleView.rowWindow` draws only the rows in view (proved at 1,000,000 rows, under 1 ms per frame) and the F84 grid uses it (5,000 rows, 30 in the DOM); test:pl2-schedule. The main Gantt and F09 table are not virtualised and no 1M-row schedule was opened |
| GNT-018 | Selecting a row selects the same activity in the right-pane view (TL chart) and vice versa. | P1 | v1 | done | one app selection (`api.select / api.selection`): the Gantt table and the F84 rows set and follow it, and the F72 time-location chart draws the selected activity as a thicker line and a click on a chart line selects that activity everywhere; test:pl2-shell (chart) + test:pl2-schedule (F84 rows). The click is not driven in a browser |
| GNT-019 | Keyboard: arrows move selection, Enter edits, Esc cancels, Ctrl+Z undo. | P2 | v1 | partial | `scheduleView.gridKey` (arrows move, Enter edits and commits, Esc cancels, Ctrl+Z undo) drives the F84 grid, F09 has its own arrow / Enter / Esc handling, Ctrl+Z is the app handler (`state/history.js`); reducer in test:pl2-schedule. Key presses in a browser not tested for F84 |

### 9. AI scheduling assistant (agent panel, “Loopy”)

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| AST-001 | Agent panel with threads, greeting, examples drawn from the open schedule, composer with # references and attachments. | P0 | MVP | done | AgentTab: presets, sessions, composer, # references |
| AST-002 | # picker searches activities, WBS and codes; selected items become chips passed to the agent as IDs. | P0 | MVP | done | `MentionInput.jsx`, `agent/mentions.js` |
| AST-003 | Live step trace with collapsible steps and run time (“Worked for Ns · k steps”). | P0 | MVP | done | `agent/steps.js` processing log, elapsed time |
| AST-004 | Edits come back as a proposal (“N Edits proposed”) with Accept / Reject. Nothing changes before Accept. | P0 | MVP | done | proposal card, Accept / Reject |
| AST-005 | On Accept the change set lands in a new scenario by default (named from the request) or in the current draft if the user chose so. | P0 | MVP | done | Accept creates a new scenario named from the request (`scenarioNameFrom`); "Into current draft" on the proposal card applies the same change set to the open scenario, which keeps its id, name, base and change baseline, or to the working plan when no scenario is open, with no new scenario (`agent/wording.js` `acceptInto`, `state/agentChat.js` `agentDecide(msgT, accept, draft)`, also after a large set streamed in); test:pl2-reports (AST-005) |
| AST-006 | Before/after tables for impacted activities and the project finish in the reply. | P1 | MVP | done | proposal before / after |
| AST-007 | AI Project Summary generated once per schedule and refreshed on demand; agents read it. | P1 | v1 | done | `agent/projectSummary.js` |
| AST-008 | Agent runs code in an isolated sandbox with a typed schedule API (§29). | P0 | v1 | done | `workspace/logic/skillSandbox.js` + `skillSandbox.worker.js` + `skillWorkerCore.js`: Web Worker, wall-clock budget, typed schedule API, code scan; test:pl-skills |
| AST-009 | Structured question cards (radio options, recommended option, Send). | P1 | v1 | done | `agent/agentCards.js` + `views/AgentCards.jsx` (radio options, recommended, Send locks the card); test:pl-skills |
| AST-010 | Key outputs list (edits, views, project sources, documents) with Open/Download. | P1 | v1 | done | `agent/keyOutputs.js` + `views/AgentCards.jsx` (edits, views, sources, documents; Open / Download); test:pl-skills |
| AST-011 | Thumbs up/down feedback stored with the thread. | P2 | MVP | done | `agentCards.js` `setFeedback` stored in the thread msgs, wired in `state/agentChat.js` `onAgentFeedback`; test:pl-skills |
| AST-012 | Thread auto-title; tags. | P2 | v1 | done | auto-title from the first request, 60 characters (`agent/sessions.js` `save`); tags: `parseTags` (lower case, no duplicates, 24 characters, 8 at most), `setTags`, kept by the next turn, a reload and a fork; the history search finds a thread by tag (with or without #); the open thread in the Agent history has the tags field, the other rows show their #tags (AgentTab.jsx, `agentSessionTags`); test:pl2-reports (AST-012), test:agent-sessions |
| AST-013 | Agent never invents data that is not in the schedule or sources; it asks instead (e.g. TL geometry). | P0 | MVP | partial | grounding rules + `guardProposal`; the live QSRA, fragnet and progress answers ask instead of assuming (risk not in the register, nothing to simulate, no delay or host activity, no status date, unknown activity refused; test:pl2-agent); not audited against every path |

### 10. Bulk edits, what-ifs and scenarios from a single prompt

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| BLK-001 | Target resolution supports name text, WBS hierarchy, activity codes and # chips, and combinations (“code X within WBS Y or Z”). | P0 | MVP | done | `agent.resolveEditIntent`: name text, WBS (several = one OR group), activity codes, resource and # chips, and "code X within WBS Y or Z"; test-pl2-optim |
| BLK-002 | The trace lists how many items matched each filter. If a filter matches zero, the agent stops and asks. | P0 | MVP | done | `matches` gives the count of every filter; a zero scope returns no proposal and the chat asks for a clearer scope (`agentChat.js`); test-pl2-optim |
| BLK-003 | Percent edits round to the schedule’s duration precision (one decimal day seen: 2.4, 1.6). | P1 | MVP | done | percent edits round to the schedule's precision, which on the SchedMate day grid is one whole working day (7.65 -> 8); test-pl2-optim. No fractional days: the grid has none |
| BLK-004 | Insert-between edits (“goes between A and B”) rewire logic: A → new → B, and remove A → B. | P0 | v1 | done | `parseStructural` / `applyStructural` mode between: A -> new -> B, A -> B removed, network solves; test-pl2-optim |
| BLK-005 | A what-if creates a scenario automatically; the user does not need to clone first. | P0 | MVP | done | Accept of a proposal appends the scenario (base = pre-edit schedule, creator agent), makes it active and saves it (`agentChat.js`); test-pl2-optim |
| BLK-006 | Large edit sets (hundreds) stream into the schedule live while running (“600 edits… show up live”). | P1 | v1 | done | `editStream.streamEdits`: chunked, cancellable, equals one `applyEdits`; test-ws-pls. The agent Accept of 100 edits or more (`agentChat.js` agentDecide, lazy `editStream.streamAccept`) shows the edits in the schedule chunk by chunk (50 a step, CPM re-solved each step) with a progress bar "Applying edits: n of total" and Cancel (schedule put back, proposal stays pending), then accepts the set once (one undo step, one scenario). test-pl2-wire (600 edits in six steps, last step = what Accept applies, Cancel) + scripts/test-pl2-wire-ui.mjs (bar, Cancel, live states, accepted). Not streamed: fix / structural proposals and Spider projects (accepted in one go as before) |
| BLK-007 | Every bulk edit is one transaction with one undo. | P0 | MVP | done | one Accept = one history entry |

### 11. Scenarios, replan, comparison and review

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| SCN-001 | Any number of scenarios per schedule, created by user or agent, each with parent, name, creator, data date. | P0 | MVP | partial | `state/scenarios.js`, `agentChat.js` entry and F80 carry id, name, parent, creator, data date; test-ws-pls (scenarioMeta). Capped at the last 10-50 per project (`backups` pref), not unlimited |
| SCN-002 | Scenario switcher in the breadcrumb. | P0 | MVP | done | the breadcrumb under the header (`quick/QuickStrip.jsx`) has a Scenario segment once the schedule has scenarios: its menu lists them (name, creator), picking one calls `restoreScenario` and the segment names the active one; F80 lists and switches too. scripts/test-pl2-wire-ui.mjs (menu, switch, label), scripts/test-ws-w3-ui.mjs (breadcrumb unchanged otherwise), test-ws-pls-ui. The list shows the newest 28; no entry to go back to the open schedule without a scenario (reopen the version) |
| SCN-003 | Agent can create several scenarios in one turn and post a comparison table (finish, delta days, cost if loaded). | P1 | v1 | done | the chat calls `optRun.promptScenarios` through `workspace/logic/chatWire.js` (loaded by `agentSend` only on a "Compare: A vs B; C" wording): one prompt saves one scenario per what-if (creator agent, parent, data date, parent copy for Review edits) and the reply carries the comparison table (finish, delta days, cost); a what-if that matches nothing is listed, the open schedule is unchanged. test-pl2-wire (node) + scripts/test-pl2-wire-ui.mjs (real chat, scenarios listed in F80); F80 shows the same table |
| SCN-004 | “Review edits ▾” lists every change in the scenario vs its parent, grouped by activity, with per-item accept/undo. | P1 | v1 | done | `scenarioOps.changeSet / groupByActivity / applyItems`: changes vs parent grouped by activity, per-item accept and undo; test-ws-pls (14 checks) + test-ws-pls-ui |
| SCN-005 | Merge: push an accepted scenario’s change set back into the parent (“push the chosen scenario back into the schedule workflow”). | P0 | v1 | done | `scenarioOps.applyItems` merge into the parent scenario or, via `api.commit`, the open schedule; F80 Accept / Merge all; test-ws-pls + test-ws-pls-ui. Merge into the open schedule is blocked while the scenario itself is on screen (message shown) |
| RPL-001 | Replan: after a change, the user can run Optimize on the scenario to re-sequence (§12). | P0 | v1 | done | F80 "Optimize as scenario" re-sequences the schedule on screen (a scenario once switched to) into a new scenario; a re-run replaces the old sequence; test-pl2-optim, test-pl2-optim-ui |
| CMP-001 | Compare any two schedules: activity table of date shifts, critical path diff, KPI diff (finish, cost, effort). | P1 | v1 | done | `optRun.compareTwo` on screen in F80 (`windows/F80Window.jsx`): two ticked scenarios, or the selected scenario and its parent, show the KPI diff (finish, cost, effort), the critical path diff (joined / left / critical in both) and the activity table of start / finish shifts. test-pl2-optim (maths), test-pl2-wire (wiring), scripts/test-pl2-wire-ui.mjs (the tables on screen) |
| CMP-002 | Change checks (assurance) show where changes happened between versions (§20). | P1 | v1 | done | `forensics/diff.js` `diffRevisions` names each change with category, old and new value; side-by-side shows the same count and the bars that moved; F84 Schedule changes; test-pl2-optim |

### 12. Scenario optimisation

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| OPT-001 | Optimize ▾ menu with runtime budget (seconds) and two modes: normal and strict. | P0 | v1 | partial | Search settings popover (budget); no normal / strict modes |
| OPT-002 | Live progress overlay: solutions tried, improvements found, best objective value, improvement sparkline; Cancel keeps best so far (anytime search). | P0 | v1 | done | `workspace/logic/optOverlay.js`, opened by `runOptimize` (lazy): overlay with solutions tried, improvements found, best value so far, improvement sparkline, and Cancel, which calls `completeSearch` and keeps the best plan (anytime search; the plan replays through `airl`). test-pl2-wire (numbers on the engine search, sparkline), scripts/test-pl2-wire-ui.mjs (overlay during a real search, Cancel after 60 of 200,000 candidates keeps a valid plan); test-pl2-optim (anytime property) |
| OPT-003 | Default objective: minimum makespan respecting logic, calendars and resource limits. | P0 | v1 | done | AIRL minimum makespan |
| OPT-004 | Objective builder: weighted sum of the terms in §12.4, with per-milestone penalty/bonus curves. | P1 | v1 | missing | F18 priority model deliberately not added (STATE.md); objective builder not built |
| OPT-005 | Decision levers in §12.3 configurable per schedule (which activities may change mode, which links are soft, which resources may scale). | P1 | v1 | done | F80 tab Optimiser levers edits the levers of the schedule (activities that may change mode, soft links, resources that may scale), kept on the project (`project.ext.OPT.levers`, saved with the version), unknown ids dropped by `optSoft.normalizeLevers`; Optimize as scenario passes them to `optimiseScenario` / `leverAnnealer`, which never touch a mode, a resource scale or a link outside them. test-pl2-optim, test-pl2-wire, scripts/test-pl2-wire-ui.mjs (edit, save, run: only the listed link is relaxed). Modes and scale amounts come from `ext.OPT.cfg`; no screen for those yet |
| OPT-006 | Constraints beyond P6: spatial exclusion (“no work on a span while an adjacent pier is worked”), resource-loaded LOE, equipment counts, access windows. | P1 | v2 | done | spatial exclusion kept by the optimised scenario (`optSoft.resolveExclusion` inside `optimiseScenario`), equipment counts (usage never passes a resource count), access windows (ARCL `timeWindows`, violations reported); test-pl2-optim. Exclusion groups have a screen: F80 Optimiser levers, one field (IDs by comma, groups by semicolon), kept on the schedule (`project.ext.OPT.exclusion`, `optSoft.normalizeExclusion`: unknown IDs and one-member groups dropped) and passed to Optimize as scenario; test-pl2-wire + scripts/test-pl2-wire-ui.mjs (two overlapping activities never overlap in the optimised scenario). Resource-loaded LOE: `optimiseScenario` levels against the capacity the loaded LOE leave free (`loeLoading.reserveLOE`, peak LOE demand held back for the whole plan), the scenario keeps the real capacity and the run report says what was held back; test:pl3-engine (plan + LOE demand within the capacity, hand-computed) |
| OPT-007 | Output is a scenario with a change set and an evaluation (cost breakdown table) for Accept. | P0 | v1 | done | `optRun.optimiseScenario` + F80 "Optimize as scenario": a scenario with its change set (review list), a cost breakdown table (before / after / change) and caveats; Accept / Merge all carries it into the open schedule; test-pl2-optim, test-pl2-optim-ui |
| OPT-008 | Optimised sequence is written as soft logic tagged with the run ID, so a re-run can find and replace it. | P1 | v1 | done | `optRun.levelledLinks` writes the levelled sequence as soft FS links tagged with the run id; the CPM of the scenario equals the levelled plan; a re-run replaces them, hard logic untouched; test-pl2-optim, test-pl2-optim-ui |
| OPT-009 | XER export of the optimised schedule keeps P6-readable logic (soft links export as ordinary relationships with a code marking them soft). | P1 | v1 | done | `optRun.markSoftXer`: soft links export as ordinary PR_FS TASKPRED rows with `SOFT <run>` in comments, the file reads back with every relationship; F80 "Export XER"; test-pl2-optim, test-pl2-optim-ui. The header Export menu writes the links without the marker |
| OPT-010 | Agent can start an optimisation from chat and report the result with caveats (“underconverged search… treat this as a first pass”). | P1 | v1 | done | chat "optimize" / "optimize for N iterations" starts the search and posts the result with its caveats ("Underconverged search ... Treat this as a first pass") through `optRun.chatOptimise` (lazy); test-pl2-optim |

### 13. Custom optimisers as agent skills (Viaduct optimiser)

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| SKL-001 | Skills are wiki pages with sections: When to use, Not for, What it decides, Scoring, Configuration, plus attached code. The agent reads the page before acting. | P0 | v1 | done | `workspace/logic/skills.js` (SECTIONS, validateSkill, agentReads, matchChat), F86 window; test:pl-skills |
| SKL-002 | Skill code runs in the sandbox with a wall-clock budget and must be anytime (returns best-so-far). | P0 | v1 | done | `skillSandbox.js` `runSkill` budget + anytime `ctx.report`; test:pl-skills |
| SKL-003 | A library of prebuilt engines (airl_optimize, sequence annealer) that skills import and configure. | P1 | v1 | done | `workspace/logic/skillEngines.js` (airlOptimize, sequenceAnnealer, ENGINES); test:pl-skills |
| SKL-004 | Skill config holds project structure (location codes, carriageways) and money (rates, penalties). No project facts hard-coded in engines. | P1 | v1 | done | `skills.js` `lintHardCoded` + config section; test:pl-skills |
| SKL-005 | Skill results are change sets with a cost breakdown and a “Reading the run — caveats” section. | P1 | v1 | done | `skillEngines.js` `priceSchedule`, `buildChangeSet`, `caveatsFor`; test:pl-skills |
| SKL-006 | Workspace and personal skill scopes (“Skills”, “My Skills”); capability audit page. | P2 | v1 | done | `skills.js` workspace / personal scopes, `capabilityAudit`; F86 Audit tab; test:pl-skills |

### 14. Critical path drag and diagnostics

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| DRG-001 | Compute drag for every activity and lag (set to zero, re-run CPM, measure finish shift), with fast methods for large schedules. | P1 | v1 | done | `computeDragTable`, Drag Lab, `parity/spiderDrag.js` |
| DRG-002 | Report a reason per value: not critical; parallel critical path; reverse critical path (negative); calendar effect (drag > duration). | P1 | v1 | done | Drag Lab reasons: reverse path, calendar drag |
| DRG-003 | Drag table download (CSV/XLSX) and a drag column in the grid. | P1 | v1 | done | F06 Float & drag review downloads the drag table as CSV and XLSX (`floatReview.dragTable`); drag column in the Gantt grid by default; test-pl2-optim, test-pl2-optim-ui |
| DRG-004 | Public in-browser drag tool (no upload) as a lead magnet. | P2 | v2 | missing | public no-upload drag page not built (marketing page, outside the app shell) |

### 15. Benchmarks and challenge problems

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| OPT-020 | Ship a benchmark harness: PSPLIB j30/j60/j120 sets plus the three challenge XERs, run nightly, report makespan/objective vs stored best. | P1 | v1 | partial | `scripts/bench-optim.mjs` (`npm run bench:optim`): 12 instances each of PSPLIB j30 / j60 / j120 plus j12051_2, fixed seed and evaluation count, makespan vs stored best (`bench-optim.best.json`); nightly in `.github/workflows/bench.yml`; test-pl2-optim. The three challenge XERs are slots `xer-challenge-a..c` outside the repo: not chosen yet, they skip |
| OPT-021 | Regression gate: an engine change that worsens any benchmark by more than 1% fails CI. | P1 | v1 | done | `bench-optim.mjs --gate` exits 1 when any benchmark is more than 1 % worse than its stored best or infeasible; `bench.yml` runs it on every engine change and nightly; test-pl2-optim |

### 16. Alerts and recommendations

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| ALR-001 | Store cost, days and start-days-change for baseline, alert scenario and every recommendation scenario as decimals. | P0 | v1 | done | app/src/alerts/store.js scoreAlert + metrics.js, unrounded; test:alerts |
| ALR-002 | Alert card shows deltas vs baseline; recommendation cards show deltas vs do-nothing. | P0 | v1 | done | app/src/alerts/metrics.js deltas + F76 window (app/src/workspace/windows/F76Window.jsx); test-alerts.mjs, test-alerts-window.mjs |
| ALR-003 | Delta chips: red ↑ when higher, green ↓ when lower, none when equal after rounding. | P0 | v1 | done | app/src/alerts/metrics.js chip; test-alerts.mjs |
| ALR-004 | Compute deltas from unrounded values; display integers for days and start-days-change and whole currency for cost. | P1 | v1 | done | app/src/alerts/metrics.js (round only in chip); test-alerts.mjs |
| ALR-010 | Each workspace has an inbound address (e.g. alert@…). Emails to it, or cc’d, become alerts on the schedule they refer to. | P0 | v1 | partial | server/inbound.mjs webhook + per-org address + inbox, src/alerts/inbound.js routing, F76 inbox tab; test-alerts-server.mjs. No real mail provider wired (webhook only) |
| ALR-011 | In-app alert composer “Describe the alert scenario…”. Source shows “created in app”. | P0 | v1 | done | F76 window (app/src/workspace/windows/F76Window.jsx) composer, source "created in app"; test-alerts-window.mjs |
| ALR-012 | The agent turns the text into a structured disruption spec (target activities, edit type, values) and stores it on the alert. The user can view and edit the spec. | P0 | v1 | done | app/src/alerts/disruption.js parseDisruption/editSpec + F76 spec editor; test-alerts.mjs, test-alerts-window.mjs |
| ALR-013 | The do-nothing scenario = baseline + disruption, rescheduled with no other change. | P0 | v1 | done | app/src/alerts/disruption.js applySpec + store.scoreAlert (do-nothing); test-alerts.mjs |
| ALR-014 | When an email does not map to any activity, the alert is created with status “needs input” and the agent asks a question. It never guesses targets. | P0 | v1 | done | app/src/alerts/store.js needs_input + answerAlert, never guesses; test-alerts.mjs, test-alerts-window.mjs |
| ALR-015 | Rule-based alerts: critical path changes, resource conflicts (over-allocation), milestone risk, custom constraint propagation (enterprise). | P1 | v2 | partial | app/src/alerts/rules.js critical path change, resource conflict, milestone risk, raiseRuleAlert; test-alerts.mjs. Custom constraint propagation (enterprise) not built |
| ALR-016 | Thresholds per project (e.g. milestone slip > n days) and role-based routing. | P1 | v2 | done | app/src/alerts/rules.js thresholds per project + routedTo roles; F76 rules tab; test-alerts.mjs, test-alerts-window.mjs |
| ALR-017 | Delivery: in-app, email, Slack, Microsoft Teams. Integrations also list SharePoint and Egnyte. | P1 | v2 | partial | app/src/alerts/notify.js in-app, email (pluggable mailer, memory mailer tested), Slack and Teams payload builders; test-alerts-server.mjs. No live Slack/Teams webhook calls, no SharePoint/Egnyte |
| ALR-018 | Acknowledgement tracking (who, when) and alert history with analytics of recurring issues. | P1 | v2 | done | app/src/alerts/store.js setStatus history (who, when), recurring(); F76 history + recurring; test-alerts.mjs |
| ALR-019 | Tab badge shows the count of open alerts (“Alerts 5”). | P1 | v1 | done | open count badge in the F76 window header (store.openCount) and on the left rail: the Risk slot, and the Alerts slot when the window is pinned (workspace/logic/rail.js `openAlerts`, `railBadges`); test-alerts.mjs, test-alerts-window.mjs, browser: scripts/test-pl2-overlay-ui.mjs (badge 1 after an alert, gone after Dismiss). The rail is entry-chunk code: about 0.3 KB of the single-file budget |
| ALR-020 | Duplicate detection: two alerts describing the same event (demo has “Piers 1, 2 No Access Nov 2025” and “No Pier 1 & 2 Nov 2025”) are flagged as possible duplicates. | P2 | v2 | done | app/src/alerts/store.js findDuplicates (demo pair flagged); F76 duplicate chip; test-alerts.mjs, test-alerts-window.mjs |
| REC-020 | Render the cost/days chart on the selected alert card with the marks above; axes auto-scale to include all points with padding. | P0 | v1 | done | app/src/alerts/chart.js chartModel auto-scale + F76 SVG chart; test-alerts.mjs, test-alerts-window.mjs |
| REC-021 | Hovering a dot highlights its card and vice versa. Clicking a dot selects that recommendation. | P1 | v1 | done | F76 hover and click link dot and card; browser test hovers the card (dot grows), hovers the dot (card outlined), clicks the dot (selection stays, Recommendation overlay enabled): scripts/test-pl2-overlay-ui.mjs. Two candidates with the same days and cost share one point; only the top dot takes the pointer |
| REC-022 | Points appear as their recommendation finishes computing. | P1 | v1 | done | app/src/alerts/recommend.js onUpdate per finished candidate drives chart points; test-alerts.mjs |
| REC-001 | For each alert, compute at least 10 candidate recovery scenarios from strategy presets plus blends. | P0 | v1 | done | app/src/alerts/recommend.js candidatePlan >= 10 from presets + blends; test-alerts.mjs |
| REC-002 | Each candidate runs as an async job; its card shows “Computing impact…” until done; failures show an error and Retry. | P0 | v1 | done | app/src/alerts/recommend.js runRecommendations async with onUpdate; F76 Computing / Retry states; test-alerts.mjs |
| REC-003 | User can add a recommendation by title; the agent turns it into a strategy and runs it. | P1 | v1 | done | app/src/alerts/recommend.js strategyFromTitle + F76 add-by-title; test-alerts.mjs |
| REC-004 | Recommendations recompute when the alert’s disruption spec or the baseline changes; old results are marked stale. | P1 | v1 | done | app/src/alerts/recommend.js isStale/markStale (fingerprint) + F76 stale marker; test-alerts.mjs, test-alerts-window.mjs |
| REC-005 | Each recommendation stores its full change set vs do-nothing so it can be opened, compared and accepted. | P0 | v1 | done | app/src/alerts/recommend.js stores edits vs do-nothing per candidate; test-alerts.mjs |
| REC-006 | Runtime budget per candidate is configurable; defaults keep total wait under about a minute for 400-activity schedules. | P1 | v1 | done | app/src/alerts/recommend.js budgetMs/iters option; test-alerts.mjs |
| REC-010 | Rank all candidates of an alert per criterion (1 = best). Ties share the better rank. | P0 | v1 | done | app/src/alerts/recommend.js rankAll, ties share better rank; test-alerts.mjs |
| REC-011 | Card shows “Tier n:” and the three best criterion ranks in ascending order. | P0 | v1 | done | app/src/alerts/recommend.js tierLine; F76 cards; test-alerts.mjs, test-alerts-window.mjs |
| REC-012 | Tier rule as above, configurable. | P1 | v1 | done | app/src/alerts/recommend.js tierOf; test-alerts.mjs |
| REC-013 | Names generated from ranks with the word map above; editable by the user. | P1 | v1 | done | app/src/alerts/recommend.js nameOf word map + F76 rename; test-alerts.mjs |
| REC-014 | Each card has a stable colour used by its chart dot. | P0 | v1 | done | app/src/alerts/recommend.js PALETTE stable colour per card; test-alerts-window.mjs |
| TLC-030 | Segmented control Baseline · Alert · Recommendation on the timeline. Recommendation disabled until one is selected. | P0 | v1 | done | F76 alert window: timeline (the Gantt's block timeline) with Baseline · Alert · Recommendation, Recommendation disabled until a computed recommendation is selected (alerts/overlay.js `overlayOptions`, windows/F76Timeline.jsx); test-alerts.mjs, test-alerts-window.mjs, browser: scripts/test-pl2-overlay-ui.mjs |
| TLC-031 | Switching overlays redraws blocks in place without resetting zoom/scroll. | P1 | v1 | done | one scroll box that is never remounted, one time horizon for the three overlays (`horizonOf`), zoom in the view state (`viewStep`); browser test switches Baseline, Alert, Recommendation and back with scroll and zoom unchanged and the blocks redrawn (scripts/test-pl2-overlay-ui.mjs); test-alerts.mjs. The chart width can change with the number of lanes |
| TLC-032 | While a scenario loads, show “Loading schedule” over the chart. | P1 | v1 | done | "Loading schedule" veil over the old blocks while the next overlay is placed (F76Timeline `OverlayChart`); test-alerts-window.mjs (render), scripts/test-pl2-overlay-ui.mjs (seen during a switch, gone after) |
| REC-030 | “Open” opens the recommendation’s scenario in the Schedule tab. | P0 | v1 | done | F76 Open loads the recommendation scenario (scenarioOf); test-alerts.mjs |
| REC-031 | “Open ▾” menu: Open, Open in new tab, Compare, Accept…, Copy as scenario. | P1 | v1 | done | F76 Open menu: Open, Open in new tab, Compare (opens F80), Accept…, Copy as scenario. Open in new tab saves the scenario and opens the share link (#tab=gantt&sc=..., state/viewUrl.js) in a second browser tab, the first tab keeps the live schedule; scripts/test-pl2-overlay-ui.mjs |
| REC-032 | Accept shows the change set (Review edits) and merges it into the live schedule as one undoable transaction; the alert becomes resolved and records which recommendation was accepted and by whom. | P0 | v1 | done | app/src/alerts/recommend.js planAccept + F76 Review edits dialog, one snapUndo, alert resolved with accepted recommendation; test-alerts.mjs |
| REC-033 | Accept is blocked if the live schedule changed since the recommendation was computed; the user must recompute first (stale guard). | P0 | v1 | done | app/src/alerts/recommend.js isStale blocks accept; test-alerts.mjs |
| REC-034 | Compare overlay on the timeline (two scenarios drawn at once) is not in any source. Build only if Enrico confirms (§32). | P2 | v2 | missing | no recommendation engine found |

### 17. Time-location chart (linear scheduling) and AI chart creation

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| TLC-001 | Render a time-location chart: time down, location across, bands grouped, mirrored time labels, legend by work type. | P0 | v1 | done | F72 |
| TLC-002 | Activities that span a location range draw as rectangles; moving activities with different start and end positions draw as sloped bars. | P0 | v1 | done | F72 sloped series (`ws.f72.slope`) |
| TLC-003 | The chart reads live CPM dates; any schedule edit redraws affected bars without export or prompt. | P0 | v1 | done | F72 draws from the plan on screen (`app.whyPlan()`); in a browser a duration edit through the normal commit redraws the blocks whose dates changed and only those, in the same chart, with no export and no prompt; scripts/test-pl2-tlchart-ui.mjs |
| TLC-004 | Agent skill “make TL chart”: derive bands and placements from UDFs, codes or names; show the mapping; list exclusions; save as a new chart; never overwrite. | P0 | v1 | done | chat skill: "make a TL chart [from chainage 0 to 1200 in 12 spans]" -> `chatWire.chatTlChart` over analysis/tlchart/derive.js: bands and placements from UDFs, codes or names, the mapping table and the exclusions with their reason in the reply, saved to the library as a NEW chart (a second request adds another, never overwrites); no position data = one question, no chart. test-pl2-wire + scripts/test-pl2-wire-ui.mjs (real chat); the F72 From schedule tab does the same (scripts/test-pl2-tlchart-ui.mjs) |
| TLC-005 | If no position data exists, the agent creates no chart and asks for the geometry. | P0 | v1 | done | analysis/tlchart/derive.js refuses without position data and asks for geometry; test:pl-analysis |
| TLC-006 | Chart Editor with Activities, Paths, Locations tabs; drag to edit; add decoupled activities. | P1 | v1 | partial | F72 window; editor tabs not matched |
| TLC-007 | Write-back option: physical start/end locations as UDFs through the normal change pipeline, so they export in the XER. | P1 | v1 | done | derive.js writeBackUdfs via api.commit, io/xerUdf.js exports them in the XER (test:pl-analysis, test:xer); in a browser the library button writes TL_START_LOC / TL_FINISH_LOC on the charted activities and one undo removes them; scripts/test-pl2-tlchart-ui.mjs |
| TLC-008 | Show all drivers on the chart (driving links between blocks). | P1 | v1 | done | F72 Driving links switch (saved on the chart, `ext.F72.drivers`): `workspace/logic/lob.js` draws one dotted link per driving relationship between charted blocks (drivers from `forensics/windows.js` drivingPreds on the CPM on screen; end points by FS / SS / FF / SF), non-driving relationships left out, links follow an edit and go into the SVG / PNG / PDF; scripts/test-pl2-overlay.mjs + scripts/test-pl2-tlchart-ui.mjs |
| TLC-009 | Reference lines / windows (e.g. scaffold occupation). | P2 | v1 | done | F72 Reference lines and windows section (`ext.F72.refs`: days from / to, locations from / to, caption): a period is a shaded window under the blocks, one day is a line, both with caption and in the exports; `lob.js` setupOf / lobScene; scripts/test-pl2-overlay.mjs + scripts/test-pl2-tlchart-ui.mjs |
| TLC-010 | Download chart (image/PDF) and embed it in agent reports. | P1 | v1 | partial | F72 downloads the chart on screen as SVG, PNG (1800 x 1120) and PDF (one landscape print page, `lob.js` lobPrintHtml through the print dialog); scripts/test-pl2-overlay.mjs + scripts/test-pl2-tlchart-ui.mjs (real files checked). The report of the chat skill "make TL chart" (key output: Open F72 / Download Markdown) embeds the chart as an SVG image drawn by the same `lobSvg` (test-pl2-wire, scripts/test-pl2-wire-ui.mjs). The report templates of the report builder have no chart block yet |
| TLC-011 | Chart library per workspace (Time-Location Charts tab). | P1 | v1 | done | chart library tab in F72 (F72Library.jsx), kept on the project (`project.ext.TLC`, saved with every version): in a browser save, a second save as a new chart, rename, delete, open in the chart tab; scripts/test-pl2-tlchart-ui.mjs + test:pl-analysis |

### 18. AI QSRA (quantitative schedule risk analysis)

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| RSK-001 | Risk register per schedule with the fields in §18.2.1, assignment to activities, and history. | P0 | v1 | done | `risk/register.js` (F26 register, 5x5 map) |
| RSK-002 | Agent creates and updates risks from documents; every created estimate carries its source reference; unknown estimates are flagged as questions. | P0 | v1 | partial | `identifyRisks` from schedule findings, not from documents |
| RSK-003 | Import the register from OPC with the schedule. | P1 | v1 | missing | needs the OPC connector, not available |
| RSK-004 | Optional cost loading from estimates so QSRA can report cost exposure. | P1 | v2 | partial | register has cost fields, `risk/exposure.js`; with time-dependent cost loaded per activity the agent answers the cost P-values of the run (test:pl2-agent 'RSK-004 / QSR-003'); loading the cost from estimates is the Risk screen's `pricedCost`, not tested here |
| QSR-001 | Monte Carlo engine: duration draws, risk occurrence, impact draws, full CPM per iteration, pre and post passes. | P0 | v1 | done | `risk/mc.js` full CPM per iteration (`cpmKernel.js`) |
| QSR-002 | Stop rule: register’s own convergence rule or a user iteration cap; show iterations, runtime and ± precision. | P0 | v1 | partial | iteration cap + seed; the agent's P-date answer shows iterations, runtime, ± precision (P80 drift over the last 20 % of iterations, `convergence`) and the run fingerprint (test:pl2-agent); no stop-on-convergence rule: a run always ends at the cap |
| QSR-003 | Subject selector (whole project or any milestone) and metric selector (finish date; cost when loaded). | P0 | v1 | partial | by question to the agent: subject = any activity or milestone named ("P80 finish of M060"), metric = finish, or cost when the run carries cost (P-values of the run's cost), else the answer says no cost is loaded (`analysisLive.js` `qsra`, test:pl2-agent); a selector on the Risk screen is not tested |
| QSR-004 | CDF chart with Deterministic, Pre P90, Post P90 markers; Density toggle; zoom; Chart/Grid toggle. | P0 | v1 | done | `risk/qsra.js` `cdfChart(pre, post, { zoom })`: markers Deterministic, Pre P90, Post P90 (engine values), density per bin, zoom full / P5 to P95 / tail, grid P10 to P90 with pre, post and the difference; F66Qsra.jsx draws it (Chart / Grid, Density, zoom); the post curve is the same run in post-mitigation mode from each risk's "% after mitigation" (F66 Risks tab, `mcSetup.js` `buildCfg`); test:pl2-reports, scripts/test-pl2-reports-ui.mjs (browser) |
| QSR-005 | P-dates (at least P50, P80, P90) and chance of meeting a target date. | P0 | v1 | done | `percentiles`, `probBy` |
| QSR-006 | Removal influence: counterfactual per risk, per group and “All Threats”, pre and post, in working days of P90 shift; bars stream in as each finishes (“0 of 14”). | P0 | v1 | partial | `risk/qsra.js` `removalSteps` yields one step per risk plus All Threats with done / total ("n of 3"), `removalInfluence` gives the P90 shift in working days, same seed same rows (test:pl-analysis); per-group rows, the post-mitigation set and the bars streaming on screen are not confirmed |
| QSR-007 | Hover a removal row to overlay its counterfactual curve. | P1 | v1 | done | F66Qsra.jsx removal rows with hover overlay of the counterfactual curve; analysis/risk/qsra.js; test:pl-analysis |
| QSR-008 | Grouping: none / by type. | P1 | v1 | done | `risk/qsra.js` `groupRemoval(rows, events, 'none' / 'type')`; the F66 Risks tab takes the type of a risk; F66Qsra.jsx removal table has the No grouping / By type switch with a header per type; test:pl2-reports, scripts/test-pl2-reports-ui.mjs (browser) |
| QSR-009 | Buffer handling: detect TRA/buffer activities and zero them for the run; record it in the run. | P0 | v1 | done | qsra.js detectBuffers/zeroBuffers, buffers listed in F66Qsra.jsx; test:pl-analysis |
| QSR-010 | Tail analysis: choose percentile (default P90), group tail runs by risk combination, report share and median days late. | P1 | v1 | done | qsra.js tailAnalysis, F66Qsra.jsx tail by risk combination; test:pl-analysis |
| QSR-011 | Shape detection: tight / fat-tailed / bimodal; bimodal reported as two outcomes with chances. | P1 | v2 | done | qsra.js detectShape/shapeText, F66Qsra.jsx; test:pl-analysis |
| QSR-012 | Agent can edit the register and run QSRA in one turn, then answer with the asked P-dates. | P0 | v1 | done | `agent/analysisLive.js` `qsra` + `registerEdit`: on an open project the agent applies the asked register edit as a what-if (probability, remove a risk; the stored register is not changed, by the agent rule), runs Monte Carlo in the turn through the worker pool and answers every asked P-level; the demo table answers only on the demo and says so; test:pl2-agent, scripts/test-pl2-agent-ui.mjs (browser) |
| QSR-013 | Agent report: what changed, impact on the decision, assumptions to check, follow-up actions; rerun and revise on change. | P1 | v1 | done | `agent/analysisLive.js` `qsraReport`: "report" in a QSRA question (routed when it names a P-level, probability or confidence) runs the simulation in the turn and answers What changed / Impact on the decision / Assumptions to check / Follow-up actions, every figure from the run (P80 against the deterministic finish, chance of the contract and LD date, ranges, risk figures, precision, most-critical activities); a register what-if reruns and the report states the change and P80 against the run the Risk screen holds; test:pl2-reports, scripts/test-pl2-reports-ui.mjs (browser). Earlier: `riskBrief` |
| QSR-014 | Store every run (inputs snapshot + outputs) for audit and comparison with the previous assessment. | P1 | v1 | partial | `risk/sensitivity.js` `resultsStore` keeps one row per mode (pre / post) on the version: stamp (iterations, seed, schedule and cost signature), confidence and criticality records; `risk/fingerprint.js` identifies a run; the agent compares with its earlier answer (`compareEarlier`). No inputs snapshot is stored and a new run replaces the earlier row |
| QSR-015 | Risk correlation is out of scope for v1 (sources promise it in a later post). | P2 | v2 | done | `risk/correlate.js` already exists |

### 20. Schedule assurance (health checks)

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| HCK-001 | DCMA 14-point checks with thresholds, pass/fail, counts and drill-down to activities. | P0 | MVP | done | `analysis/quality/dcma14.js` `runDcma14`: 14 numbered checks, each with threshold, pass / warn / fail, numerator and denominator, `drillRows` to the activities; the DCMA preset (`metrics.DCMA_MAP`, 14 codes) scores them as the active metric set. The 13-check list is the default "Validation tab" set, not a second scorer; test:pl2-schedule (HCK-001) + test:analysis-quality F06 |
| HCK-002 | Additional checks: open ends (incl. OPC definition), leads/negative lags, lags, hard constraints, high float, negative float, missing logic, out-of-sequence, loops. | P0 | MVP | done | F85 Health checks, Additional checks tab (`healthView.extraChecks`): open starts, open finishes, dangling starts / finishes (taken as the wider open-end definition: linked, but start driven by no FS / SS or finish driving no FS / FF), leads, lags, hard constraints, high float, negative float, missing logic, out-of-sequence, loops, each with count, result and activities; library metrics LG8 LG9 LG2 LG3 CN1 FL1 FL2 LG1 PR4 + `integrity.findLoops`; test:pl2-schedule |
| HCK-003 | Custom checks per tenant (rules in config or as agent skills). | P1 | v1 | partial | F85 Own checks tab: add / remove a check per organisation (validated by metrics.js, errors named by field), the checks join the active metric set and show as findings; test:pl2-schedule + test:pl-analysis. The library is kept in the browser (`airl.checks.tenant.v1`), not on the server per tenant, and the organisation is not yet taken from the signed-in account |
| HCK-004 | Progress checks vs baseline; change checks between versions. | P1 | v1 | done | F85 Progress and change tab: progress against the baseline (missed tasks, BEI, invalid dates, out of sequence, baseline coverage, finish variance, slipped finishes; says "no baseline" instead of passing) and change against another version of the project (added, deleted, duration, logic, constraint, resource, red flags from `forensics/diff.js`); `healthView.progressChecks`, `changeChecks`; test:pl2-schedule |
| HCK-005 | Findings grouped by severity; each links to rows in the grid. | P0 | MVP | done | F85 Findings tab: the findings of the active metric set (version set, else Validation tab, plus own checks) grouped fail / warning / pass / not scored, heaviest first; each finding lists its activities, a click selects the row in the grid, Show in Gantt opens it (`healthView.severityGroups`); test:pl2-schedule |
| HCK-006 | Agentic review: the agent explains each flag (expected vs real problem) and proposes fixes as change sets. | P1 | v1 | partial | F85 Review tab over customChecks.js reviewFlags: verdict expected or real, reason, fix, the change set applied through the normal commit (undo), verified by re-run; rule-based, not model-written; test:pl2-schedule (window) + test:pl-analysis |
| HCK-007 | Assurance report export (PDF/DOCX) using a tenant template; share with notification. | P1 | v1 | partial | F85 exports the findings of the active set as Word (.docx) and PDF (print) through `reportFormats.build` (`healthView.assuranceReport`); test:pl2-schedule. No tenant template for this report and no share with notification (needs the mail service) |
| HCK-008 | “Checks” button on the project page runs checks across all schedules. | P2 | v1 | done | Checks button on the project page (F05 Versions tab) opens F85 All versions and runs the active set on every schedule of the project at once (customChecks.js runChecksAll, one row per version, errors as rows, lowest named); test:pl2-shell (button and auto-run wiring) + test:pl2-schedule + test:pl-analysis. The browser click is not tested |

### 21. Time impact assessment (TIA)

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| TIA-001 | Disruption intake: date, description, attachments; agent drafts a fragnet. | P0 | v1 | done | the agent drafts a one-activity fragnet from a sentence (description, delay, host activity, date), validates it (`validateFragnet`) and reports the impact on the open project, or uses a saved TIA event the question names; it asks when the delay or the host is missing (`analysisLive.js` `draftFragnet` / `fragnetAnswer`; test:pl2-agent, scripts/test-pl2-agent-ui.mjs). "Save fragnet: ..." stores the draft as the next free delay event (EV-nn) of the TIA library of the open version, for a role that can edit; a refused save is said. Attachments: the TIA event editor adds, lists and removes files on the event (`tia.js` `attachmentOf`: name, size, type, content up to 200 kB, a larger file by name only), stored with the event (test:pl3-tia; the file field itself is checked by source, not in a browser) |
| TIA-002 | Fragnets library: create, edit, reuse fragnets; each has activities, durations, internal logic and tie-in links. | P1 | v1 | done | F48 Fragnets & reference books |
| TIA-003 | Insert fragnet into a clone of the chosen update (status at the event date), reschedule, keep the original untouched. | P0 | v1 | done | `tia.js` works on a clone; source unchanged |
| TIA-004 | Impact outputs: completion date shift, float consumption per affected path, critical path before/after (§8.8 visuals). | P0 | v1 | partial | agent fragnet answer: completion shift and milestone shifts in working days, float used per affected activity (before → after), critical activity count before / after and the activities that became critical (test:pl2-agent); per activity, not grouped per path; no §8.8 visual from the agent (F84 fragnet view is separate) |
| TIA-005 | EOT entitlement figure with method stated (e.g. prospective TIA) and assumptions listed. | P1 | v1 | done | agent fragnet answer states the entitlement in working days, the method (prospective TIA, MIP 3.6/3.7) and the assumptions to check (fragnet as stated, liability not assessed, concurrent delay not netted, no mitigation) (`analysisLive.js` `fragnetAnswer`, test:pl2-agent); `forensics/eot.js` keeps the register |
| TIA-006 | Recovery: run optimisation on the impacted schedule and list where time can be recovered. | P1 | v1 | partial | analysis/forensics/recovery.js recoveryPlan (cuts driving work with re-solves, not the optimiser); the agent's fragnet answer lists the cuts and what stays unrecovered (test:pl2-agent); no screen; test:pl-analysis |
| TIA-007 | Supporting narrative and exhibits exported as a TIA pack. | P1 | v1 | done | `forensics/tia.js` `tiaPackHtml`: method note, narrative (`tiaNarrative`, one statement per event from the run), exhibits (days per window, completion before / after); exported by the TIA screen; test:pl2-reports (TIA-007) |

### 22. Admin automation and progress updates

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| PRG-001 | Progress parser for pasted tables, Excel/CSV and free text; the agent sets the status date and maps rows to activities. | P0 | v1 | done | `agent/analysisLive.js` `parseProgress`: pasted table (tab as copied from Excel, pipes, semicolons, commas; header mapped), CSV (`pulls.js` `parseProgressCsv`) and free text ("A1190 75%", "started 14/10/2024", "3 days remaining", by ID in any case or by full name); the agent sets the status date (stated, else latest reported date, else the data date; asks when none) and refuses rows that name no activity; test:pl2-agent, scripts/test-pl2-agent-ui.mjs; an .xlsx file is read by pasting its cells |
| PRG-002 | Deterministic statusing operation with the three rules; per-field provenance (user / inferred / import). | P0 | v1 | done | analysis/progress/status.js statusUpdate (three rules, per-field provenance); test:pl-analysis |
| PRG-003 | Modes Full, Auto, Partial as defined; Partial keeps per-activity data dates. | P0 | v1 | done | status.js modes full, auto, partial; test:pl-analysis |
| PRG-004 | Full mode lists “should have started, no update” before commit. | P0 | v1 | done | status.js full mode lists should-have-started and not updated; test:pl-analysis |
| PRG-005 | Conflicting rows are refused and listed; nothing is silently overwritten. | P0 | v1 | done | status.js conflicting rows refused and listed; test:pl-analysis |
| PRG-006 | Preview as diff; commit as one named transaction; undo as a unit; re-running converges (idempotent). | P0 | v1 | done | preview as diff: the agent's progress answer lists `statusUpdate`'s changes field by field with the finish before / after and commits nothing (test:pl2-agent); "commit progress ..." applies the same update through the one commit path (`wsCommit`) as ONE step of the F31 undo list named "Progress as of dd/mm/yyyy" (`agent/analysisLive.js` `progressLive`); "undo the progress update" takes it back as a unit, and only when it is the newest step; a re-run converges with no second step ("Nothing to commit"); a viewer cannot commit (test:pl3-tia, real `wsCommit` and undo timeline) |
| ADM-001 | Scheduled progress pulls from P6, OPC, SharePoint, CSV, API on a cadence. | P1 | v2 | partial | analysis/progress/pulls.js cadence, CSV adapter, preview-only runPull; P6, OPC, SharePoint and API connectors not built; test:pl-analysis |
| ADM-002 | Bulk updates of constraints and logic checks by prompt (see §10). | P0 | v1 | done | constraints by prompt: `agent/agent.js` `parseConstraintIntent` (start / finish no earlier / later than, must start / finish on, as late as possible, or the P6 code, on a grid day; "remove the constraints from ...") becomes one proposal with a before / after row per activity of the scope, Accept writes the engine constraint (`a.cstr`) and the CPM holds it; logic checks by prompt: the chat answers "Run the logic checks" from Assurance · Logic guards (`analysisTools.js` key `guards`, test:agent); bulk edits of durations, lags and crews by prompt; Bulk editing F26. Proof: test:pl2-reports (ADM-002), test:agent. Calendar dates in the prompt are not read (grid day only) |

### 23. Agentic reporting

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| RPT-001 | Report templates per audience (PMO, client, board, custom) with sections and rules set by the team. | P0 | v1 | done | F47 Audience tab (`windows/F47Audience.jsx`, `analysis/reports/audience.js`): starters for PMO, client, board; the team saves its own (custom too) with sections in order and rules (statements per section, hide what has not run, drivers rows), kept on the project; test:pl2-reports (RPT-001), `scripts/test-pl2-reports-ui.mjs` |
| RPT-002 | Decision-first structure: what moved, what caused it, what decision is needed, with a basis (source link) for every material statement. | P0 | v1 | done | `audience.js` `decisionFirst` (moved / caused / decision from compare, slip attribution, risk run, DCMA), `uncited` empty for every audience, `basisTarget` + Source button per statement; test:pl2-reports (RPT-002), `scripts/test-pl2-reports-ui.mjs` |
| RPT-003 | Visuals embedded from live views (Gantt snapshot, TL chart, QSRA chart, KPI tables). | P1 | v1 | done | `audience.js` `visuals`: Gantt snapshot (`printModel.js`), TL chart (`lob.js`), QSRA chart (`reports/charts.js`), KPI table, each drawn by the live view's own module and cited; on screen and in the printed report; test:pl2-reports (RPT-003) |
| RPT-004 | Review, approve, distribute (email, Slack, Teams, SharePoint); fixed-cadence distribution. | P1 | v1 | partial | analysis/reports/distribution.js review, approval, cadence, distribute with injected senders; no Slack, Teams or SharePoint sender exists, so none is faked; test:pl-analysis |
| RPT-005 | Export PDF and DOCX. | P0 | v1 | done | F47 formats md / csv / xlsx / docx / pdf; `server/pdf.mjs` |
| RPT-006 | Decision tracker: pending decisions with first-visible, informed and approved dates, age and an estimated cost of waiting. | P2 | v2 | done | Decision tracker on the F47 Audience tab over `distribution.js` `trackDecisions` (store: `audience.js` `saveDecision`): first visible, informed, approved, age, cost of waiting = the planner's cost per day x age, shown as an estimate (no figure, no estimate); test:pl2-reports (RPT-006), test:pl-analysis, `scripts/test-pl2-reports-ui.mjs` |

### 24. Knowledge base and wiki

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| KB-001 | Workspace wiki with pages, comments, history, tree, personal space; agent instructions and skills are wiki pages. | P0 | v1 | done | `workspace/logic/wiki.js` pages, tree, history, comments, personal space; F87 window; test:pl-skills |
| KB-002 | Ingest documents (SharePoint, uploads, meeting minutes, schedules) into facts with citations (document, revision, location; meeting and timestamp). | P1 | v1 | partial | `wiki.js` ingest of uploaded text into cited facts (document, revision, line); "Label: value" lines only, no SharePoint / mail connectors; test:pl-skills |
| KB-003 | Conflict handling: keep all versions, label each, attach the settling question; never auto-pick. | P0 | v1 | done | `wiki.js` conflicts keep every version, label, settling question, never auto-pick; test:pl-skills |
| KB-004 | Errata index for corrected typos, searchable by the wrong string. | P2 | v2 | done | `wiki.js` errata index searchable by the wrong string; test:pl-skills |
| KB-005 | Agent answers cite knowledge base sources; when sources conflict, the agent asks. | P0 | v1 | done | `agent/kbChat.js` `kbReply` (hook in `state/agentChat.js`): the answer cites document, revision and line; conflicting sources give a question card with every version, never a pick; a settled conflict answers with the decision; test:pl-skills ('agent answer cites document, revision and line', 'conflicting sources: the agent asks', 'chat: conflicting sources reply with a question card'). Answers come only from facts the user ingested |
| KB-006 | Link specifications to activities. | P2 | v2 | done | `wiki.js` specs links to activities; F87 Specs tab; test:pl-skills |

### 25. Whole-team collaboration

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| COL-001 | Real-time multi-user editing of one schedule with presence and conflict resolution. | P1 | v1 | partial | `server/collab.mjs` presence (heartbeat, who is on a schedule) and `mergeEdits` (disjoint fields merge, same field with two values is a listed conflict); `test:server-collab`. Conflict detection on save: `PUT records` with `base` (the `updatedAt` read) answers 409 with the current record instead of overwriting (`server/records.mjs`), proven with two editors over HTTP in `test:pl2-collab`. Open: no live transport, and the editor does not send `base` yet (a write without it stays last-write-wins) |
| COL-002 | Roles: viewer, editor, approver; scoped to project, package (WBS) or user group. | P0 | MVP | partial | server roles; F74 access rights (`workspace/logic/access.js`): roles viewer / approver / planner (editor) / admin, `canApprove`, grants per WBS package and field group, user groups (`setGroup`, a grant to `g:<name>` reaches its members, a personal grant wins), the organisation kept per project; package, project and group scope proven in `test:pl2-collab`. Open: F74 has no group editor, the approval screens do not call `canApprove`, server roles stay owner / editor / viewer |
| COL-003 | Change history (“Changes”): every transaction with user, time, source (user/agent/import/alert), and undo where safe. | P0 | MVP | done | F31 logbook, `server/audit.mjs`; every undo step carries user, time and source (edit = user, accept = agent, import, alert from F76, calc), is a row of the append-only audit log, and undo / undo-to / redo restore the schedule: `test:pl2-collab`, `test:ws-c08` |
| COL-004 | Access requests workflow. | P2 | v1 | partial | `server/collab.mjs` access requests (ask, owner lists, approve with a lower role or refuse, decided once), migration 015; `test:server-collab`. No screen yet |
| COL-005 | Sharing: private links, publishable read-only views, PDF export, shareable bookmarks. | P1 | v1 | partial | F65 Publish |
| COL-006 | Comments on activities and agent threads. | P2 | v1 | partial | `server/collab.mjs` comments on schedule / activity / thread, replies, @mentions, activity feed merged with the audit trail, delete by author or owner; `test:server-collab`. No screen yet; agent-thread comments use target `thread:<id>` but nothing posts them |
| SHR-001 | “Share” button in the schedule header opens the sharing dialog. | P0 | MVP | done | Share button in the header beside Export (both header layouts) opens the sharing dialog F65 Publish; test:pl2-shell |

### 26. Delivery models, managed service and enterprise

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| ADM-010 | Operator role for PlanLab staff with audited access to customer workspaces (managed service). | P1 | v1 | done | server/operator.mjs POST /api/ops/orgs/:org/read, operator only, reason required, logged to the customer audit trail; test:server-operator |
| ADM-011 | Hosted re-runnable workflows (saved optimiser + inputs) with a “re-run” button. | P1 | v1 | partial | F71 script library; `POST /api/orgs/:org/workflows/:id/run` (`server/scripts.mjs`) re-runs a saved script with its saved inputs (record `setting/workflow.<id>`), same result on every re-run, caller's role and tenant checks unchanged, audited: `test:pl2-collab`, route listed in `test:ws-c11`. Open: no button calls it yet (the F71 Run button runs in the browser session) |
| ADM-012 | Single-tenant deployments and region choice (§30). | P1 | v2 | partial | deploy kit, Docker; no region choice |

### 27. Skill lab (custom AI coworker skills)

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| SKL-010 | Skill = wiki page (instructions) + optional code + config + trigger (chat, schedule event, email, cadence). | P0 | v1 | done | `skills.js` `createSkill` + `matchTrigger` (chat, event, cadence); test:pl-skills |
| SKL-011 | Skills can be shared across projects and versioned; runs are logged. | P1 | v1 | done | `skills.js` `shareSkill`, `saveSkillVersion`, `logRun`; test:pl-skills |
| SKL-012 | Agent-proposed skills need human approval before they are saved. | P1 | v1 | done | `skills.js` agent-authored skills pending until `approveSkill`; test:pl-skills |

### 28. Data model and engine

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| ENG-010 | Forward/backward pass with FS/SS/FF/SF, lags, constraints, multiple calendars (per activity and per lag), working-time precision to the hour. | P0 | MVP | done | Spider / P6 minute CPM (`timeCpm.js`), day grid |
| ENG-011 | Always reschedule after every change; never leave the model inconsistent. | P0 | MVP | done | re-solve on every edit |
| ENG-012 | Run in a Web Worker (client) and as a service (server/sandbox) with identical results. | P0 | MVP | partial | the optimiser restart runs in a Web Worker (`optRun.worker.js`) and gives the results of the main thread, order by order (test-pl2-optim, node worker_threads on the same module); MC and drag pools. No CPM Web Worker and no server engine endpoint |
| ENG-013 | P6-compatible results on imported XERs (same dates under the same settings). | P0 | MVP | partial | `test:parity`; 46 in-progress field mismatches open (STATE.md) |
| ENG-014 | Longest-path critical path that handles multiple calendars; total float in working days. | P0 | MVP | done | `test:cpm-float-calendars` |
| ENG-015 | Drag including negative drag (reverse critical paths) and calendar-induced drag > duration (§14). | P1 | v1 | done | drag fig1 invariants |
| ENG-016 | Un-interruptible activities (cannot be split across a holiday) via the shadow-calendar milestone pattern or a native “no split” flag. | P2 | v1 | done | native flag `a.intr.continuous` (the F69 "continuous work" box) in `engine.js`: the CPM forward and backward pass, ALAP and the AIRL levelling keep the activity's working days in a row, never around a weekend or a holiday (hand-computed dates and float in test:pl3-engine). Longer than every working run, or pinned by a mandatory date: scheduled as before. Monte Carlo falls back to `solveCPM` for it (`cpmKernel.kernelBlocker`); the Spider minute CPM keeps it inside one working interval (`fitContinuous`, test:ws-c02). The ARCL domain placement (time windows, setup times) does not read the flag |
| ENG-017 | Resource-loaded level-of-effort activities. | P2 | v2 | partial | `workspace/logic/loeLoading.js`: `loeLoading` adds LOE demand to the histogram and the overload check (test:pl-skills); `levelAroundLOE` levels with room for it (capacity minus the peak LOE demand, held for the whole plan; usage and overloads then include the LOE) and F80 Optimize as scenario does the same (`optRun.optimiseScenario`); test:pl3-engine. The header Level / Optimize buttons and the re-level after an edit still call `airl` on the full capacity (`engine.js` books nothing for an LOE, by design); the hold is for the whole plan, not per day of the LOE span |
| ENG-020 | AIRL serial schedule generator from a priority order, with calendars and resource limits. | P0 | v1 | done | `airl()` |
| ENG-021 | Simulated annealing over topological orders plus mode and lever moves, with wall-clock budget. | P0 | v1 | done | `optRun.leverAnnealer`: simulated annealing over orders (`sequenceAnnealer`) plus mode, resource-scale and soft-link moves, wall-clock deadline, seeded, anytime; result replays through `airl`; test-pl2-optim |
| ENG-022 | Pluggable objective and constraint modules (spatial exclusion, equipment counts, access windows). | P1 | v1 | done | objective is a module of the search (time / cost, priced config in the annealer); constraint modules without touching the placement core: ARCL `timeWindows` / skills / setup, spatial exclusion (`optSoft`), equipment counts; no module = AIRL verbatim; test-pl2-optim, test:arcl |
| ENG-023 | Parallel restarts on multiple cores; deterministic seed for reproducibility. | P1 | v1 | done | `optRun.parallelRestarts`: one seeded restart per worker, best wins (ties to the lowest seed), same pick for 1 or 4 workers and for the main thread; test-pl2-optim |

### 29. Agent tab: autoresearch loop and agent experience (AX)

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| AGT-001 | Typed schedule API in the sandbox (read, query, propose, commit) used by all agent code. | P0 | v1 | partial | skills sandbox `SCHEDULE_API`: typed read / cpm / airl / propose / commit, read and cpm equal the engine (test:pl-skills 'typed schedule API'); F30 headless API, F35 command registry. The chat agent's own code (`agent.js`, `analysisTools.js`) does not go through it |
| AGT-002 | Tier enforcement T0–T3 on every tool. | P0 | v1 | partial | `workspace/logic/routines.js` `TOOL_TIER` / `tierOf`: T0-T3 per routine tool, an unknown tool counts as T3, a tool above the routine's boundary is blocked with a confirm card (test:pl-skills 'tiers T0-T3', 'a T3 tool ... is blocked'); F35 policy. Tiers cover routine tools, not every chat-agent tool |
| AGT-003 | Modes Ask / Plan / Agent. | P1 | v1 | partial | no Ask / Plan / Agent switch: the composer picks the provider only. Today every edit is a proposal the planner accepts (what Plan means) and a question is answered directly (what Ask means). An Agent mode that applies without Accept removes the review step: owner decision; it needs the composer and the chat pipeline (entry chunk) |
| AGT-004 | Background runs tray and notifications. | P1 | v1 | done | U11 activity centre (`workspace/logic/activity.js`, `shell/ActivityList.jsx`): running jobs with progress and Cancel, notifications with the pending agent proposal, bell badge; test:pl2-reports (AGT-004), test:ws-w2 |
| AGT-005 | Routines (cadence, trigger, approval boundary). | P1 | v2 | done | `workspace/logic/routines.js` cadence, trigger, tiers, confirm card above `maxTier`; test:pl-skills |
| AGT-010 | Every number in an agent reply links to the engine value it came from. | P1 | v1 | partial | analysis answers carry a meta line and a source chip (module, version, data date, parity); the live QSRA answer adds iterations, seed and the run fingerprint; activity IDs in an answer are chips that open the Gantt. Not every number is a link |
| AGT-020 | Overnight optimisation research loop (autoresearch pattern) with experiment ledger. | P2 | v2 | done | `workspace/logic/researchLoop.js` `runResearch` one lever per experiment, ledger, proposal only; test:pl-skills |
| AGT-021 | Hard checks gate “keep” in the loop: DCMA thresholds, no loops, no new open ends, no constraint violations. | P2 | v2 | done | `researchLoop.js` `hardChecks` gate keep (loops, open ends, violations, DCMA); test:pl-skills |

### 30. Non-functional requirements and security

| ID | Requirement | Pri | Phase | Status | Evidence / gap |
|---|---|---|---|---|---|
| SEC-001 | Encryption at rest (AES-256) and in transit (TLS 1.3). | P0 | MVP | partial | TLS at Caddy (deploy kit); at-rest not confirmed |
| SEC-002 | SSO (Entra ID first, then SAML/OIDC); RBAC (§25). | P0 | v1 | partial | `server/sso.mjs` OIDC per organisation (discovery, PKCE S256, RS256 id_token against JWKS, issuer / audience / nonce / expiry, verified e-mail, domain allow-list, single-use state); `test:server-collab` with a fake IdP. Entra ID works as OIDC. No SAML, no sign-in button in the UI |
| SEC-003 | Audit log of every user, agent and system action; exportable. | P0 | MVP | done | `server/audit.mjs` append-only |
| SEC-004 | Tenant isolation; customer data never used to train shared models; LLM calls via providers with no-retention terms (Bedrock, Vertex). | P0 | MVP | partial | tenant isolation done; keys server-side; provider terms are the operator's choice |
| SEC-005 | Data residency EU/UK/US; single-tenant VPC option. | P1 | v2 | missing | none found |
| SEC-006 | Backups with point-in-time recovery; multi-AZ. | P0 | MVP | partial | `server/backup.mjs`, `docs/ops/restore.md`; no PITR |
| SEC-007 | Agent sandbox: no network egress except allow-listed APIs; per-run CPU/time limits; no access to other tenants. | P0 | v1 | partial | `server/sandbox.mjs` + `sandboxRunner.mjs`: child under `node --permission` with empty env, heap cap, hard wall-clock kill, vm context with only the tenant-bound `api` and allow-listed https `fetchText`; `test:sandbox`. Node 24 does not block raw sockets for code that escapes the vm (Node 25+ does; or drop egress at the container). Not yet wired to the agent |
| SEC-008 | Prompt-injection defence for inbound email alerts: email text is data; it can only create an alert and a proposed disruption, never apply changes. | P0 | v1 | done | `server/inbound.mjs` route cleans every mail through `server/inboundAlert.mjs` `emailToAlertDraft` and only stores it in `alert_inbox`: the text is data, a draft is `proposed` or `needs input`, frozen, without an edit field, injected instructions flagged, nothing applied; `test:inbound-alert` + `test:alerts` (test-alerts-server "SEC-008 mail is stored cleaned, an injection attempt is flagged") |
| SEC-009 | ISO 27001 and Cyber Essentials Plus readiness; SOC 2 Type II audit. | P1 | v2 | missing | none found |
| NFR-001 | Open and scroll a 1,000,000-activity schedule; typical (≤10k) schedules open in under 3 s. | P1 | v1 | partial | test:pl2-schedule (NFR-001): CPM on a 10,000-activity stress project under 3 s (measured about 60 ms), grid renders a row window. Open-in-browser time and the 1,000,000-activity schedule not verified |
| NFR-002 | Reschedule a 400-activity schedule in under 1 s; the 408-row viaduct reschedule in the video took about 4 s end to end, which is our upper bound. | P0 | MVP | done | test:pl2-schedule (NFR-002): CPM reschedule of a 400-activity and a 408-activity project (`risk/benchmark.js` `stressProject`) each under 1 s |
| NFR-003 | UI never blocks during CPM, optimisation or QSRA (workers/background jobs). | P0 | MVP | partial | MC and drag in workers; CPM on the UI thread |
| NFR-004 | QSRA: 1,000 iterations on a 400-activity schedule in under 5 s (PlanLab shows 850 iterations in 2.0 s on a 6-activity demo; that is not a target). | P1 | v1 | done | test:pl2-schedule (NFR-004): `risk/benchmark.js` `timeRun` 1,000 iterations on 400 activities under 5 s (measured about 0.1 s on the typed-array kernel) |
| NFR-005 | Optimisation is anytime; cancel returns best-so-far within 1 s. | P0 | v1 | done | search runs in 45 ms slices (`state/schedule.js`), the overlay Cancel calls `completeSearch` which keeps the best order; on j12051_2 the best never gets worse, Cancel hands over a feasible best-so-far plan in under 1 s, and `airl_optimize`, `sequence_annealer`, `lever_annealer` return their best order under 1 s after `cancelled()`: `test:pl2-collab` |
| NFR-006 | Availability 99.9% monthly for the SaaS. | P1 | v1 | missing | no SLA / monitoring |
| NFR-007 | Agent replies stream; first visible step within 3 s. | P1 | v1 | partial | not confirmed |
| NFR-010 | Every agent change is previewable, attributable and undoable. | P0 | MVP | done | proposal preview, Accept, undo |
| NFR-011 | Agent outputs show sources (knowledge base, documents, engine values). | P0 | v1 | partial | see AGT-010 |
| NFR-012 | Agent never invents geometry, estimates or reporting scope; it asks. | P0 | v1 | partial | see AST-013 |
| NFR-013 | XER round-trip fidelity (IMP-003) is a release gate. | P0 | MVP | done | The XER round trip runs in CI (`.github/workflows/test.yml`) without fixtures and fails the build on any difference: test:pl2-schedule (IMP-003) gates CPM dates, logic and resources on j12051_2 and the construction demo; test:pl3-io (IMP-003 / NFR-013) gates activity codes and UDFs on the construction demo and a generated project |
| NFR-014 | Accessibility: keyboard use of grid and panels; WCAG 2.1 AA colour contrast for chips (red/green deltas also carry ↑/↓ arrows, as PlanLab does). | P1 | v1 | partial | test:pl2-schedule (NFR-014): the delta colours of F84 reach contrast 4.5 on white and every delta carries sign and arrow; F56 themes / contrast. Keyboard use of the grid not proven in a browser |

## 6. Acceptance criteria (from the source, condensed)

- Clone "350K" as "350K - AI edits": the new row is indented under "350K", Type "Cloned", same data date; edits never appear in the parent; a schedule with a baseline shows the Change column and ghost bars against it.
- Import PSPLIB j12051_2 XER: each assignment quantity equals TASKRSRC (not 1). Import then export with no edits opens in P6 and CPM dates match to the minute (round trip is a release gate, NFR-013). A 1M-row XER sorts without freezing input.
- Empty project + programme PDF + "build it": one proposal card with a change count, nothing changes until Accept; a generated finish earlier than the PDF's names both dates and the gap.
- Agent bulk edit: matches counted per filter, zero matches stops and asks, one transaction, one undo; a what-if creates a scenario without cloning first.
- Alerts: an email to the workspace address becomes an alert on the schedule it names; at least 10 recommendations compute asynchronously with cost / days / start-days-change deltas (alert vs baseline, recommendation vs do-nothing); ranks, tiers, stable colours; Accept is blocked when the live schedule changed since computing.
- Time-location chart: made by the agent only when position data exists, otherwise it asks; saved only after "Create it"; live with CPM dates; locations optionally written back as UDFs.
- QSRA: CDF with Deterministic / Pre P90 / Post P90, P50 / P80 / P90, removal influence streaming per risk and per group, tail combinations; a change plus a question in one request returns the asked P-dates.
- Assurance: DCMA 14 plus extra checks with drill-down; agentic review explains each flag; report exports PDF / DOCX.
- Progress update: Full, Auto, Partial; conflicting rows refused and listed; preview as diff; one named transaction; re-run converges.
- Benchmarks: PSPLIB j30 / j60 / j120 plus three challenge XERs nightly; a regression above 1 % fails CI.

## 7. Phases (source)

| Phase | Exit criteria |
|---|---|
| MVP | XER round trip passes on 20 real schedules; agent bulk edit, scenario and assurance report demos reproduce |
| v1 | Optimiser beats P6 levelling on PSPLIB j120; Alerts demo end to end with >= 10 recommendations; TL chart on a 361-activity viaduct; QSRA part 1 flow |
| v2 | TIA pack, connectors, enterprise security, routines |

## 8. Open questions (owner: Enrico)

- Q-UI-1 chrome: navy PlanLab or light SchedMate.
- Q-ALR-1 Compare overlay on the timeline (REC-034). Q-ALR-2 what "Open" does and how accept works. Q-ALR-3 exact definitions of cost, days, start-days-change. Q-ALR-4 tier rule.
- Q-OPT-1 meaning of "Strict" optimisation.
- Q-QSR-1 default iteration cap (1,000 or 2,000). Q-QSR-2 distributions beyond triangular; correlation in v1 or later (SchedMate already has `correlate.js`).
- Q-TIA-1 TIA methods to support. Q-GNT-1 Critical Path Comparison layout. Q-INT-1 first connector after XER (OPC or MSP). Q-AGT-1 overnight research for all users or operators first.
- From the canvas session: names for the 11 specialist agents; health-check names and limits.

## 9. Next

1. Owner decides what blocks the build: Q-UI-1, Q-ALR-2, Q-ALR-3.
2. Pick the first slice. By gap size and reuse: scenario merge (SCN-005) and URL view state (UI-002) are small; alerts and recommendations reuse F60 scenarios, `crashAdvice` and `risk/mc.js`; progress modes reuse `progressStore.js`.
3. Done on 2026-10-04: agent analysis answers read the open project (`agent/analysisLive.js`). Next here: the rows listed under "Still to build" in section 4.
4. Re-run this audit against code and tests when a slice lands. This table, not the design canvas, is the status source.
