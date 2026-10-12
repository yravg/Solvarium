# PlanLab parity matrix (2026-10-13)

Every PlanLab feature the product plan lists (PRD sections 3-30, the PlanLab site, solution pages and blog posts), checked against this repo. The same list drives the **PlanLab parity** header tab (feature F90, `app/src/workspace/logic/planlabFeatures.js`), so the tab and this page are one list: `app/scripts/test-ws-planlab.mjs` checks that every evidence file exists, that every Existing / Partial row opens a real screen, that every Missing row has an effort and a reason, and that every Added now row has a runner and a test suite.

## How to read it

- **Existing**: built, tested, a screen shows it. **Partial**: built in part, the gap column says what is open. **Missing**: not built; effort S / M / L and value 1-3 (3 = buyers ask for it first). **Added now**: built together with this tab; a runner under its row in the tab runs it on the open schedule, and its logic is tested in `test:ws-planlab`.
- Statuses follow the PRD's own d / p / m column, checked against `docs/references/planlab-checklist-audit.md` and the code. Evidence paths are relative to the repo root.
- The five added features run on the day-grid project, not on the Spider minute CPM. The tab says so next to the runners.

## Counts

| Status | Features |
|---|---|
| Existing | 122 |
| Partial | 31 |
| Missing | 18 |
| Added now | 5 |
| **Total** | **176** |

| Area | Existing | Partial | Missing | Added now |
|---|---|---|---|---|
| Navigation and layout | 4 | 2 | 0 | 0 |
| Projects, versions and baselines | 6 | 2 | 0 | 0 |
| Import, export and connectors | 4 | 5 | 5 | 0 |
| Schedule generation | 6 | 1 | 0 | 0 |
| Gantt, grid and time-location | 16 | 1 | 1 | 0 |
| AI assistant | 13 | 1 | 2 | 0 |
| Scenarios, what-ifs and comparison | 10 | 0 | 0 | 1 |
| Optimisation, drag and cost of time | 9 | 4 | 0 | 3 |
| Skills and automation | 6 | 1 | 0 | 0 |
| Alerts and recommendations | 6 | 2 | 0 | 0 |
| Risk and QSRA | 8 | 0 | 0 | 0 |
| Assurance and time impact | 7 | 2 | 0 | 0 |
| Progress and reporting | 7 | 1 | 0 | 1 |
| Knowledge base | 4 | 1 | 1 | 0 |
| Collaboration and audit | 5 | 2 | 3 | 0 |
| Engine and scale | 9 | 2 | 2 | 0 |
| Security and operations | 2 | 4 | 4 | 0 |

## Features by area

### Navigation and layout

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Left rail, breadcrumb and grouped tabs | UI-001 | Existing | tab `projects` | `app/src/views/Header.jsx`, `app/src/views/Rail.jsx`, `app/src/workspace/logic/headerNav.js` | `test:ws-w2` |
| Every view state in the URL and in bookmarks | UI-002 | Existing | tab `gantt` | `app/src/state/viewUrl.js`, `app/src/workspace/logic/viewState.js` |  |
| Split view: grid and Gantt left, a selectable view right | UI-003 | Partial | tab `gantt` | Gap: The right pane lists the screens that exist; PlanLab keeps one chart pinned beside the grid by default. `app/src/workspace/logic/rightViews.js`, `app/src/workspace/logic/ganttPanes.js` |  |
| Tab set configurable per tenant | UI-004 | Partial | window `F37` | Gap: An admin can hide tabs for a plan; there is no per-tenant rename or reorder. `app/src/workspace/logic/tenantConfig.js`, `app/src/workspace/logic/plansView.js` |  |
| Toasts for long operations | UI-005 | Existing | tab `projects` | `app/src/workspace/api.js`, `app/src/workspace/logic/engineJob.js` |  |
| Keyboard: arrows, Enter, Esc, Ctrl+Z | GNT-019 | Existing | tab `gantt` | `app/src/workspace/logic/gridNav.js`, `app/src/workspace/logic/keys.js` |  |

### Projects, versions and baselines

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Workspace home with sections | WS-002 | Partial | window `F89` | Gap: Sections can be hidden per user; hiding them per tenant is not wired. `app/src/workspace/windows/F89Window.jsx`, `app/src/workspace/logic/projectWindow.js` |  |
| Project page with the schedules table and the clone tree | WS-003 | Partial | tab `projects` | Gap: Versions and clones list in one table; the columns are fixed, not chosen per tenant. `app/src/projects/ProjectsTab.jsx`, `app/src/projects/store.js` | `test:projects` |
| Clone a schedule with a parent link | WS-005 | Existing | tab `projects` | `app/src/projects/store.js`, `app/src/workspace/logic/versions.js` | `test:projects` |
| Baseline from any schedule or tag | WS-006 | Existing | tab `projects` | `app/src/workspace/logic/versions.js`, `app/src/workspace/logic/versionBring.js` | `test:projects` |
| Save as a named tag | WS-007 | Existing | tab `projects` | `app/src/workspace/logic/versions.js`, `app/src/projects/store.js` |  |
| Derived schedules and the outdated flag | WS-008 | Existing | window `F80` | `app/src/workspace/logic/derived.js`, `app/src/workspace/windows/F80Window.jsx` |  |
| Bookmarks that save the full view state | WS-009 | Existing | window `F80` | `app/src/workspace/logic/viewState.js`, `app/src/workspace/logic/quickPins.js` |  |
| Who edited a schedule and when | WS-010 | Existing | tab `projects` | `app/src/projects/auditLog.js`, `app/src/workspace/logic/history.js` |  |

