# Core Planner Screens UX Audit (Gantt, Data Table, Inspector, Toolbars & Status Bar)

Date: 2026-12-18  
Target: Live Solvarium workspace (`https://solvarium.tail314bf8.ts.net/demo`) audited at `1440×900` and `390×844` using `impeccable` heuristics, `tastemaker` slop/contrast checks, and `yravgbuilder-ui` enterprise density standards.

> **Status:** Audit + `/spec-to-canvas` design boards only (owner review before any app code changes).  
> **Companion boards:** `docs/design/simplify-2026-12-18/core-screens/index.html` (`S01`–`S04`, `canvas-states.json`).

---

## 1. Executive Summary & Overall Score

| Dimension (`impeccable` / `yravgbuilder-ui`) | Before Score (0–10) | Key Evidence (Measured Live at `1440×900`) | Target After |
|---|---:|---|---:|
| **Visual Hierarchy** | **4.5 / 10** | 8 stacked chrome bars above Gantt bars; right Inspector and bottom Activity Details duplicate the same selected activity simultaneously, squeezing Gantt canvas to ~250 px height. | 8.5 / 10 |
| **Toolbar Crowding & Grouping** | **3.5 / 10** | Gantt toolbar packs **23 visible controls** (10 icon-only) in a single 28 px row with no zone labels; Data tab `.dta-tools` wraps into **97 px (3 rows)**. | 8.5 / 10 |
| **Control & Input Consistency** | **4.0 / 10** | Gantt toolbar has **5 distinct control heights** (`15, 16, 23, 24, 26 px`); Data toolbar has **4 heights** (`13, 17, 20, 28 px`); Inspector inputs mix `24 px` and `26 px`. | 9.0 / 10 |
| **Row Density & Readability** | **5.5 / 10** | Data table rows are **25 px** tall (below the `28–40 px` `yravgbuilder-ui` floor); default Solvarium mode shows **15 columns** (including `O/ML/P/Range/Crash`), pushing `Predecessors` and `Crew` off-screen; no row hover/selected highlight. | 8.5 / 10 |
| **Inspector Information Architecture** | **4.5 / 10** | Right Properties pane stacks **10 separate collapsible cards**, including duplicate `Resources` and `Edit resources` cards; lacks clear top-level sections (`Overview / Dates / Relationships / Resources / Progress`). | 9.0 / 10 |
| **Status Bar Clarity** | **5.0 / 10** | Gantt `.gt-foot` omits the **Data Date value** and **Critical count** while truncating middle stats (`no successors 0 · ta...`); Data `.dta-foot` shows only a passive hint sentence. | 9.0 / 10 |
| **Contrast (WCAG AA) & Colour Discipline** | **8.0 / 10** | Core palette tokens pass WCAG AA (`>= 4.5:1`), though `#DC2626` (`--bad`) on `#FFFFFF` sits at `4.83:1` (passes AA, borderline for 11 px labels) and amber `Deterministic` pills repeat on every Data row, competing with critical-path red. | 9.0 / 10 |
| **Responsive / Overflow (`1440×900` & `390×844`)** | **8.5 / 10** | `0` horizontal page overflow at both `1440×900` and `390×844` (`scrollWidth === innerWidth`); `0` `pageerror`s. | 9.5 / 10 |
| **Overall Composite Score** | **5.4 / 10** | Functional and token-compliant, but visually noisy, inconsistent in control geometry, and hard for first-time P6/MSP/Spider planners to scan. | **8.9 / 10** |

---

## 2. Automated Checks Run (`tastestack`)

### 2.1 Slop Scan (`tastemaker-guard/scripts/slop-scan.mjs`)
Ran on the 7 core screen source files (`GanttTab.jsx`, `GanttTab.css`, `DataTab.jsx`, `datatab.css`, `InspectorPanel.jsx`, `InspectorBody.jsx`, `shell-right.css`):
- **Result:** `0` slop errors (exit code `0`). All core screens use CSS custom properties (`--surface`, `--panel`, `--text`, `--text-2`, `--muted`, `--accent`, `--bad`, `--line`).
- **Inline style debt noted:** `GanttTab.jsx` still has inline `style={{ fontSize: 11, ... }}` on `.gt-toolbar` zoom chip (`L417–L420`) and `gantt-acwp-rows` (`L429`), which contribute to the mixed control heights.

### 2.2 WCAG AA Contrast Audit (Computed Live Tokens)

