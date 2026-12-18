# Spec: Simplify Navigation (No-"More" Progressive Disclosure)

Date: 2026-12-18  
Status: **Owner Review (Spec-to-Canvas Boards)** — no app code changes until owner selects an option.  
Boards: [`docs/design/simplify-2026-12-18/nav-index.html`](../design/simplify-2026-12-18/nav-index.html)  
State Manifest: [`docs/design/simplify-2026-12-18/nav-canvas-states.json`](../design/simplify-2026-12-18/nav-canvas-states.json)

## 1. Problem & Baseline Measurements (Live Desk `https://solvarium.tail314bf8.ts.net/demo`)

Planners opening Solvarium for the first time hit visual overload before they can complete a basic scheduling job:

| Surface & Viewport | Total Visible Controls | Header Controls | Ribbon Controls | Left Rail Icons | Top Group Tabs | Overflow-X |
|---|---:|---:|---:|---:|---:|---:|
| Home (`1440×900`) | 148 | 48 | 0 | 20 (+4 rail) | 10 | 0 px |
| Activity Gantt (`1440×900`) | 202 | 83 | 35 | 20 (+4 rail) | 10 | 0 px |
| Home (`390×844`) | 49 | 15 | 0 | 0 (drawer) | 5 bottom | 0 px |
| Activity Gantt (`390×844`) | 33 | 15 | 0 | 0 (drawer) | 5 bottom | 0 px |

### Current Navigation Inventory
- **23 screens** (19 `MAIN_TABS` + 4 `LAB_TABS`) in **10 top group tabs** (`Home`, `Plan`, `Schedule`, `Analyse`, `Report`, `Assist`, `Add-ins`, `Community`, `Teams`, `Learn`) (`app/src/workspace/logic/headerNav.js`).
- **20 icon-only buttons** stacked vertically in the left favourites rail (`SPIDER_STRIP` in `app/src/workspace/logic/favs.js`).
- **35 ribbon buttons** across 5 clusters on Gantt (`Screens`, `Edit`, `Calculate`, `Layout`, `Display`) (`app/src/workspace/shell/Ribbon.jsx`).
- **4 workspace modes** (`Solvarium`, `Primavera P6`, `Spider Project`, `PlanLab`) plus `Simple | Full` toggle (`app/src/workspace/logic/modes.js`, `SimpleSwitch.jsx`).
- **Global search**: `Ctrl+K` Command Palette (`app/src/workspace/quick/Palette.jsx`).

## 2. Owner Constraint, Aside Usability Findings (S2 / S5 / S6) & Design Principles

- **Do NOT bury features behind a generic "More" menu**: owner concern is that features hidden under "More" will never be discovered or used.
- **Independent Aside Usability Findings (`~/Documents/AsideReviews/solvarium-usability-2026-12-18/`)**:
  - **S2 (Missing Baseline / Progress / Look-Ahead entry points):** A P6 planner could not find *baseline*, *progress update*, or *look-ahead* from Home or Gantt — the words never appear on those surfaces and progress lives only inside Activity Details fields. **Fix:** Surface explicit *Baselines (F209)*, *Weekly Progress (F218)*, and *Look-Ahead* controls directly on Home and Gantt (and in the daily left rail).
  - **S5 (Report tab — Recent exports below the fold at `y=1161`):** On the Report tab, Print Preview and PDF are visible while *Recent exports* is pushed below the fold (`y=1161`). **Fix:** Place *Recent exports* above the fold (`y < 320`) beside Print Preview / PDF / Excel Look-Ahead inside the Reports header/ribbon strip.
  - **S6 (Label-to-destination mismatch & undefined `SolvaHealth`):** Ribbon labels (`Plan` / `Schedule` / `Analyse` / `Assist`) disagree with what they open (`Projects` / `Gantt` / `SolvaHealth` / `Agent`), and `SolvaHealth` is never defined. **Fix:** Align every top group label 1-to-1 with its destination in plain planner English (`Projects`, `Gantt & Schedule`, `Quality & Risk`, `Reports & Exports`, `AI & Tools`) and replace `SolvaHealth` with `Schedule Quality (DCMA)`.