### Import, export and connectors

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Import P6 XER with codes, UDFs, calendars and resources | IMP-001 | Partial | window `F16` | Gap: Every field the engine needs is read; P6 risk scoring levels are not in the file. `app/src/io/xer.js`, `app/src/io/xerUdf.js` | `test:xer` |
| Resource assignment quantities as in TASKRSRC | IMP-002 | Existing | window `F16` | `app/src/io/xer.js`, `app/src/io/schedOptions.js` | `test:pl3-io` |
| Export an XER that P6 opens, round trip identical | IMP-003 | Partial | window `F12` | Gap: Round trips identically in the tests; nobody has loaded an exported file in P6 itself yet. `app/src/io/xerExport.js`, `app/src/io/xerCheck.js` | `test:pl2-schedule` |
| Import P6 XML and Microsoft Project XML | IMP-004 | Existing | window `F16` | `app/src/io/p6xml.js`, `app/src/io/mspxml.js` | `test:pl4-io` |
| Reschedule on import with a finished toast | IMP-006 | Existing | window `F16` | `app/src/io/importCheck.js`, `app/src/io/readSchedule.js` |  |
| Oracle Primavera Cloud connector | IMP-005 | Partial | window `F16` | Gap: The contract, permission mapping and an in-memory stub exist; a live link needs an OPC tenant and OAuth. `app/src/workspace/logic/opc.js` |  |
| Open and edit 1,000,000 activities | IMP-007 | Partial | tab `gantt` | Gap: Opens and scrolls 1,000,000 rows; editing and the main-view CPM in a worker are not built. `app/src/workspace/logic/cpmBig.js`, `app/src/workspace/logic/offPage.js` | `test:pl6-scale` |
| Connectors: SharePoint, Slack, Teams, email, Excel and CSV | INT-001 | Partial | window `F12` | Gap: Excel and CSV in and out work; SharePoint, Slack and Teams are not connected. `app/src/io/xlsxAiMap.js`, `app/src/io/importTemplates.js` |  |
| Public read-only REST API and personal tokens | INT-003 | Existing | window `F30` | `app/src/workspace/logic/tokenApi.js`, `server/publicApi.mjs` | `test:plan-api` |
| Read Microsoft Project .mpp files | IMP-004 | Missing |  | Not built. Many clients send .mpp, not XML; it needs a binary reader dependency. (effort L, value 3) |  |
| Write Microsoft Project XML | IMP-004 | Missing |  | Not built. Round trip to Project is read-only today; teams that finish in Project cannot take the schedule back. (effort M, value 2) |  |
| Live Oracle Primavera Cloud sync with inherited permissions | IMP-005 | Missing |  | Not built. OPC users cannot pull or push without exporting a file. (effort L, value 2) |  |
| Import the OPC risk register with the schedule | RSK-003 | Missing |  | Not built. Risk teams re-key a register that already lives in OPC. (effort M, value 1) |  |
| REST write endpoints with change-set review | INT-003 | Missing |  | Not built. Other tools cannot post a change; the API only reads. (effort L, value 2) |  |

### Schedule generation

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Generate a schedule from PDF, XER, Excel, a template or text | GEN-001 | Partial | tab `agent` | Gap: Text, Excel, XER and templates work; PDF tables and SharePoint or mail sources do not. `app/src/agent/scheduleBuilder.js`, `app/src/io/pdfText.js` | `test:pl7-pdf` |
| Confirm scope, phasing and constraints before generating | GEN-002 | Existing | tab `agent` | `app/src/views/ScheduleBuilder.jsx`, `app/src/agent/scheduleBuilder.js` |  |
| A generated schedule is a proposal, applied on Accept | GEN-003 | Existing | tab `agent` | `app/src/agent/agent.js`, `app/src/agent/agentCards.js` | `test:agent-apply` |
| Compare CPM dates with the dates in the source | GEN-004 | Existing | tab `agent` | `app/src/workspace/logic/genSource.js` | `test:logic-gen` |
| Constraint-aware builds | GEN-005 | Existing | tab `agent` | `app/src/workspace/logic/generate.js`, `app/src/analysis/logic/generate.js` | `test:logic-gen` |
| Fill a corporate template from project parameters | GEN-006 | Existing | tab `agent` | `app/src/workspace/logic/templateLib.js`, `app/src/views/TemplatePicker.jsx` |  |
| Generated activities carry a source reference | GEN-007 | Existing | tab `agent` | `app/src/workspace/logic/genSource.js`, `app/src/agent/sources.js` |  |

