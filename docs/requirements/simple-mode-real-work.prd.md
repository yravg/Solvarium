# PRD: Simple Mode Real Scheduling Workbench (`SMW-01`..`SMW-36`)

- **Owner:** Enrico
- **Date:** 2026-12-16
- **Plan:** [../plans/simple-mode-real-work.plan.md](../plans/simple-mode-real-work.plan.md)
- **Roadmap:** [../roadmap/simple-mode-real-work.md](../roadmap/simple-mode-real-work.md)
- **Design Canvas:** [../design/simple-mode-real-work-canvas/project/Main.dc.html](../design/simple-mode-real-work-canvas/project/Main.dc.html)

> **Feature ID Convention:** Every requirement row uses stable IDs `SMW-01`..`SMW-36` (matching `tools/prd.mjs` `ID_RE`). On `/spec-to-canvas` boards, the same IDs appear in compact lint-safe form `SMW01`..`SMW36` inside `.sid`, `data-feature`, and `.newtag`/`.parttag` badges to satisfy `scripts/lint_boards.mjs` (`^[A-Z]{1,4}\d{2,4}$`), with an explicit 1:1 mapping in `Index.dc.html`.
> **Totals:** 36 requirements — **0 `done`**, **6 `partial`**, **30 `planned`**, **0 `blocked`** (Stage 1 Spekin spec & canvas complete; ready for `/canvas-to-app` Waves 1–6).

---

## Screen & Board Mapping

| Board | Screen ID | Solvarium Simple Mode Surface | Wave | PRD Rows | Canvas IDs |
|---|---|---|---|---|---|
| `SMW-01` | `S01` | Simple Top Bar, In-Place Project Switcher, Curated Demos, Drag-Drop Import, Baseline, Undo/Redo & Health Strip | Wave 1 | `SMW-01`..`SMW-06` | `SMW01`..`SMW06` |
| `SMW-02` | `S02` | Workable Simple Gantt Tab (Authoring, Inline Edit, Link/Unlink, Quick Filters, `F9` WASM Schedule, Classic/Modern + 5 Themes) | Wave 2 | `SMW-07`..`SMW-12` | `SMW07`..`SMW12` |
| `SMW-03` | `S03` | Interactive Resources Tab (Overload Histogram, Inline Capacity/Assign) & Inline `Now ↔ Levelled` Diff Tab | Wave 3 | `SMW-13`..`SMW-18` | `SMW13`..`SMW18` |
| `SMW-04` | `S04` | Real Client/Boss-Ready Reports & Export Studio (Executive Brief PDF, 2W/3W/4W Lookahead, S-Curve/Variance `.xlsx`, `.xer`/`.xml`/`.csv`) | Wave 4 | `SMW-19`..`SMW-24` | `SMW19`..`SMW24` |
| `SMW-05` | `S05` | Live Interactive `+` Tabs: DCMA-14 Checks (click-to-focus), KPI Dashboard, Timeline, Data Grid & Per-Project Tab Persistence | Wave 5 | `SMW-25`..`SMW-30` | `SMW25`..`SMW30` |
| `SMW-06` | `S06` | Actionable Skedy Copilot (6 Daily Playbooks, Proposal/Diff Cards, Deterministic Offline Fallback, Resizable/Collapsible Chat & Simple ↔ Full Continuity) | Wave 6 | `SMW-31`..`SMW-36` | `SMW31`..`SMW36` |

---

## Requirements