- **Zero features deleted**: every permanent `F<n>` screen, `#tab=`, `G+letter`, `Alt+Shift+1..0`, and `Ctrl+K` entry stays reachable (`test-fid-lock.mjs`, `test-nav-ia.mjs`).
- **One clear primary action per screen** (`Level now` / `Schedule F9`), consistent control placement, plain planner English (with P6 / MS Project / Spider equivalents).
- **Keep onboarding, tours, and `?` help anchors working** (`test-onboarding.mjs`, `test-planner-onboarding.mjs`).

## 3. Options Matrix (`S01`–`S03`, `NAV01`–`NAV12`)

| Screen | Option | Strategy (No "More" Graveyard) | Feature IDs | First-Load Experience | How Planner Finds Advanced Features |
|---|---|---|---|---|---|
| `S01` | **Option A** | Task-Based Home + Search-First Command Bar + Smart Role Defaults | `NAV01`–`NAV04` | 6 large task entry cards ("Build/Import", "Update Progress", "Critical Path & Delays", "Level Crews", "Status Report", "Explore All 10 Areas") + centered Command Bar (`Ctrl+K`) | Live Command Bar matches P6/MSP/Spider terms & F-numbers immediately; visible 10-area directory strip sits directly below task cards with `NEW` & `Suggested` badges |
| `S02` | **Option B (Recommended)** | Grouped Labelled Ribbons (6 Plain-English Groups) + Contextual Selection Toolbar + Inline "Suggested Next Action" | `NAV05`–`NAV08` | 6 visible named groups (`Home`, `Plan`, `Schedule`, `Analyse`, `Reports`, `Help & Tools`) + calm 1-action top bar + 7-icon daily rail with visible `All 20 tools` pin toggle; row edit/link/assign controls appear in a contextual bar when an activity is selected | Every advanced tool (Monte Carlo `F66`, DCMA `F85`, Forensics, Global Change `F211`, Add-ins, Teams) lives visibly inside a named group with plain labels + P6 equivalents, plus inline `Next:` action chips and `Ctrl+K` |
| `S03` | **Option C** | Role-Adaptive Workspace Shell (P6 / MS Project / Spider / New) + Inline "Also in Solvarium" Discovery Strip | `NAV09`–`NAV12` | Top bar & rail adapt immediately to the planner's chosen role (P6 menus & terms, MSP tabs, Spider strip, or New Planner 5-step guided bar) | Visual **All Capabilities Directory** button (grouped by planner job, never a flat "More" dropdown) + inline role-specific "Also in Solvarium" pills (e.g. `NEW · SolvaLevel AIRL`, `DCMA 14-Point`) + `Ctrl+K` |

### Feature List (`NAV01`–`NAV12`)