### Gantt, grid and time-location

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Grid and Gantt in one scroll with a WBS tree | GNT-001 | Existing | tab `gantt` | `app/src/views/GanttTab.jsx`, `app/src/analysis/gantt/rowWindow.js` | `test:gantt-parity` |
| Column menu: sort, filter, hide | GNT-002 | Existing | tab `gantt` | `app/src/views/GanttColChooser.jsx`, `app/src/workspace/logic/colChooser.js`, `app/src/workspace/logic/rowSort.js` |  |
| Inline edit of duration, dates and name | GNT-003 | Existing | tab `gantt` | `app/src/workspace/logic/ganttEdit.js`, `app/src/state/ganttEdit.js` |  |
| Change column and marks on changed rows | GNT-004 | Existing | tab `gantt` | `app/src/workspace/logic/compare.js`, `app/src/analysis/gantt/progress.js` |  |
| Ghost bars for the baseline position | GNT-006 | Existing | tab `gantt` | `app/src/analysis/gantt/layers.js` | `test:gantt-layers` |
| Milestones, data date line and driving links | GNT-007 | Existing | tab `gantt` | `app/src/analysis/gantt/linkPath.js`, `app/src/analysis/gantt/colors.js` | `test:gantt-parity` |
| Critical path highlighting on the longest path | GNT-010 | Existing | tab `gantt` | `app/src/views/GanttCrit.jsx`, `app/src/workspace/logic/critThreshold.js` |  |
| Zoom, fit and pan | GNT-011 | Existing | tab `gantt` | `app/src/analysis/gantt/timescale.js` | `test:gantt-parity` |
| KPI cards that update after each reschedule | GNT-012 | Existing | tab `gantt` | `app/src/views/KpiStrip.jsx`, `app/src/workspace/logic/indicators.js` |  |
| Detail tabs: status, resources, predecessors, trace logic | GNT-013 | Existing | tab `gantt` | `app/src/workspace/logic/inspectorDetail.js`, `app/src/workspace/logic/inspector.js` |  |
| Search and left views: activities, resources, WBS, codes | GNT-014 | Existing | tab `gantt` | `app/src/workspace/logic/navFilters.js`, `app/src/workspace/logic/navTree.js` |  |
| Critical path comparison of two schedules | GNT-016 | Existing | window `F36` | `app/src/workspace/logic/compare.js`, `app/src/workspace/logic/sideBySide.js` |  |
| Inserted fragnets with ghost bars and shift marks | GNT-020 | Existing | window `F48` | `app/src/workspace/logic/fragnets.js`, `app/src/workspace/logic/finishShift.js` |  |
| Time-location chart on live CPM dates | TLC-001 | Existing | window `F72` | `app/src/workspace/logic/lob.js`, `app/src/analysis/tlchart/derive.js` | `test:pl2-wire` |
| Make a time-location chart from codes, names or UDFs | TLC-004 | Existing | window `F72` | `app/src/workspace/logic/lobAi.js`, `app/src/analysis/tlchart/derive.js` |  |
| Chart editor: drag to edit, add decoupled activities | TLC-006 | Partial | window `F72` | Gap: Locations and write-back are editable in tables; drag editing on the chart is not built. `app/src/workspace/logic/lobEdit.js` |  |
| Download the chart and embed it in reports | TLC-010 | Existing | window `F72` | `app/src/analysis/gantt/svgExport.js`, `app/src/analysis/reports/charts.js` |  |
| Overlay two scenarios on one timeline | REC-034 | Missing |  | Not built. Reviewers compare scenarios by flipping between them; no source shows the overlay, so it needs a design first. (effort M, value 2) |  |

### AI assistant

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Agent panel with threads and examples from the open schedule | AST-001 | Existing | tab `agent` | `app/src/views/AgentTab.jsx`, `app/src/agent/sessions.js` | `test:agent-sessions` |
| # picker for activities, WBS and codes | AST-002 | Existing | tab `agent` | `app/src/views/MentionInput.jsx`, `app/src/agent/mentions.js` | `test:agent` |
| Live step trace with run time | AST-003 | Existing | tab `agent` | `app/src/agent/steps.js`, `app/src/views/AgentBits.jsx` | `test:agent` |
| Edits come back as a proposal with Accept and Reject | AST-004 | Existing | tab `agent` | `app/src/agent/agent.js`, `app/src/agent/agentCards.js` | `test:agent-apply` |
| Before and after tables in the reply | AST-006 | Existing | tab `agent` | `app/src/agent/agentCards.js`, `app/src/agent/insights.js` |  |
| AI project summary that agents read | AST-007 | Existing | tab `agent` | `app/src/agent/projectSummary.js` |  |
| Structured question cards with a recommended option | AST-009 | Existing | tab `agent` | `app/src/agent/agentCards.js` |  |
| Key outputs list with Open and Download | AST-010 | Existing | tab `agent` | `app/src/agent/keyOutputs.js` |  |
| The agent asks instead of inventing data | AST-013 | Existing | tab `agent` | `app/src/agent/intents.js`, `app/src/agent/wording.js` | `test:agent` |
| Source chip on every answer | NFR-011 | Existing | tab `agent` | `app/src/agent/sources.js`, `app/src/agent/kbChat.js` | `test:agent` |
| Ask, Plan and Agent modes with tool tiers | AGT-003 | Existing | tab `agent` | `app/src/agent/tiers.js`, `app/src/agent/autoApply.js` | `test:agent-apply` |
| Every number links to the engine value | AGT-010 | Existing | tab `agent` | `app/src/agent/sources.js`, `app/src/agent/analysisLive.js` |  |
| Crew edits from chat through the same Accept path | BLK-001 | Existing | tab `agent` | `app/src/agent/agent.js`, `app/src/workspace/logic/crews.js` | `test:agent-crew` |
| Start a stage by button, chat or an event | ENG-004 | Partial | window `F86` | Gap: Buttons and chat start every stage; no host fires email-in, schedule-update or cadence triggers. `app/src/workspace/logic/routines.js`, `app/src/analysis/progress/pulls.js` |  |
| Cross-check numbers in a model reply against the engine | G6.2 | Missing |  | Not built. A model can state a date in prose that the engine never produced; buyers ask how that is caught. (effort M, value 2) |  |
| Chat edits for skill pools, teams and periods | G1.3 | Missing |  | Not built. Crew edits work from chat; pools, teams and resource periods still need the window. (effort M, value 1) |  |