### Pillar 1 — Real Project & Data Lifecycle in Simple Mode (`SMW-01`..`SMW-06`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SMW-01 | W1 | S01 | SMW-01 | In-place Project Switcher popover inside Simple Mode listing open/recent projects, saved snapshots, and curated demos without exiting Simple Mode, while preserving `Your projects` and `Open in Full`. | planned | Clicking the top-bar project chip opens `[data-testid="smw-project-pop"]` and switches projects in-place in `< 300ms` while keeping Simple Mode active. |
| SMW-02 | W1 | S01 | SMW-01 | Curated realistic industry demos selectable directly inside Simple Mode, including a synthetic **Offshore EPCI / T&I Platform Installation** schedule (`epci-ti`: L0–L4 WBS, critical campaign, crane/HLV/barge resources with real overloads, baseline & progress) alongside Riverside Depot (Construction) and Turnaround samples. | planned | Selecting `Offshore EPCI / T&I` from the project switcher loads `>= 40` activities with real WBS, logic, baseline, and resource overloads with zero real client names. |
| SMW-03 | W1 | S01 | SMW-01 | Drag-and-drop onto the Simple workspace and 1-click `Import` button supporting `.xer`, `.xml` (P6/MSP), `.xlsx`, and `.csv` via Solvarium's real `readSchedule.js` / `xer.js` / `p6xml.js` importers with instant parse summary toast. | planned | Dropping or picking a `.xer`, `.xml`, `.xlsx`, or `.csv` file loads the schedule directly inside Simple Mode and recomputes CPM/DCMA without leaving Simple Mode. |
| SMW-04 | W1 | S01 | SMW-01 | `New Project` (blank or template), real persisted Project Rename (replacing the `SimpleReal.jsx` no-op), and 1-click `Save Snapshot` version checkpoint directly from Simple Mode. | planned | Creating a new project, renaming it, and saving a named snapshot persists across reload and appears in the Project Switcher snapshot list. |
| SMW-05 | W1 | S01 | SMW-01 | `Baseline` popover in Simple Mode to `Set Current as Baseline`, switch between saved/imported baselines, or clear active comparison across Gantt, Dashboard, and Reports. | planned | Clicking `Set Current as Baseline` stores baseline start/finish/cost on the project and immediately displays gold baseline bars and variance readouts. |
| SMW-06 | W1 | S01 | SMW-01 | Persistent top-bar `Undo` / `Redo` buttons (`Ctrl+Z` / `Ctrl+Y` with stack count & action tooltip) and a live **Schedule Health Status Strip** showing Finish Date, Critical Activity count, Resource Overloads, Data Date, and `WASM` Rust engine badge. | partial | Health strip updates live after any edit, schedule run, or undo/redo; `WASM` badge confirms active `solvarium-wasm` engine; Undo/Redo restores prior schedule state cleanly. |

### Pillar 2 — Genuinely Workable Simple Gantt Tab (`SMW-07`..`SMW-12`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SMW-07 | W2 | S02 | SMW-02 | Direct schedule authoring in Simple Gantt: `+ Activity`, `+ Milestone`, and `+ WBS` toolbar buttons (plus `Insert`/`Delete` shortcuts) inserting real items into `app.project` with undo snapshots. | planned | Clicking `+ Activity`, `+ Milestone`, or `+ WBS` adds the row immediately in the Gantt table and chart, updates activity count, and is undoable with one click. |
| SMW-08 | W2 | S02 | SMW-02 | Inline editing of Activity Name, Original/Remaining Duration, `% Complete`, Start date, and Predecessors directly in the Simple Gantt table without leaving Simple Mode. | partial | Double-clicking or pressing `Enter`/`F2` edits any of those fields inline, commits to `app.project`, and updates the Gantt bar and float immediately. |
| SMW-09 | W2 | S02 | SMW-02 | Quick `Link` / `Unlink` actions (FS/SS/FF/SF with lag popover and multi-row chain link `Ctrl+L`) validated against circular logic via `engineApi`. | planned | Selecting two or more rows and clicking `Link` creates real relationships visible as Gantt arrows; attempting a cycle shows an inline error without corrupting logic. |
| SMW-10 | W2 | S02 | SMW-02 | Instant Activity Search input + 1-click Quick Filter pills (`All`, `Critical`, `Overloaded`, `Delayed`, `2W Lookahead`, `4W Lookahead`) with live match counts and Timescale Zoom (`Day`, `Week`, `Month`, `Quarter`, `Fit`). | planned | Clicking each filter pill filters visible table and Gantt rows accurately against live schedule math; clearing restores all rows with zero row/bar misalignment. |
| SMW-11 | W2 | S02 | SMW-02 | 1-click **Schedule (`F9` Rust WASM)** button directly in the Simple Gantt toolbar with inline Data Date selector, finish-date delta toast, and `Baseline` + `Progress Spotlight` toggle pills. | planned | Clicking `Schedule (F9)` runs Rust WASM P6 CPM, updates dates/critical path/health strip, and toggling `Baseline` or `Spotlight` renders immediately on the canvas. |
| SMW-12 | W2 | S02 | SMW-02 | Clean reuse of Solvarium's `Classic P6` / `Modern Solvarium` skin toggle, 5 WCAG AA/AAA Theme presets + Scheduling Layout switcher popover, and right-click Gantt Chart Details menu inside Simple Gantt without cluttering Simple chrome. | partial | Clicking the compact `Style & Theme` button or right-clicking the Gantt canvas switches skin/theme/details cleanly in Simple Mode with `0` console errors and `0` token violations. |

