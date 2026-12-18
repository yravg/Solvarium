# Core Planner Screens Polish — Short Spec (Owner Review)

Date: 2026-12-18  
Status: **Draft for owner review (no app code changed yet)**  
Audit source: `docs/ux/core-screens-audit-2026-12-18.md`  
Design boards: `docs/design/simplify-2026-12-18/core-screens/index.html` (`S01`–`S04`)  
State manifest: `docs/design/simplify-2026-12-18/core-screens/canvas-states.json`

---

## 1. Design Principle (Owner Feedback, 2026-12-18)

> **Simplify without hiding features behind "More".**  
> Every existing scheduling feature stays discoverable and reachable without burying controls in a generic overflow drawer. Instead of hiding tools, each option below reduces cognitive load through **labelled grouping**, **contextual surfacing on selection**, **smart role defaults**, or **search-first inline discoverability**.

Hard constraints:
- Every permanent `F<n>` screen ID remains reachable (`fid-lock` test, `Ctrl+K`, menus).
- Zero features removed; zero raw hex / raw px outside design tokens.
- Existing onboarding checklists, guided tour selectors, and `?` help popovers remain intact.
- Scope stays strictly inside the core screens (`GanttTab`, `DataTab`, `InspectorBody`/`InspectorPanel`, and their status bars) — top shell/menus belong to `simplify-nav`.

---

## 2. Screen & Feature Matrix (`S##` / `CSP###`)

| Screen ID | Board File | Real App Screen | Feature IDs | Recommended Option | One-Line Reason |
|---|---|---|---|---|---|
| **S01** | `project/S01-gantt-toolbar-and-status.dc.html` | Activity Gantt (`#tab=gantt`) | `CSP01`–`CSP04`, `CSP15` | **Option A — Grouped Labelled Zones + Track (Aside S2)** | Keeps every Gantt tool plus visible Baseline / Update Progress / Look-Ahead buttons in 5 scannable 28 px zones — zero "More" menu. |
| **S02** | `project/S02-data-table-and-toolbar.dc.html` | Activity Table (`#tab=data`) | `CSP05`, `CSP06`, `CSP07`, `CSP08` | **Option A — Single-Row Toolbar + Role Column Presets** | Collapses 97 px of wrapped controls into one 36 px bar and raises row height from 25 px to 32 px while keeping `P6 Progress` and `PERT & Crash` 1 click apart. |
| **S03** | `project/S03-activity-inspector.dc.html` | Activity Inspector (`U04` docked & floating) | `CSP09`, `CSP10`, `CSP11`, `CSP12` | **Option A — 5 Named Sections + Counted Advanced Disclosure** | Replaces 10 fragmented/duplicate cards with 5 planner-native sections (`Overview / Dates / Relationships / Resources / Progress`) plus a counted `Advanced (Codes · UDFs · P6)` header so nothing disappears. |
| **S04** | `project/S04-unified-status-and-mobile.dc.html` | Status Bar (`.gt-foot` / `.dta-foot`) & Mobile (`390×844`) | `CSP13`, `CSP14` | **Option A — 3-Metric Persistent Status Strip** | Puts `Data Date` (clickable → `F218`), `Project Finish`, and `Critical Count` (clickable → critical filter) in the exact same position on both Gantt and Data tabs, with 0 overflow at `390×844`. |
| **S05** | `project/S05-report-and-ribbon-clarity.dc.html` | Report Tab (`Reports.jsx`) & Classic Menubar / SolvaHealth (Aside S5/S6) | `CSP16`, `CSP17` | **Option A — 2-Column Report + Classic Menubar** | Brings `Recent exports` above the fold (`y=180` vs `y=1161`) and aligns classic menubar + defines SolvaHealth inline. |
| **S06** | `project/S06-planner-workflow-bar.dc.html` | Planner Workflow Bar (`ol.sp-stl`) + `Old UI / New UI` Toggle (`1440×900` & `390×844`) | `CSP18`–`CSP21` | **Option A — Full-Width Numbered Stages (`ol.sp-stl`)** | Gives planners a 01→07 end-to-end roadmap with live schedule status directly below the full classic menubar + labelled toolbar + persistent `Old UI / New UI` toggle. |