### Scenarios, what-ifs and comparison

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Bulk edit by name, WBS, code or # chip with match counts | BLK-001 | Existing | tab `agent` | `app/src/agent/agent.js`, `app/src/workspace/logic/bulkEdit.js` | `test:agent` |
| Insert between A and B and rewire the logic | BLK-004 | Existing | tab `agent` | `app/src/agent/agent.js`, `app/src/workspace/logic/links.js` | `test:agent` |
| A what-if creates its own scenario | BLK-005 | Existing | window `F80` | `app/src/workspace/logic/chatWire.js`, `app/src/workspace/logic/generative.js` | `test:generative` |
| Every bulk edit is one transaction with one undo | BLK-007 | Existing | window `F31` | `app/src/workspace/logic/undoHistory.js`, `app/src/workspace/logic/history.js` | `test:save-undo` |
| Any number of scenarios with a comparison table | SCN-001 | Existing | window `F80` | `app/src/workspace/logic/scenarioStore.js`, `app/src/workspace/logic/scenarioOps.js` | `test:scenarios` |
| Review every change in a scenario against its parent | SCN-004 | Existing | window `F80` | `app/src/workspace/logic/scenarioOps.js`, `app/src/workspace/logic/scenarioPlan.js` |  |
| Merge a chosen scenario back into the parent | SCN-005 | Existing | window `F80` | `app/src/workspace/logic/scenarioOps.js` |  |
| Compare two schedules: date shifts, critical path, KPIs | CMP-001 | Existing | window `F36` | `app/src/workspace/logic/compare.js`, `app/src/workspace/logic/sideBySide.js` |  |
| Change checks between versions | CMP-002 | Existing | window `F84` | `app/src/analysis/forensics/diff.js`, `app/src/workspace/logic/versions.js` |  |
| Generative what-ifs: add a crew, resequence, swap, weather | GEN-010 | Existing | window `F80` | `app/src/workspace/logic/generative.js`, `app/src/workspace/logic/generate.js` | `test:generative` |
| Rank scenarios on finish and cost with weights |  | Added now | window `F80` | `app/src/workspace/logic/scenarioRank.js`, `app/src/workspace/logic/planlabRunners.js` | `test:ws-planlab` |

### Optimisation, drag and cost of time

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Optimize with a runtime budget in normal and strict modes | OPT-001 | Partial | tab `gantt` | Gap: Runtime budget, live progress and cancel exist; there is no normal / strict switch. `app/src/workspace/logic/optRun.js`, `app/src/workspace/logic/optAsync.js` | `test:pl2-optim` |
| Live progress with the best objective so far | OPT-002 | Existing | tab `gantt` | `app/src/workspace/logic/optAsync.js`, `app/src/workspace/logic/optOverlay.js` | `test:pl2-optim` |
| Default objective: minimum makespan within logic, calendars, limits | OPT-003 | Existing | tab `gantt` | `app/src/analysis/optimize/objective.js`, `app/src/engine/arcl.js` | `test:objective` |
| Objective builder: weighted terms and milestone curves | OPT-004 | Partial | window `F90` | Gap: Weighted terms (finish, cost, idle, peak, late, mobilisation) run from the PlanLab tab and chat; a full builder screen with milestone curves is not built. `app/src/analysis/optimize/objective.js` | `test:objective` |
| Decision levers per schedule | OPT-005 | Existing | tab `gantt` | `app/src/workspace/logic/optSoft.js`, `app/src/workspace/logic/generate.js` |  |
| Spatial exclusion and equipment counts beyond P6 | OPT-006 | Existing | tab `gantt` | `app/src/engine/arcl.js`, `app/src/workspace/logic/rscSearch.js` | `test:arcl` |
| An optimisation lands as a scenario with a cost table | OPT-007 | Existing | window `F80` | `app/src/workspace/logic/optRun.js`, `app/src/workspace/logic/optOverlay.js` |  |
| Optimised order written as tagged soft logic | OPT-008 | Existing | tab `gantt` | `app/src/workspace/logic/optSoft.js` | `test:pl2-optim` |
| Start an optimisation from chat with caveats | OPT-010 | Existing | tab `agent` | `app/src/workspace/logic/chatWire.js`, `app/src/agent/intents.js` |  |
| Drag for every activity and lag, with a reason | DRG-001 | Existing | tab `drag` | `app/src/views/DragLabTab.jsx`, `app/src/state/dragLab.js` | `test:engine` |
| Public in-browser drag tool, no upload | DRG-004 | Partial | tab `drag` | Gap: The tool and its no-upload text are built; it is not yet published as a public page. `app/src/workspace/logic/publicDrag.js` |  |
| Crash and acceleration cost curves | ALR-004 | Existing | tab `timecost` | `app/src/analysis/timecost/accel.js`, `app/src/analysis/timecost/crash.js` | `test:crash` |
| Engine benchmark against P6 and Spider on PSPLIB | OPT-022 | Partial | window `F41` | Gap: PSPLIB j30 / j60 / j120 are measured; the head-to-head on the three challenge XERs needs files that are not here. `app/src/workspace/logic/levelBench.js`, `app/scripts/bench-optim.mjs` | `test:bench-psplib` |
| Decision delay: how long a decision can wait and what waiting costs |  | Added now | tab `gantt` | `app/src/workspace/logic/decisionDelay.js`, `app/src/workspace/logic/planlabRunners.js` | `test:ws-planlab` |
| Shift advisor: where a second shift pays |  | Added now | tab `timecost` | `app/src/workspace/logic/shiftAdvisor.js`, `app/src/workspace/logic/planlabRunners.js` | `test:ws-planlab` |
| Mobilisation cost in the objective: fewer crew start-ups |  | Added now | window `F18` | `app/src/analysis/optimize/objective.js`, `app/src/workspace/logic/planlabRunners.js` | `test:ws-planlab` |