### Pillar 3 — Interactive Resources + 1-Click Now ↔ Levelled (`SMW-13`..`SMW-18`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SMW-13 | W3 | S03 | SMW-03 | Native live **Resources** tab inside Simple Mode (never kicking out to Full Mode) displaying live summary KPI cards (Total Resources, Overloaded Count, Peak Demand vs Limit, Affected Activities). | planned | Clicking `Resources` opens the live tab inside Simple Mode (`simple.on === true`) with KPI values matching `app.project` and current CPM/leveling state. |
| SMW-14 | W3 | S03 | SMW-03 | Interactive Resource Overload Histogram & stacked period demand chart per resource with crisp capacity limit rule, overloaded peak highlights, and click-to-filter driving activities. | planned | Selecting a resource renders its live period demand histogram vs max-units limit; clicking an overloaded period lists the exact concurrent activities causing the spike. |
| SMW-15 | W3 | S03 | SMW-03 | Inline Resource Capacity (`Max Units/Day`) editor and quick Activity Resource Assignment picker directly inside the Simple Resources tab with instant overload recalculation and undo snapshot. | planned | Changing a resource's max units or assigning/removing a resource on an activity immediately updates the overload count, histogram, and Schedule Health strip. |
| SMW-16 | W3 | S03 | SMW-03 | 1-click **Level Resources (WASM)** button in the Resources tab and top bar executing `schedule().levelAsync` on a copy without mutating the active schedule. | partial | Clicking `Level Resources` computes a levelled copy via Rust WASM, preserves the live schedule untouched until Apply, and opens the inline `Now ↔ Levelled` tab. |
| SMW-17 | W3 | S03 | SMW-03 | Native inline **Now ↔ Levelled** diff tab inside Simple Mode (reusing `SimpleCompare` / `F208` logic instead of exiting to Full Mode) showing finish-date delta, overload reduction before/after, moved activity count, and side-by-side comparison bars. | partial | After leveling, `Now ↔ Levelled` opens as a Simple tab (`simple.on === true`) showing exact before/after finish dates, overload delta, and moved activities sorted first. |
| SMW-18 | W3 | S03 | SMW-03 | Undo-safe **Apply Levelled**, **Discard**, and **Open in Full (F208)** controls with stale-schedule detection and a 1-click post-apply Undo banner in Simple Gantt. | partial | Applying commits through `simpleLevelApply`, activates Gantt with Undo available; editing the schedule while diff is open marks it stale and disables Apply; Discard changes nothing. |

