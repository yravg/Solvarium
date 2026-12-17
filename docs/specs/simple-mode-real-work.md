# Spec & Vertical-Slice Plan: Deep Real-Work Use Cases for Solvarium Simple Mode (`SMW37`..`SMW64`)

- **Slug:** `simple-mode-real-work`
- **Stage:** Spekin Stage 1 (Audit, Real-Work Use-Case Architecture, Spec, `/spec-to-canvas` Design Boards, `canvas-states.json`, Disjoint Phase 2 Wave Plan)
- **Branch:** `yravg/simple-mode-real-work-stage1` (branched from `origin/main` `ce4d25cad`)
- **Owner Request:** *"Please help to have a really deep real work use cases for simple mode."*
- **Public-Repo Clean-Room Law:** `yravg/Solvarium` is a **PUBLIC** repository. Every starter blueprint, scenario, resource pool, calendar, baseline, and narrative in this spec and canvas is 100% cleanly authored by Solvarium (or uses Enrico's own approved `MeuPredio` training structure). Zero real client files, zero third-party P6/Spider/MS Project sample files, and zero personal paths/emails appear anywhere.
- **Preservation Law:** Do NOT touch the open project strip (tracked separately) and do NOT regress any existing P6/Spider/MSP/AI Agents (`F215`–`F217`, `F173`, `F206`) or existing Simple Mode (`SMW01`..`SMW36`, `F207`, `F208`) capabilities.

---

## 1. Deep Audit of Existing Simple Mode on `origin/main` (`ce4d25cad`)

### 1.1 What Is Already Built & Working (`SMW01`..`SMW36`, PR #58)
Solvarium's Simple Mode (`header.simple`, toggled via `SimpleSwitch.jsx` or `Ctrl+Shift+M`) routes `App.jsx:738-739` to `SimpleSample.jsx` (read-only Riverside canvas sample) or `SimpleReal.jsx` → `SimpleWorkbench.jsx`. The baseline 6-pillar workbench (`SMW01`..`SMW36`, 36/36 done) already provides:
- **Top Bar & Health Strip (`SimpleTopBar.jsx`):** In-place project switcher (`SIMPLE_DEMOS`), file import (`.xer`/`.xml`/`.xlsx`/`.csv`), `New`, `Snapshot`, `Baseline`, `Undo`/`Redo`, and live KPI strip (Finish, Critical, Overloads, Data Date, `WASM` badge).
- **Simple Gantt (`SimpleGanttTab.jsx`):** `+ Activity`, `+ Milestone`, `+ WBS`, inline edit (Name/Dur/`%`/Preds), `Link`/`Unlink`, quick filter pills (`All`/`Critical`/`Overloaded`/`Delayed`/`2W`/`4W`), `F9` Schedule, Baseline & Spotlight toggles, Classic/Modern + 5 themes.
- **Simple Resources (`SimpleResourcesTab.jsx` + `SimpleCompare.jsx`):** KPI strip, 8-bucket histogram, inline capacity & assign, 1-click WASM leveling, inline `Now ↔ Levelled` (`F208`) diff tab.
- **Simple Reports (`SimpleReportsTab.jsx` + `simpleBrief.js`):** Executive brief preview/HTML/print, 2W/3W/4W lookahead `.xlsx`, S-curve variance `.xlsx`, `.xer`/`.xml`/`.csv`, offline HTML, Copy Link.
- **Live `+` Tabs (`SimpleExtraTabs.jsx`):** DCMA-14 Checks (click-to-focus), KPI Dashboard, Timeline, Data Grid, Pipeline (`F207`).
- **Skedy Left Pane (`SimpleChatPane.jsx` + `simplePlaybooks.js`):** 6 quick playbook buttons, proposal/diff cards, deterministic offline fallback, collapsible/resizable pane.

### 1.2 Real-World Gaps Still Blocking Deep Day-to-Day Work (Verified in Source)

| # | Gap / Defect | Exact Source Evidence | Real-World Impact on Planners / Site Managers |
|---|---|---|---|
| G1 | **No Real-Work Home / Guided Workflows Hub & Toy `New Project`** | `SimpleWorkbench.jsx:171-188` (`handleNewProject` creates a 2-row toy: `M1000` + `A1010`); `demoEpciTi.js:3-8` (only `epci-ti` is deep; `mfg` 18 acts & `surgery` 16 acts are shallow legacy toys) | Opening Simple Mode drops users straight into a raw grid with no guided entry for real weekly/daily jobs and no realistic multi-industry blueprints (Turnaround, Building Fit-Out/MEP, Enterprise IT Go-Live). |
| G2 | **No Data Date Advance or Real Weekly Site Statusing UI** | `SimpleGanttTab.jsx:121-171` (zero Data Date picker despite `SMW11`); `simplePlaybooks.js:92-118` (`pb-prog` blindly computes proportional `%` on a static `project.dataDate`) | A site engineer cannot advance Data Date (+7d to next Friday), log Actual Start / Actual Finish / Remaining Duration for due-this-week work, catch out-of-sequence progress, or see which critical tasks slipped vs Baseline. |
| G3 | **No Interactive What-If / Recovery Lab** | `simplePlaybooks.js:120-138` (`pb-tia` hardcodes `+10d` on `critList[0]`) | When a finish date slips, a planner cannot test real recovery levers (crash duration, overlap via `SS`+lag, switch `5d` → `6d`/`24-7` calendar, or resolve crew bottlenecks) with exact Rust CPM before/after Finish, Days Saved, and Cost Delta before applying. |
| G4 | **No Simple Change Order / Delay Impact (Simple TIA) Flow** | Absent across `app/src/views/simple/*` | A project engineer cannot insert a named Change/Delay Event (e.g. `VO-04 Steel Mill Slip +12d`), link it to affected activities, measure exact Rust CPM milestone & project push, and export a clean 1-page Impact Summary without mutating the live plan. |
| G5 | **Abstract `P1..P8` Resource Buckets & No Plain-English Mitigation Compare** | `SimpleResourcesTab.jsx:26-46` (`label: 'P' + (b + 1)`), no overload alert banner, no `Add +N Crew vs Level` trade-off | Site leads see `P3` instead of `"Wk 6 (20-Jul)"`, get no plain-English bottleneck callout (`"Welding Crew 150% (18/12) — driving A2020, A2030"`), and cannot compare hiring +2 crew vs leveling finish slip side-by-side. |
| G6 | **Thin Status Brief & Disconnected from `F217` Chat / `F206` Playbooks** | `SimpleReportsTab.jsx:158-181` (no RAG health badge, no Top-3 Risks, no Milestone Variance table, no embedded 3W lookahead, no SVG S-curve, no 6W horizon, no Copy for Excel, no `F217`/`F206` bridge) | A boss/client weekly status pack still requires manual Excel/Word rework, and Simple Mode cannot jump into the new `F217` Schedule Chat or `F206` 29+ Playbooks with project context. |
| G7 | **Persisted Snapshot Reload Bug** | `SimpleWorkbench.jsx:207` (`writeJson(..., next.map(x => ({ ...x, data: undefined })))`) | Saving a snapshot works in-memory, but after a browser reload `sn.data` is `undefined` so clicking Restore silently does nothing. |

---

## 2. Clean-Room Real-Work Starter Blueprints (4 Industry Scenarios)

All 4 blueprints live in `app/src/data/simpleBlueprints.js` (reusing `buildEpciTiDemo()` from `demoEpciTi.js` for #1), 100% cleanly authored by Solvarium with realistic WBS, `FS`/`SS`/`FF` + lags, multi-calendars, baselines, crew limits, intentional real-world bottlenecks, and realistic cost rates:

| # | Blueprint Key & Name | Industry | Size & WBS | Calendars | Resources & Built-In Real Bottleneck | Real-Work Storyline |
|---|---|---|---|---|---|---|
| 1 | `epci-ti` · **North Star Offshore EPCI & T&I** | Offshore / EPCI | 42 acts · 4 phases (Eng/Proc, Fab/Loadout, Offshore T&I, Hook-up) | `wd5` (5d Yard), `all7` (24/7 Offshore) | `WELD-CRW` (12/d, peak 18), `CRN-400T` (2/d, peak 3), `HLV-VES` (1/d), `HUC-CRW` (16/d) | Yard welding/crane crunch ahead of Sailaway & HLV weather window; Data Date Day 26 (+11d slip vs BL). |
| 2 | `meupredio-fitout` · **MeuPredio Commercial Fit-Out & MEP Handover** | Building / Fit-Out | 38 acts · 5 phases (Site Prep, Core/Partitions, MEP Rough-In, Finishes/T&C, Statutory Handover) | `wd5` (5d Standard), `wd6` (6d Site Overtime) | `MEP-CREW` (8/d, peak 12), `FIT-CREW` (10/d), `QA-COMM` (4/d), `HOIST-1` (1/d) | Floor 3–5 HVAC & electrical rough-in clash before ceiling closure; tenant handover milestone at risk (+6d). |
| 3 | `plant-turnaround` · **Alumina Refinery 21-Day Plant Turnaround** | Industrial Shutdown | 36 acts · 4 phases (Pre-TA Prep, Blind & Open, Critical Repairs/Tie-Ins, Hydrotest & Start-Up) | `wd5` (Pre-TA), `all7` (24/7 Shift TA) | `BOIL-CRW` (14/d, peak 20), `CRN-250T` (2/d, peak 3), `NDT-TEAM` (4/d), `OPS-ISO` (6/d) | Tight 21-day oil-to-oil window; reactor vessel weld & exchanger bundle pull overload Boilermakers & 250T crane. |
| 4 | `erp-golive` · **Apex ERP Enterprise Go-Live & Cutover** | Software / IT Delivery | 34 acts · 4 phases (Discovery & Data, Build & Integrations, UAT & Training, 72h Cutover & Hypercare) | `wd5` (5d Sprint), `cutover72` (72h Weekend Cutover) | `DATA-ENG` (4/d, peak 6), `ERP-DEV` (6/d), `QA-UAT` (5/d), `OPS-CUT` (6/d) | Legacy billing migration + payroll integration slip threatens Q3 Go-Live weekend freeze. |

---

## 3. Permanent Screen IDs & Rust/Engine Architecture

### 3.1 Permanent Workspace Screen Registry (`app/scripts/fid-lock.json`)
- Highest locked screen ID on `origin/main`: **`F217`** (`Schedule Chat`).
- **New permanent screen IDs** (locked via `node app/scripts/test-fid-lock.mjs --lock` in Phase 2 Wave B, supporting floating window, favourite star, and `r=F<n>` URL persistence when opened via `Open in Full`):
  - **`F218`** — **`Simple Workflows & Progress Update`** (Weekly Site Progress Update, Data Date Advance & 2W/3W/6W Field Look-Ahead; opens natively as a tab inside Simple Mode and as a floatable workspace window in Full Mode).
  - **`F219`** — **`What-If Recovery & Delay Impact`** (4-Lever Recovery Sandbox & Simple Change Order TIA; opens natively as a tab inside Simple Mode and as a floatable workspace window in Full Mode).
- **In-place integrations (no new F-IDs needed):**
  - Simple Mode Home / Workflows Hub & Blueprint Picker (`S07`) runs natively as the `Home` / `Workflows` tab inside `SimpleWorkbench.jsx`.
  - Plain-English Crew Mitigation & 1-Page Status Pack (`S10`) upgrades `SimpleResourcesTab.jsx`, `SimpleReportsTab.jsx`, and `simpleBrief.js` in place and bridges directly into existing **`F217` (Schedule Chat)** and **`F206` (Skills / 29+ Playbooks)**.

### 3.2 Pure-Core & Rust WASM Engine Seams (Zero Mocked Numbers)
Every calculation routes through Solvarium's real `engineApi` (`solvarium-wasm` Rust P6 CPM / Leveling with JS parity fallback):
1. **`app/src/data/simpleBlueprints.js`** — Clean-room blueprint factory for all 4 scenarios (`epci-ti`, `meupredio-fitout`, `plant-turnaround`, `erp-golive`) + `createPlanFromWizard(opts)` (custom start date, target finish, default calendar `wd5`/`wd6`/`all7`, crew limits, auto-baseline lock).
2. **`app/src/workspace/logic/simpleProgress.js`** — Pure weekly statusing core: `buildPeriodUpdateQueue(project, cpm, nextDD, startISO)`, `applyProgressUpdates(project, edits, nextDD)` (Actual Start, Actual Finish, Remaining Duration, `% Complete`, out-of-sequence detector), `computeSlipDrivers(project, baseCpm, nextCpm)`, and `buildFieldLookahead(project, cpm, startISO, horizonDays, groupBy)` supporting `14d` / `21d` / `42d` (`2W`/`3W`/`6W`) + TSV/Excel clipboard formatter.
3. **`app/src/workspace/logic/simpleWhatIf.js`** — Pure sandboxed simulation core (always clones `project`, never mutates live state until explicit `Apply`):
   - `runRecoveryLab(project, baseCpm, schedule, levers)` supporting 4 real levers: `crash` (duration reduction + overtime cost delta), `fastTrack` (`FS` → `SS` + lag overlap with cycle check), `calendarShift` (`wd5` → `wd6`/`all7`), and `levelCrew` (`schedule.levelAsync`). Returns exact `{ finishBefore, finishAfter, daysSaved, costDelta, peakBefore, peakAfter, affected[], nextProject, nextCpm }`.
   - `runSimpleTia(project, baseCpm, schedule, event)` inserting a named Delay / Change Event (`{ id, name, dur, linkToIds[], type, lag }`) on a clone, computing exact Rust CPM `{ finishBefore, finishAfter, deltaDays, milestonesMoved[], newCriticalIds[], nextProject, nextCpm }` + printable 1-page Delay Impact HTML.
4. **`app/src/workspace/logic/simpleMitigation.js`** — Pure calendar-week resource bucketing (`buildCalendarWeekLoad(project, cpm, startISO)`) replacing abstract `P1..P8` with real `"Wk N (DD-Mon)"` dates, plain-English bottleneck alerts, and side-by-side `compareMitigations(project, baseCpm, schedule, resId, addUnits)` (`Add +N Crew` vs `Level via WASM`).
5. **`app/src/analysis/reports/simpleBrief.js` (upgrade)** — Adds RAG Health computation (`On Track` / `At Risk` / `Late`), Top 3 Risks/Delays with plain-English root cause, Key Milestones Variance table, embedded 3W Look-Ahead, deterministic inline SVG S-Curve (Planned vs Earned), and plain-text/TSV **Copy for Email / Excel** builder.

---

## 4. Coverage Matrix (`SMW37`..`SMW64` → 4 New Boards `SMW-07`..`SMW-10`)

> `SMW01`..`SMW36` (Boards `SMW-01`..`SMW-06`, Screens `S01`..`S06`) remain 100% preserved in `docs/requirements/simple-mode-real-work.prd.md` and `boards-p1.mjs` / `boards-p2.mjs`. The 28 new deep real-work requirements below append cleanly as `SMW37`..`SMW64` across 4 new boards (`SMW-07`..`SMW-10`, Screens `S07`..`S10`).

| Feature ID | Requirement Summary | Screen ID | Board File | Status Today | Build Wave | Primary `data-testid` |
|---|---|---|---|---|---|---|
| `SMW37` | Simple Mode Real-Work Home & 6 Guided Workflow Launcher Cards (Start/Plan, Weekly Update, What-If Recovery, Crew Check, Delay Impact TIA, Status Pack) | `S07` | `SMW-07-home-blueprints.dc.html` | `new` | Wave A | `smw-home-tab` |
| `SMW38` | 4 Deep Clean-Room Industry Starter Blueprints (`epci-ti`, `meupredio-fitout`, `plant-turnaround`, `erp-golive`) with real WBS, calendars, crew bottlenecks & baselines | `S07` | `SMW-07-home-blueprints.dc.html` | `partial` | Wave A | `smw-blueprint-grid` |
| `SMW39` | Guided **Plan & Baseline from Scratch** Wizard (pick blueprint or structured phases, set Start Date, Target Finish, Calendar `5d`/`6d`/`24-7`, Crew Limits) | `S07` | `SMW-07-home-blueprints.dc.html` | `new` | Wave A | `smw-plan-wizard` |
| `SMW40` | Inline Calendar Picker (`5d` / `6d` / `24-7` / `Cutover`) in Simple Gantt & Wizard so crews/phases follow real shift calendars | `S07` | `SMW-07-home-blueprints.dc.html` | `new` | Wave A | `smw-cal-picker` |
| `SMW41` | 1-Click Auto Critical Path Check & Lock Baseline step inside Plan Wizard confirming Finish vs Target Date via Rust CPM | `S07` | `SMW-07-home-blueprints.dc.html` | `new` | Wave A | `smw-wizard-lock-bl` |
| `SMW42` | Fix persisted Snapshot storage (`SimpleWorkbench.jsx:207`) so saved snapshots serialize compact project payloads and restore cleanly across browser reloads | `S07` | `SMW-07-home-blueprints.dc.html` | `partial` | Wave A | `smw-snapshot-restore` |
| `SMW43` | Compact Top-Bar `Workflows` Quick-Jump menu keeping all 6 guided real-work flows 1 click away from any Simple Mode tab | `S07` | `SMW-07-home-blueprints.dc.html` | `new` | Wave A | `smw-workflows-menu` |
| `SMW44` | Interactive **Data Date Advance** control (`+7d Next Week`, `+14d`, or date picker) in Weekly Progress Update (`F218`) and Simple Gantt toolbar | `S08` | `SMW-08-weekly-progress-lookahead.dc.html` | `new` | Wave B | `smw-dd-advance` |
| `SMW45` | Guided **Active & Due-This-Week Statusing Table** with inline Actual Start, Actual Finish, Remaining Duration, and `% Complete` inputs | `S08` | `SMW-08-weekly-progress-lookahead.dc.html` | `new` | Wave B | `smw-progress-table` |
| `SMW46` | 1-Click `Mark On-Track` bulk helper for un-flagged due tasks plus automatic `Behind Schedule` & `Out-of-Sequence` status badges | `S08` | `SMW-08-weekly-progress-lookahead.dc.html` | `new` | Wave B | `smw-mark-ontrack` |
| `SMW47` | Live Rust CPM **Slipped Critical & Near-Critical Highlight** comparing updated forecast vs Baseline with driving predecessor callout | `S08` | `SMW-08-weekly-progress-lookahead.dc.html` | `new` | Wave B | `smw-slip-drivers` |
| `SMW48` | Interactive **2W / 3W / 6W Field Look-Ahead** (`14d`/`21d`/`42d`) grouped by Phase/WBS or Crew/Trade with status & float badges | `S08` | `SMW-08-weekly-progress-lookahead.dc.html` | `partial` | Wave B | `smw-lookahead-panel` |
| `SMW49` | 1-Click **Copy Look-Ahead for Excel** (TSV clipboard with plain-HTTP `textarea` fallback) alongside Print/PDF & `.xlsx` export | `S08` | `SMW-08-weekly-progress-lookahead.dc.html` | `new` | Wave B | `smw-lookahead-copy` |
| `SMW50` | Permanent workspace window **`F218`** (`Simple Workflows & Progress Update`) with floating window, favourite star, and `r=F218` URL persistence via `Open in Full` | `S08` | `SMW-08-weekly-progress-lookahead.dc.html` | `new` | Wave B | `smw-f218-open-full` |
| `SMW51` | Sandboxed **Recovery & What-If Lab** (`F219`) cloning `app.project` so live schedule never mutates until explicit `Apply to Schedule` | `S09` | `SMW-09-whatif-recovery-tia.dc.html` | `new` | Wave B | `smw-whatif-lab` |
| `SMW52` | 4 Real Recovery Levers on any critical/near-critical task: Crash Duration, Fast-Track (`SS`+Lag), Calendar Shift (`5d`→`6d`/`24-7`), and Level Crew Bottleneck | `S09` | `SMW-09-whatif-recovery-tia.dc.html` | `new` | Wave B | `smw-recovery-levers` |
| `SMW53` | Live Rust CPM **Before vs After Recovery Scorecard** (Finish Date, Days Saved, Cost Delta, Peak Crew, New Critical Path) + Undo-safe `Apply` / `Discard` | `S09` | `SMW-09-whatif-recovery-tia.dc.html` | `new` | Wave B | `smw-recovery-scorecard` |
| `SMW54` | **Simple Change Order / Delay Impact (TIA) Builder**: enter named Event (`VO-04`, duration, link type `FS`/`SS` + lag, 1+ impacted activities) | `S09` | `SMW-09-whatif-recovery-tia.dc.html` | `partial` | Wave B | `smw-tia-builder` |
| `SMW55` | Exact Rust CPM **Milestone & Project Impact Table** showing Baseline, Pre-Event Forecast, Post-Event Forecast, Days Pushed, and Critical Path Shift | `S09` | `SMW-09-whatif-recovery-tia.dc.html` | `new` | Wave B | `smw-tia-impact-table` |
| `SMW56` | 1-Click **Export 1-Page Delay Impact Summary** (Print/PDF/HTML/Copy) + `Keep Event in Schedule` (undo-safe) or `Discard` | `S09` | `SMW-09-whatif-recovery-tia.dc.html` | `new` | Wave B | `smw-tia-export` |
| `SMW57` | Permanent workspace window **`F219`** (`What-If Recovery & Delay Impact`) with floating window, favourite star, and `r=F219` URL persistence via `Open in Full` | `S09` | `SMW-09-whatif-recovery-tia.dc.html` | `new` | Wave B | `smw-f219-open-full` |
| `SMW58` | Real **Calendar-Week Resource Histogram** (`Wk 1 (15-Jun)`..`Wk N`) replacing abstract `P1..P8` labels with click-to-inspect concurrent driving tasks | `S10` | `SMW-10-crew-mitigation-status-pack.dc.html` | `partial` | Wave C | `smw-res-cal-hist` |
| `SMW59` | Plain-English **Crew & Equipment Bottleneck Alert Banner** (e.g. `"Welding Crew overloaded 150% (18/12) in Wk 6 (20-Jul) — driving A2020, A2030, A2040"`) | `S10` | `SMW-10-crew-mitigation-status-pack.dc.html` | `new` | Wave C | `smw-crew-alert` |
| `SMW60` | Side-by-Side **Crew Mitigation Compare** (`Add +N Crew` vs `Level Schedule via WASM`) showing exact Finish Date, Overloads, and Cost Delta before `Apply` / `Undo` | `S10` | `SMW-10-crew-mitigation-status-pack.dc.html` | `new` | Wave C | `smw-mitigation-compare` |
| `SMW61` | Upgraded **1-Page Boss / Client Weekly Status Pack** with RAG Health Badge (`On Track` / `At Risk` / `Late`), Finish vs BL, and **Top 3 Risks & Delays** | `S10` | `SMW-10-crew-mitigation-status-pack.dc.html` | `partial` | Wave C | `smw-status-pack` |
| `SMW62` | Embedded **Key Milestones Variance Table**, **3-Week Look-Ahead Digest**, and deterministic inline **SVG S-Curve** (Planned vs Earned) inside the 1-Page Status Pack | `S10` | `SMW-10-crew-mitigation-status-pack.dc.html` | `new` | Wave C | `smw-status-scurve` |
| `SMW63` | 1-Click **Copy Status Summary for Email / Excel** (plain-HTTP `textarea` fallback) alongside Print/PDF, Offline HTML, and `.xlsx` export | `S10` | `SMW-10-crew-mitigation-status-pack.dc.html` | `new` | Wave C | `smw-status-copy` |
| `SMW64` | 1-Click **"Ask Skedy" Bridge** from Status Pack & Workflows launching `F217` Schedule Chat and `F206` 29+ Playbooks pre-seeded with active Simple Mode context | `S10` | `SMW-10-crew-mitigation-status-pack.dc.html` | `new` | Wave C | `smw-ask-skedy-bridge` |

---

## 5. Disjoint Phase 2 Implementation Wave Plan

Each wave owns a disjoint set of files so parallel or sequential workers never collide:

| Wave | Scope & Feature IDs | Primary Files Owned | Verification Gate |
|---|---|---|---|
| **Wave A** | Real-Work Home, 4 Clean-Room Blueprints, Plan-from-Scratch Wizard, Calendar Picker, Snapshot Reload Fix (`SMW37`..`SMW43`) | `app/src/data/simpleBlueprints.js`, `app/src/views/simple/SimpleHomeTab.jsx`, `app/src/views/simple/SimpleTopBar.jsx`, `app/src/views/simple/SimpleGanttTab.jsx`, `app/src/views/simple/SimpleWorkbench.jsx`, `app/scripts/test-simple-blueprints.mjs` | Unit tests for all 4 blueprints (CPM + overloads + zero client names), snapshot reload persistence test, `test:design-tokens`, `typecheck`, `build` |
| **Wave B** | Weekly Site Progress Update (`F218`) + 2W/3W/6W Look-Ahead + Recovery What-If Lab & Simple TIA (`F219`) (`SMW44`..`SMW57`) | `app/src/workspace/logic/simpleProgress.js`, `app/src/workspace/logic/simpleWhatIf.js`, `app/src/views/simple/SimpleProgressTab.jsx`, `app/src/views/simple/SimpleWhatIfTab.jsx`, `app/src/workspace/features/F218.js`, `F219.js`, `app/src/workspace/windows/F218Window.jsx`, `F219Window.jsx`, `app/scripts/fid-lock.json`, `app/scripts/test-simple-workflows.mjs` | Rust WASM parity tests on progress/recovery/TIA math, `test:fid-lock`, `test:design-tokens`, `typecheck`, `build` |
| **Wave C** | Calendar-Week Resource Mitigation Compare + 1-Page Boss/Client Status Pack + `F217`/`F206` Bridge + Full Playwright E2E (`SMW58`..`SMW64`) | `app/src/workspace/logic/simpleMitigation.js`, `app/src/views/simple/SimpleResourcesTab.jsx`, `app/src/views/simple/SimpleReportsTab.jsx`, `app/src/analysis/reports/simpleBrief.js`, `app/scripts/test-simple-real-work-e2e.mjs` | Full Playwright E2E across all 4 blueprints & 6 workflows at `1440×900` + `1024×768` (`0` page errors, `0` overflow, real DOM/KPI/export assertions), `test:rules`, `build` |