### Skills and automation

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Skills as wiki pages with config and trigger | SKL-001 | Existing | window `F86` | `app/src/workspace/logic/skills.js`, `app/src/workspace/logic/wiki.js` | `test:pl-skills` |
| Skill code in a sandbox with a wall-clock budget | SKL-002 | Existing | window `F86` | `app/src/workspace/logic/skillSandbox.js`, `server/sandbox.mjs` | `test:sandbox` |
| Prebuilt engines skills can import | SKL-003 | Existing | window `F86` | `app/src/workspace/logic/skillEngines.js` | `test:pl-skills` |
| Skills shared across projects, versioned, runs logged | SKL-011 | Existing | window `F86` | `app/src/workspace/logic/skills.js`, `app/src/workspace/logic/routines.js` |  |
| Hosted re-runnable workflows with a re-run button | ADM-011 | Existing | window `F71` | `app/src/workspace/logic/scriptLib.js`, `app/src/workspace/logic/hostedApi.js` |  |
| Overnight research loop with an experiment ledger | AGT-020 | Existing | window `F86` | `app/src/workspace/logic/researchLoop.js` | `test:autoresearch` |
| Scheduled progress pulls from P6, OPC, SharePoint, CSV | ADM-001 | Partial | window `F86` | Gap: Pull rules and a manual run exist; nothing fires them on a cadence. `app/src/analysis/progress/pulls.js` |  |

### Alerts and recommendations

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Cost, days and start change stored per alert and recommendation | ALR-001 | Existing | window `F76` | `app/src/alerts/metrics.js`, `app/src/alerts/store.js` | `test:alerts` |
| Describe an alert in words and get a disruption spec | ALR-011 | Existing | window `F76` | `app/src/alerts/disruption.js`, `app/src/alerts/store.js` | `test:alerts` |
| Rule alerts with thresholds and routing | ALR-015 | Existing | window `F76` | `app/src/alerts/rules.js` | `test:alerts` |
| Inbound email address that becomes alerts | INT-002 | Partial | window `F76` | Gap: Parsing and the injection defence are tested; a live mailbox needs a mail host. `app/src/alerts/inbound.js`, `server/inboundAlert.mjs` | `test:inbound-alert` |
| Delivery in-app, by email, Slack and Teams | ALR-017 | Partial | window `F76` | Gap: In-app and email notices exist; Slack and Teams are not connected. `app/src/alerts/notify.js` |  |
| Acknowledgement tracking and alert history | ALR-018 | Existing | window `F76` | `app/src/alerts/store.js`, `app/src/workspace/windows/F76Timeline.jsx` |  |
| Candidate recovery scenarios ranked per criterion | REC-001 | Existing | window `F76` | `app/src/alerts/recommend.js`, `app/src/alerts/chart.js` | `test:alerts` |
| Accept a recommendation as one undoable change | REC-032 | Existing | window `F76` | `app/src/alerts/recommend.js`, `app/src/alerts/overlay.js` |  |

### Risk and QSRA

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Risk register with assignment to activities | RSK-001 | Existing | tab `risk` | `app/src/analysis/risk/register.js`, `app/src/analysis/risk/sample.js` | `test:risks` |
| Risks drafted from documents with sources | RSK-002 | Existing | tab `risk` | `app/src/agent/docRisks.js` | `test:agent` |
| Monte Carlo on full CPM with P-dates and chance of a target | QSR-001 | Existing | tab `risk` | `app/src/analysis/risk/mc.js`, `app/src/analysis/risk/mcPool.js` | `test:montecarlo` |
| Removal influence per risk and group | QSR-006 | Existing | tab `risk` | `app/src/analysis/risk/sensitivity.js`, `app/src/analysis/risk/qsra.js` | `test:risks` |
| Tail analysis and shape detection | QSR-010 | Existing | tab `risk` | `app/src/analysis/risk/uncertainty.js`, `app/src/analysis/risk/qsra.js` |  |
| Every run stored with inputs for comparison | QSR-014 | Existing | tab `risk` | `app/src/analysis/risk/runState.js`, `app/src/analysis/risk/fingerprint.js` |  |
| Risk correlation (PlanLab promises it later) | QSR-015 | Existing | tab `risk` | `app/src/analysis/risk/correlate.js` | `test:risk-correlation` |
| Cost loading so QSRA reports cost exposure | RSK-004 | Existing | tab `risk` | `app/src/analysis/risk/exposure.js` | `test:costrisk` |