### Pillar 4 — Real Client/Boss-Ready Reports & Export (`SMW-19`..`SMW-24`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SMW-19 | W4 | S04 | SMW-04 | Live **Reports** tab inside Simple Mode presenting curated client/boss-ready report cards with live preview driven 100% by active project data (replacing the 6-sentence static pipeline summary). | planned | Switching report templates updates the live preview instantaneously from `app.project`, `app.baseline`, and `runHealth()` with zero hardcoded placeholder strings. |
| SMW-20 | W4 | S04 | SMW-04 | **Executive Status Brief** printable HTML/PDF report (KPI strip, Finish vs Baseline variance, Top-10 Critical Path drivers, Resource Overloads, DCMA-14 score, and Key Milestones) with 1-click Print / Save PDF. | planned | Generating the Executive Status Brief opens a clean print-ready HTML/PDF layout containing accurate live numbers and zero broken charts or clipped tables. |
| SMW-21 | W4 | S04 | SMW-04 | **2W / 3W / 4W Lookahead Report** with selectable horizon (`14d` / `21d` / `28d`), WBS or Resource grouping, live table preview, printable HTML/PDF, and `.xlsx` download. | planned | Switching between `2W`, `3W`, and `4W` horizons updates the filtered upcoming activity list accurately from Data Date and exports valid `.xlsx` and print HTML. |
| SMW-22 | W4 | S04 | SMW-04 | **S-Curve & Baseline Variance Excel (`.xlsx`)** workbook export reusing `scurveXlsx.js` / `writeXlsx` with time-phased Planned / Earned / Actual sheets and activity-level variance rows. | planned | Clicking `Download S-Curve & Variance (.xlsx)` downloads a non-empty valid `.xlsx` workbook whose totals match the live project BAC and period curves. |
| SMW-23 | W4 | S04 | SMW-04 | Native **Schedule File Exports** (`.xer` via `xerExport.js`, P6 `.xml` via `p6xmlWrite.js`, and `.csv` activities/links) directly from Simple Mode's Reports tab and top-bar Export menu. | planned | Exporting `.xer`, `.xml`, and `.csv` from Simple Mode produces valid files that round-trip cleanly when re-imported back into Solvarium. |
| SMW-24 | W4 | S04 | SMW-04 | Self-contained **Offline HTML Package** (`offlineHtml.js`), Pipeline Trace `.xlsx` (preserved), and plain-HTTP-safe `Copy Share Link` action. | planned | Offline HTML downloads as a single standalone file; Copy Share Link copies URL using Clipboard API with `textarea` + `execCommand('copy')` fallback on HTTP origins. |

### Pillar 5 — Live Checks (DCMA-14), KPI Dashboard, Timeline & Data Tabs (`SMW-25`..`SMW-30`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SMW-25 | W5 | S05 | SMW-05 | Upgrade the `+` New Tab picker so **Resources, Checks, Dashboard, Timeline, Data, and Pipeline** all open as native live tabs inside Simple Mode while keeping an explicit `Open in Full` button on every tab. | planned | Clicking any view card in `+ New tab` opens it as a Simple Mode tab without leaving Simple Mode (`simple.on === true`), and `Open in Full` lands on the exact Full view. |
| SMW-26 | W5 | S05 | SMW-05 | Live **Checks (DCMA-14 & Logic Audit)** tab wired to real `runHealth()` results displaying pass/warn/fail scorecards, threshold details, and **click-to-focus** jumping straight to offending activities in Simple Gantt. | planned | All 14 DCMA metrics compute from live project state; clicking any failed/warning check's offending activity switches to Simple Gantt and highlights/scrolls to that row. |
| SMW-27 | W5 | S05 | SMW-05 | Live **KPI Dashboard** tab wired to real schedule and earned-value calculations (`CPI`, `SPI`, `SV`, `CV`, Critical %, Total Float histogram, Milestone tracker, S-Curve chart) — zero static stub values. | planned | Dashboard KPIs and charts recompute automatically after any duration, progress, or baseline edit and match Full Mode Dashboard math 1:1. |
| SMW-28 | W5 | S05 | SMW-05 | Live **Timeline** tab mounting Solvarium's interactive Milestone & Phase swimlane view (`TimelineView` / `timelineLayout.js`) with zoom, WBS phase visibility toggles, and click-to-inspect details. | planned | Opening the Timeline tab renders live project phases and milestones with zero console errors and interactive click selection. |
| SMW-29 | W5 | S05 | SMW-05 | Live **Data** tab mounting Solvarium's tabular Data grid (`Activities`, `Relationships`, `Resources`, `Calendars`) with search, sort, and inline edit synced immediately to Gantt and CPM. | planned | Editing a duration or relationship in Simple Data tab immediately updates Gantt bars, Health strip, and Checks without reload. |
| SMW-30 | W5 | S05 | SMW-05 | Per-project persisted tab workspace (open tabs, active tab, pinned tabs, filters) plus working Tab Rename and Pin actions (removing `"not built yet"` stub toasts). | planned | Opening/reordering/pinning/renaming tabs persists per project across page reloads and switching projects restores each project's own tab strip cleanly. |