---

## 3. Feature Registry (`CSP01`–`CSP14`)

| ID | Screen | Status | Summary |
|---|---|---|---|
| `CSP01` | `S01` | `new` | Group Gantt toolbar into 4 labelled zones (`View`, `Highlight`, `Zoom`, `Tools`) with uniform `28 px` control height — no "More" menu. |
| `CSP02` | `S01` | `partial` | Upgrade Gantt `.gt-foot` status bar to always display Data Date, Project Finish, and Critical Count without truncating. |
| `CSP03` | `S01` | `new` | Dock the activity selection action bar (`Link`, `Unlink`, `Assign`, `Duration`, `Delay`) cleanly above the Gantt grid so it never covers bars. |
| `CSP04` | `S01` | `new` | Add inline discoverability cues (keyboard hint / `Ctrl+K` quick-find pill or suggested next action chip) without removing toolbar tools. |
| `CSP05` | `S02` | `partial` | Consolidate `.dta-bar` + 97 px `.dta-tools` into a clean aligned toolbar with uniform `28 px` heights and clear primary CTA (`Apply & re-solve`). |
| `CSP06` | `S02` | `partial` | Raise default Data table row height from `25 px` to `32 px` (with Compact/Comfortable toggle) and add hover, selected, and empty states. |
| `CSP07` | `S02` | `partial` | Provide readable default columns (`Standard` / `P6 Progress`) with `PERT & Crash` visible as a 1-click segmented pill (no hidden columns). |
| `CSP08` | `S02` | `new` | Upgrade Data `.dta-foot` status bar to show Data Date, Project Finish, and Critical Count in parity with Gantt `.gt-foot`. |
| `CSP09` | `S03` | `partial` | Structure Inspector Properties into 5 clear sections: `Overview`, `Dates`, `Relationships`, `Resources`, `Progress`. |
| `CSP10` | `S03` | `partial` | Merge duplicate `Resources` and `Edit resources` cards into one unified `Resources` section. |
| `CSP11` | `S03` | `new` | Group Codes, UDFs, and P6/RCF extra dates under a labelled collapsible `Advanced` header showing live counts (`Codes (2) · UDFs (3)`). |
| `CSP12` | `S03` | `partial` | Standardize all Inspector inputs/selects to `28 px` height with consistent focus ring, empty state, and multi-select summary. |
| `CSP13` | `S04` | `new` | Unified 3-metric status strip (`Data Date`, `Project Finish`, `Critical Count`) shared across Gantt and Data tabs with click-through actions. |
| `CSP14` | `S04` | `partial` | Responsive `390×844` mobile layout for Gantt & Data with `0` horizontal overflow and `>= 36 px` touch targets. |
| `CSP15` | `S01` | `new` | **Aside S2:** Surface `Baseline (F209)`, `Update Progress (F218)`, and `Look-Ahead` directly in a visible `Track` zone on the Gantt toolbar (zero hidden behind "More"). |
| `CSP16` | `S05` | `new` | **Aside S5:** Move `Recent exports` above the fold (`y <= 260`) on the Report tab beside Print Preview / PDF / XER / Excel. |
| `CSP17` | `S05` | `new` | **Aside S6:** Align classic menubar/toolbar labels with their real destinations and define `SolvaHealth` in one plain-English line. |
| `CSP18` | `S06` | `new` | Spekin Milestonium-style 7-stage Planner Workflow Bar (`ol.sp-stl`: `01 Set up/Import` → `07 Reports`) with live status lines and in-place tab/selection restoration. |
| `CSP19` | `S06` | `partial` | Preserve classic full 10-menu desktop menubar (`File..Help`) + full labelled desktop toolbar above the workflow bar (aligned with `simplify-nav` Option E). |
| `CSP20` | `S06` | `new` | Responsive `390×844` horizontally scrollable workflow bar with `>= 44 px` touch targets and `0` horizontal overflow. |
| `CSP21` | `S06` | `new` | Persistent in-app `Old UI / New UI` toggle + quick `Feedback` link (`F204`) in chrome so users can compare both UIs while Old UI stays 100% working. |