### Assurance and time impact

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| DCMA 14-point checks with drill-down | HCK-001 | Existing | tab `assurance` | `app/src/analysis/quality/dcma14.js`, `app/src/views/DcmaDrill.jsx` | `test:analysis` |
| Custom checks per tenant | HCK-003 | Existing | tab `assurance` | `app/src/analysis/quality/customChecks.js` |  |
| Progress and change checks against the baseline | HCK-004 | Existing | tab `assurance` | `app/src/analysis/quality/trend.js`, `app/src/analysis/quality/schedule.js` |  |
| Agent explains each flag and proposes fixes | HCK-006 | Partial | tab `assurance` | Gap: Flags carry a fix proposal for logic issues; there is no per-flag expected-versus-real explanation. `app/src/agent/dcma.js`, `app/src/views/LogicRepair.jsx` |  |
| Assurance report as PDF or DOCX from a tenant template | HCK-007 | Partial | tab `assurance` | Gap: Markdown, Excel and PDF export exist; DOCX from a tenant template does not. `app/src/analysis/quality/xlsx.js`, `app/src/workspace/logic/reportFormats.js` |  |
| Time impact: fragnet into a clone at the event date | TIA-003 | Existing | tab `forensics` | `app/src/analysis/forensics/tia.js`, `app/src/analysis/forensics/windows.js` | `test:tia` |
| Extension-of-time figure with method and assumptions | TIA-005 | Existing | tab `forensics` | `app/src/analysis/forensics/eot.js` | `test:tia` |
| Recovery: where time can be won back | TIA-006 | Existing | tab `forensics` | `app/src/analysis/forensics/recovery.js` |  |
| Narrative and exhibits exported as a TIA pack | TIA-007 | Existing | tab `forensics` | `app/src/analysis/forensics/print.js`, `app/src/analysis/forensics/xlsx.js` |  |

### Progress and reporting

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Progress from pasted tables, Excel or free text | PRG-001 | Existing | window `F67` | `app/src/analysis/progress/status.js`, `app/src/agent/progressAttach.js` | `test:progress` |
| Statusing modes Full, Auto and Partial with per-activity dates | PRG-003 | Existing | window `F67` | `app/src/analysis/progress/status.js` | `test:progress` |
| Conflicting rows refused and listed, never overwritten | PRG-005 | Existing | window `F67` | `app/src/analysis/progress/status.js`, `app/src/workspace/logic/measure.js` | `test:progress` |
| Preview as a diff, commit as one undoable step | PRG-006 | Existing | window `F67` | `app/src/analysis/progress/status.js`, `app/src/workspace/logic/undoHistory.js` |  |
| Report templates per audience | RPT-001 | Existing | tab `reports` | `app/src/workspace/logic/reportTemplates.js`, `app/src/analysis/reports/audience.js` | `test:reports` |
| Visuals embedded from live views | RPT-003 | Existing | tab `reports` | `app/src/analysis/reports/charts.js`, `app/src/analysis/reports/pack.js` |  |
| Review, approve and distribute on a cadence | RPT-004 | Partial | tab `reports` | Gap: Download and share links exist; email, Slack, Teams and SharePoint delivery on a cadence do not. `app/src/analysis/reports/distribution.js` |  |
| Export PDF and DOCX | RPT-005 | Existing | tab `reports` | `app/src/workspace/logic/reportFormats.js`, `server/pdf.mjs` | `test:reports` |
| Reporting age: how old the status data is and what has no report |  | Added now | window `F54` | `app/src/workspace/logic/reportingAge.js`, `app/src/workspace/logic/planlabRunners.js` | `test:ws-planlab` |

### Knowledge base

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Workspace wiki with pages, history and agent instructions | KB-001 | Existing | window `F87` | `app/src/workspace/logic/wiki.js` | `test:ws-c10` |
| Ingest documents into cited facts | KB-002 | Partial | window `F87` | Gap: Label: value lines and sheets are ingested; PDF, SharePoint and mail are not. `app/src/agent/knowledge/info.js`, `app/src/workspace/logic/docSheets.js` |  |
| Keep conflicting versions and ask which one holds | KB-003 | Existing | window `F87` | `app/src/agent/kbChat.js`, `app/src/workspace/logic/wiki.js` |  |
| Errata index searchable by the wrong string | KB-004 | Existing | window `F87` | `app/src/workspace/logic/wiki.js` |  |
| Link specifications to activities | KB-006 | Existing | window `F87` | `app/src/workspace/logic/wiki.js`, `app/src/workspace/logic/docTabs.js` |  |
| Knowledge-base ingest from PDF, SharePoint and mail | GEN-001 | Missing |  | Not built. Method statements and minutes live in PDFs and mail; today they must be retyped as Label: value lines. (effort L, value 2) |  |