### Pillar 6 — Actionable Skedy Copilot (Real Workflows + Deterministic Offline Fallback) (`SMW-31`..`SMW-36`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SMW-31 | W6 | S06 | SMW-06 | **6 One-Click Daily Planning Playbooks** in Skedy's left pane: *Check & Fix Logic*, *Level Overloads*, *Update Progress to Data Date*, *What-If Delay Impact / TIA*, *Management Weekly Status Brief*, and *Baseline Variance Review*. | planned | Clicking any of the 6 playbook chips runs immediately against the active project and posts a structured response in the Skedy thread. |
| SMW-32 | W6 | S06 | SMW-06 | Structured **Proposal / Diff Cards** inside Skedy chat displaying exact before/after metrics (Finish date, Duration, Overloads, Activities affected), expandable change list, and inline `Preview` / `Apply` / `Undo` buttons respecting `Ask before changes`. | planned | Mutating playbooks (*Check & Fix Logic*, *Level Overloads*, *Update Progress*, *What-If Delay*) never silently alter `app.project`; clicking `Apply` commits with an undo snapshot and clicking `Undo` reverts cleanly. |
| SMW-33 | W6 | S06 | SMW-06 | **Deterministic Local / Offline Execution Fallback** for all 6 playbooks and core schedule Q&A when no external LLM API key is configured, clearly badged `Skedy · Local Engine` so demos never dead-end. | planned | With zero external API keys configured (and network offline), all 6 playbooks execute deterministically in `< 500ms` with accurate numbers and zero error banners. |
| SMW-34 | W6 | S06 | SMW-06 | **Collapsible & Resizable Left Chat Pane** (`280px`..`520px` drag splitter + 1-click collapse to full-width workspace for client demos) with persisted width and clean geometry at `1024px` and `1600px`. | planned | Dragging the chat splitter resizes smoothly between `280px` and `520px`; collapsing gives 100% width to the active tab with `0` horizontal overflow (`scrollWidth <= innerWidth + 2`). |
| SMW-35 | W6 | S06 | SMW-06 | Preserved and live **Source Chips**, **Take Over / Hand Back / Stop** execution controls, and right-hand **References / Trace** drawer wired to real activities, checks, and report sections. | planned | Clicking a Source chip opens the right References drawer listing the exact cited activity IDs or DCMA checks; clicking an item focuses it in Simple Gantt. |
| SMW-36 | W6 | S06 | SMW-06 | Seamless **Simple ↔ Full State Continuity** (`Simple \| Full` switch, `Ctrl+Shift+M`, and `Open in Full` on any tab) preserving active project, selected activity, active view, baseline, undo stack, and Skedy chat history. | planned | Switching Simple → Full → Simple preserves the exact project, edits, undo history, baseline selection, and Skedy messages with zero data loss or runtime errors. |