| Token Pair | Foreground | Background | Ratio | WCAG AA Normal (`>= 4.5:1`) | Notes |
|---|---|---|---:|---|---|
| `--text` on `--surface` | `#171717` | `#FFFFFF` | **18.10:1** | Pass (AAA) | Primary labels & table cells |
| `--text-2` on `--surface` | `#404040` | `#FFFFFF` | **10.36:1** | Pass (AAA) | Table headers & secondary values |
| `--muted` on `--surface` | `#636363` | `#FFFFFF` | **6.07:1** | Pass (AA) | Metadata & captions |
| `--muted` on `--panel` | `#636363` | `#F8F8F8` | **5.73:1** | Pass (AA) | Status bar (`.gt-foot`, `.dta-foot`) |
| `--accent` on `--surface` | `#0A7473` | `#FFFFFF` | **5.66:1** | Pass (AA) | Primary buttons & active links |
| `--bad-ink` on `--surface` | `#B91C1C` | `#FFFFFF` | **6.47:1** | Pass (AA) | Critical float / errors (preferred over `--bad` for small text) |
| `--bad` on `--surface` | `#DC2626` | `#FFFFFF` | **4.83:1** | Pass (AA) | Prefer `--bad-ink` (`#B91C1C`) for 11–12 px text |

---

## 3. Ranked Finding List (Prioritised for Owner Review)

| Rank | ID | Screen | Finding | Measured Impact | Proposed Fix (No Feature Hidden Behind "More") |
|---|---|---|---|---|---|
| **P1** | **AUD-01** | Gantt Toolbar | 23 visible controls in one flat bar; 10 icon-only; **5 mixed heights** (`15, 16, 23, 24, 26 px`). | Planners cannot tell primary controls (Mode, Filter, Zoom, Critical Path) from secondary analysis tools. | Group into **4 labelled visual zones** (`View`, `Highlight`, `Zoom`, `Tools`) with uniform `28 px` height (Option A) OR **Contextual Selection Strip** (Option B) OR **Inline Command Bar** (Option C). |
| **P1** | **AUD-02** | Inspector | **10 stacked cards** in right Properties pane; `Resources` and `Edit resources` duplicate each other; bottom `Activity Details` duplicates right Inspector simultaneously. | Planners scroll through 10 cards to find basic dates, links, or progress; Gantt canvas squeezed to ~250 px. | Consolidate into **5 clear sections** (`Overview / Dates / Relationships / Resources / Progress`) + labelled **Advanced (`Codes · UDFs · P6`)** collapsible disclosure with live counts. |
| **P1** | **AUD-03** | Data Tab Toolbar | `.dta-tools` wraps onto **97 px (3 rows)** with **4 mixed control heights** (`13, 17, 20, 28 px`) stacked under a separate 40 px `.dta-bar`. | 137 px of vertical space lost to toolbars before row 1 of the activity table. | Consolidate into a single aligned `36 px` toolbar (`View & WBS` | `Filter & Sort` | `Columns` | `+ Add Activity`) with uniform `28 px` controls. |
| **P2** | **AUD-04** | Data Tab Table | **25 px row height**; **15 columns** by default in Solvarium mode (`O/ML/P/Range/Crash`) push `Predecessors` off-screen; repeated amber `Deterministic` pills compete visually; no row hover/selected state. | Hard to scan and edit; feels cramped vs P6/Excel. | Raise default row height to **32 px** (with Compact/Comfortable toggle), default to readable column preset (`Standard` / `P6 Progress`, keeping `PERT & Crash` 1 click away), add subtle hover & selected row states. |
| **P2** | **AUD-05** | Status Bars (`.gt-foot` & `.dta-foot`) | Gantt `.gt-foot` lacks **Data Date value** and **Critical count** and truncates middle text; Data `.dta-foot` shows only a static hint line. | Planners lose sight of the 3 most important schedule numbers (`Data Date`, `Project Finish`, `Critical Count`). | Standardize both `.gt-foot` and `.dta-foot` around 3 persistent, tabular-num metrics: **Data Date** (clickable → `F218`), **Project Finish**, and **Critical Count** (clickable → filter critical path). |
| **P3** | **AUD-06** | Gantt Selection Bar | Floating `1 selected | Link | Unlink | Assign...` pill floats over the middle of the Gantt bars, obscuring activities `A2` and `A3`. | Blocks the exact bars the planner just selected to inspect. | Dock selection actions into a clean contextual bar above the Gantt grid (0 bar overlap). |

---

## 4. Before Evidence Captures

All unobstructed live captures (at `1440×900` and `390×844`, `0` page errors) are stored under `docs/design/simplify-2026-12-18/core-screens/captures/`:
- `before-gantt-1440.png` — Gantt view (default)
- `before-gantt-insp-1440.png` — Gantt view with Right Inspector open on selected activity `A3`
- `before-inspector-1440.png` — Right Inspector close-up
- `before-data-1440.png` — Data tab (Activity table + 97 px wrapped toolbar)
- `before-gantt-390.png` — Mobile `390×844` Gantt view
- `chrome-top.png` & `chrome-status.png` — Real app chrome slices used directly in the After design boards