### Collaboration and audit

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Real-time multi-user editing with presence and conflicts | COL-001 | Partial | window `F74` | Gap: Presence, heartbeat and a three-way merge with listed conflicts work; there are no live cursors. `server/collab.mjs`, `app/src/workspace/logic/collab.js` | `test:server-collab` |
| Roles viewer, editor and approver by project, package or group | COL-002 | Partial | window `F74` | Gap: Client-side roles and grants work; a server-side approver role needs a migration. `app/src/workspace/logic/access.js`, `app/src/workspace/logic/approve.js` | `test:roles` |
| Change history with user, time and source | COL-003 | Existing | window `F31` | `app/src/workspace/logic/history.js`, `app/src/projects/auditLog.js` | `test:server-audit` |
| Access request workflow | COL-004 | Existing | window `F74` | `app/src/workspace/logic/access.js`, `app/src/workspace/logic/collab.js` |  |
| Read-only publish page, offline ZIP and shareable bookmarks | COL-005 | Existing | window `F65` | `app/src/workspace/logic/publish.js`, `app/src/io/offlineHtml.js` |  |
| Comments and @mentions on activities | COL-006 | Existing | window `F74` | `app/src/workspace/logic/collab.js`, `server/collab.mjs` |  |
| Append-only audit of every user, agent and system action | SEC-003 | Existing | window `F74` | `server/audit.mjs`, `app/src/views/AuditLogView.jsx` | `test:server-audit` |
| Optional rationale on each accepted change | G7.1 | Missing |  | Not built. Auditors ask why a change was made; today the proposal text says what, not the planner's reason. (effort S, value 3) |  |
| Signed, hash-chained audit export | G7.2 | Missing |  | Not built. A plain download proves nothing if the file is edited; a chained log can be checked. (effort M, value 2) |  |
| Sign-in-free client link with a comment thread | G8.1 | Missing |  | Not built. Clients review without an account; published pages are static snapshots with no way to reply. (effort M, value 3) |  |

### Engine and scale

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Forward and backward pass with all link types, lags, constraints, calendars | ENG-010 | Existing | tab `gantt` | `app/src/engine/engine.js`, `app/src/analysis/parity/timeCpm.js` | `test:engine` |
| The same results in a worker and as a service | ENG-012 | Existing | tab `gantt` | `app/src/workspace/logic/engineJob.js`, `server/engine.mjs` | `test:pl5-worker` |
| P6-compatible dates on imported XERs | ENG-013 | Partial | window `F10` | Gap: Most imported files match; in-progress late dates still differ on a few files. `app/src/analysis/parity/parity.js`, `app/src/analysis/parity/api.js` | `test:parity` |
| Drag with negative values and calendar-induced drag | ENG-015 | Existing | tab `drag` | `app/src/analysis/parity/spiderDrag.js` | `test:spider-golden` |
| Un-interruptible activities across holidays | ENG-016 | Existing | window `F69` | `app/src/workspace/logic/interruptions.js` |  |
| Resource-loaded level-of-effort activities | ENG-017 | Existing | window `F14` | `app/src/workspace/logic/loeLoading.js` |  |
| AIRL serial generator with simulated annealing and restarts | ENG-020 | Existing | tab `sim` | `app/src/engine/engine.js`, `app/src/engine/arcl.js` | `test:arcl` |
| Spider Project parity on the minute CPM | ENG-024 | Existing | window `F33` | `app/src/analysis/parity/spiderRsc.js`, `app/src/analysis/parity/spiderFloats.js` | `test:spider-golden` |
| Regression gate: a worse benchmark fails CI | OPT-021 | Existing | window `F25` | `app/scripts/bench-optim.mjs`, `app/src/workspace/logic/perfMonitor.js` | `test:perf-budget` |
| Optimisation is anytime; cancel returns the best so far | NFR-005 | Existing | tab `gantt` | `app/src/workspace/logic/optAsync.js`, `app/src/workspace/logic/engineJob.js` |  |
| The page never blocks during CPM, optimisation or QSRA | NFR-003 | Partial | tab `gantt` | Gap: Level, Optimise, Monte Carlo and Drag leave the page from 2,000 activities; Spider levelling and domain variants still run on it. `app/src/workspace/logic/offPage.js`, `app/src/workspace/logic/offPageJobs.js` | `test:pl6-worker` |
| Measured multi-user load test | G9.2 | Missing |  | Not built. Buyers ask how many people can edit at once; there is no measured answer. (effort M, value 2) |  |
| Server-side portfolio roll-up across thousands of projects | G9.2 | Missing |  | Not built. The portfolio reads member projects in the browser; a large estate needs the roll-up on the server. (effort L, value 2) |  |

### Security and operations

| Feature | PRD | Status | Open in | Evidence, gap or reason | Test |
|---|---|---|---|---|---|
| Single sign-on (Entra ID, OIDC, SAML) and RBAC | SEC-002 | Partial | window `F74` | Gap: OIDC with PKCE, JWKS and a domain allow-list is tested; Entra ID has not been tried live and SAML is not built. `server/sso.mjs` | `test:server-auth` |
| Tenant isolation, including the subdomain host | SEC-004 | Existing | window `F74` | `server/tenantHost.mjs`, `server/plans.mjs` | `test:server-tenants` |
| Prompt-injection defence for inbound mail | SEC-008 | Existing | window `F76` | `server/inboundAlert.mjs` | `test:inbound-alert` |
| Agent sandbox with no egress and per-run limits | SEC-007 | Partial | window `F86` | Gap: Permission-limited process with an empty environment and a kill timer; the kernel-level egress block needs the container. `server/sandbox.mjs`, `deploy/docker-compose.sandbox.yml` | `test:sandbox` |
| Encryption at rest (AES-256) and in transit (TLS 1.3) | SEC-001 | Partial | window `F29` | Gap: Backups are encrypted and TLS 1.3 is configured; at-rest encryption of the volume and database is not confirmed. `server/backupCrypt.mjs`, `deploy/docker-compose.tls13.yml` | `test:server-backup` |
| Backups with point-in-time recovery | SEC-006 | Partial | window `F29` | Gap: Backups and a restore guide exist; the point-in-time recovery compose file is not proven on the VPS. `deploy/docker-compose.pitr.yml`, `server/backup.mjs` | `test:server-backup` |
| Region choice and data residency (EU, UK, US) | SEC-005 | Missing |  | Not built. Regulated clients ask where the data lives; there is one deployment region. (effort L, value 2) |  |
| ISO 27001, Cyber Essentials Plus and SOC 2 readiness | SEC-009 | Missing |  | Not built. Large buyers need a certificate before they sign; this is audit work more than code. (effort L, value 2) |  |
| Uptime SLA, monitor and status page | NFR-006 | Missing |  | Not built. No availability promise or public status page backs the SaaS. (effort M, value 2) |  |
| P6 migration playbook, user manual and support route | G10.2 | Missing |  | Not built. Implementation is scored on how a team moves off P6; the docs are engineering notes. (effort M, value 2) |  |