| ID | Screen | Requirement | Status |
|---|---|---|---|
| `NAV01` | `S01` | Task-based Home landing with 6 daily planner job cards | New |
| `NAV02` | `S01` | Centered Search-First Command Bar (`Ctrl+K`) matching P6/MSP/Spider terms & `F<n>` | Partial (exists as top-right `SearchButton` -> `Palette.jsx`; missing prominent Home placement & P6 synonym preview) |
| `NAV03` | `S01` | Smart role defaults (P6 / MSP / Spider / New) reordering task cards & labels | Partial (exists as `plannerOnboarding.js` role store; missing Home task-card adaptation) |
| `NAV04` | `S01` | Visible 10-area capability directory with `NEW` & `Suggested` badges (no "More" menu) | New |
| `NAV05` | `S02` | 6 plain-English, mode-aware workspace groups (`Home`, `Plan`, `Schedule`, `Analyse`, `Reports`, `Help & Tools`) | Partial (exists as 10 groups in `headerNav.js`; missing 6-group plain-English consolidation with P6/Spider labels) |
| `NAV06` | `S02` | Contextual Selection Toolbar on Gantt/Activities (edit/link/assign appear on row selection) | New |
| `NAV07` | `S02` | Inline "Suggested next action" strip + `NEW` discoverability badges in labelled ribbons | New |
| `NAV08` | `S02` | Daily 7-tool left rail with visible `Expand all 20 tools` pin toggle (preserves tour anchors) | Partial (exists as 20-icon `SPIDER_STRIP` in `Favs.jsx`; missing 7-tool daily default + inline expand toggle) |
| `NAV09` | `S03` | Role-adaptive top shell (P6 / MSP / Spider / New presets switchable in 1 click) | Partial (exists as `ModeSwitch.jsx` + `p6mode/Bar.jsx`; missing MSP & New Planner presets) |
| `NAV10` | `S03` | Inline "Also in Solvarium" discovery pills highlighting advanced tools in context | New |
| `NAV11` | `S03` | Visual "All Capabilities" job-grouped index drawer (replaces flat "More" menu) | New |
| `NAV12` | `S03` | Persistent per-user shell preference with instant role/view switch | Partial (exists in `panels.js` `header.mode`; missing role-preset binding) |

## 4. Round 2 — Classic Desktop Menubar + Toolbar Options (`S04`–`S06`, `NAV13`–`NAV24`)

Per owner feedback on Round 1 ("all not good because normally we have menubar and toolbar, what you did make it too simple"): planners expect a classic desktop scheduling shell (full 10-menu **Menubar** + full **Toolbar**, like Primavera P6, MS Project, and Spider Project). Simplicity comes from crisp organisation and clear naming — never from removing chrome or hiding features behind "More".

| Screen | Option | Style | Feature IDs | Menubar + Toolbar | Aside S2 / S5 / S6 | Self-Contained HTML Board (Base64 Inlined) |
|---|---|---|---|---|---|---|
| `S04` | **Option D** | Primavera P6-Style | `NAV13`–`NAV16` | Full 10-menu bar (`File..Help`, all 209 `F<n>`) + 1 compact coloured-icon toolbar with tooltips & hotkeys (`F9`, `Shift+F9`, `F209`, `F218`) | Toolbar pins `F209` Baselines, `F218` Progress, `3W` Look-Ahead, `DCMA` Quality (replaces `SolvaHealth`), and Recent Exports | `docs/design/simplify-2026-12-18/nav-S04-p6-menubar-toolbar.dc.html` |
| `S05` | **Option E (Recommended)** | MS Project-Style | `NAV17`–`NAV20` | Full 10-menu bar (`File..Help`, all 209 `F<n>`) + 5 labelled toolbar groups (**coloured icon + short text**) + `Customize...` | Dedicated `Tracking` group (`Baselines`, `Update Progress`, `Look-Ahead`) + `Quality & Reports` group (`DCMA Check`, `Reports`, `Recent Exports (3)` above fold) | `docs/design/simplify-2026-12-18/nav-S05-msp-menubar-labelled-toolbar.dc.html` |
| `S06` | **Option F** | Spider-Style | `NAV21`–`NAV24` | Full 10-menu bar (`File..Help`, all 209 `F<n>`) + 2 toolbar rows (**Row 1 Standard** + **Row 2 View-Specific**) + right-click activity context menu | Row 1 Standard pins Baselines, Progress, Look-Ahead & Recent Exports on every screen; right-click menu adds fast row editing | `docs/design/simplify-2026-12-18/nav-S06-spider-menubar-two-toolbars.dc.html` |

## 5. Recommendation

**Recommended: Option E (`S05` — MS Project-Style Full Menubar + Labelled Toolbar Groups + Customize).**  
*One-line reason:* Gives planners the full classic desktop menubar (all 209 F-numbers in 10 familiar menus) plus a labelled icon+text toolbar that eliminates cryptic icon guesswork and solves Aside S2 (Baselines/Progress/Look-Ahead), S5 (Recent Exports above the fold), and S6 (plain aligned labels) immediately.