## Added now

Five Missing features were small and self-contained, so they were built with the tab, each with a failing test first (`app/scripts/test-ws-planlab.mjs`, `app/scripts/test-objective.mjs`). Each has a Try it runner under its row in the PlanLab parity tab.

| Feature | Logic | What it does |
|---|---|---|
| Rank scenarios on finish and cost with weights | `app/src/workspace/logic/scenarioRank.js` | Scores the live schedule and every saved scenario on finish and cost with weights, best first, and names the best one. |
| Decision delay: how long a decision can wait and what waiting costs | `app/src/workspace/logic/decisionDelay.js` | The latest day a decision on each open activity can be taken before the finish moves (CPM float), and what finish and cost change when the start is held back by N working days. |
| Shift advisor: where a second shift pays | `app/src/workspace/logic/shiftAdvisor.js` | For each critical activity, what a second shift buys: days the finish moves earlier, the premium paid, and the net benefit. The schedule is never edited. |
| Mobilisation cost in the objective: fewer crew start-ups | `app/src/analysis/optimize/objective.js` | Adds a start-up cost to the objective each time a resource returns after an idle gap: the search trades a little time against fewer restarts and shows the time-only plan beside it. |
| Reporting age: how old the status data is and what has no report | `app/src/workspace/logic/reportingAge.js` | How old the status is (data date and each running activity) and which work should have started by now and has no report. |

## Prioritised backlog (Missing features, best first)

Ordered by value (3 first), then effort (S first), then the order of the matrix. Value 3 = buyers ask for it first; effort S = under a day, M = a few days, L = a week or more.

| # | Feature | Why it matters | Effort | Value |
|---|---|---|---|---|
| 1 | Optional rationale on each accepted change (G7.1) | Auditors ask why a change was made; today the proposal text says what, not the planner's reason. | S | 3 |
| 2 | Sign-in-free client link with a comment thread (G8.1) | Clients review without an account; published pages are static snapshots with no way to reply. | M | 3 |
| 3 | Read Microsoft Project .mpp files (IMP-004) | Many clients send .mpp, not XML; it needs a binary reader dependency. | L | 3 |
| 4 | Write Microsoft Project XML (IMP-004) | Round trip to Project is read-only today; teams that finish in Project cannot take the schedule back. | M | 2 |
| 5 | Overlay two scenarios on one timeline (REC-034) | Reviewers compare scenarios by flipping between them; no source shows the overlay, so it needs a design first. | M | 2 |
| 6 | Cross-check numbers in a model reply against the engine (G6.2) | A model can state a date in prose that the engine never produced; buyers ask how that is caught. | M | 2 |
| 7 | Signed, hash-chained audit export (G7.2) | A plain download proves nothing if the file is edited; a chained log can be checked. | M | 2 |
| 8 | Measured multi-user load test (G9.2) | Buyers ask how many people can edit at once; there is no measured answer. | M | 2 |
| 9 | Uptime SLA, monitor and status page (NFR-006) | No availability promise or public status page backs the SaaS. | M | 2 |
| 10 | P6 migration playbook, user manual and support route (G10.2) | Implementation is scored on how a team moves off P6; the docs are engineering notes. | M | 2 |
| 11 | Live Oracle Primavera Cloud sync with inherited permissions (IMP-005) | OPC users cannot pull or push without exporting a file. | L | 2 |
| 12 | REST write endpoints with change-set review (INT-003) | Other tools cannot post a change; the API only reads. | L | 2 |
| 13 | Knowledge-base ingest from PDF, SharePoint and mail (GEN-001) | Method statements and minutes live in PDFs and mail; today they must be retyped as Label: value lines. | L | 2 |
| 14 | Server-side portfolio roll-up across thousands of projects (G9.2) | The portfolio reads member projects in the browser; a large estate needs the roll-up on the server. | L | 2 |
| 15 | Region choice and data residency (EU, UK, US) (SEC-005) | Regulated clients ask where the data lives; there is one deployment region. | L | 2 |
| 16 | ISO 27001, Cyber Essentials Plus and SOC 2 readiness (SEC-009) | Large buyers need a certificate before they sign; this is audit work more than code. | L | 2 |
| 17 | Import the OPC risk register with the schedule (RSK-003) | Risk teams re-key a register that already lives in OPC. | M | 1 |
| 18 | Chat edits for skill pools, teams and periods (G1.3) | Crew edits work from chat; pools, teams and resource periods still need the window. | M | 1 |
