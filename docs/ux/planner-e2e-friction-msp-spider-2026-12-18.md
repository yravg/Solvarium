# MS Project, Spider Project & Simple Mode Walkthrough Friction Log (2026-12-18)

Live Playwright walkthroughs against `https://solvarium.tail314bf8.ts.net/demo` at `1440×900` and `390×844` (0 `pageerror`, 0 `console.error` baseline).

## Walkthroughs Executed

1. **Persona A — MS Project User (`MSF`):**
   - Fresh session (`localStorage` empty), choose `MS Project user` in Welcome modal
   - Search `Ctrl+K` for MS Project views (`Task Usage`, `Tracking Gantt`, `Resource Sheet`, `Baseline`, `XML`)
   - Import clean-room MS Project XML (`Cleanroom Warehouse Fitout`: 5 tasks, 5 links, 2 resources, 4 assignments, % complete, baseline) via `F16` (`SolvaImport`)
   - Inspect Gantt toolbar (`View Lens`, `Diagrams`), `#tab=data` default columns, and `Export` menu (`MS Project XML (.xml)`)
2. **Persona B — Spider Project User (`SPF`):**
   - Fresh session, choose `Spider Project user` in Welcome modal (auto-syncs to `Mode: Spider Project`)
   - Open clean-room `MeuPredio 2022` training project (`demo-meupredio`, 94 activities, 11 overloads)
   - Inspect all 7 Spider menus (`Project`, `Gantt`, `Action`, `Filter`, `Calculation`, `Risk analysis`, `Reports`), Data tab, `F06`, `F18`, `F44`, `F46`
   - Run `Calculation → Resource constrained scheduling options` (`F18`) → `Level now Ctrl+F9` → inspect `F44` (`Levelling results` + `LevellingSummaryCard`)
   - Search `Ctrl+K` for Spider terms (`Multi-resource`, `Skill`, `Volume`, `sprj`, `Levelling`) and inspect `Export` menu
3. **Persona C — Beginner in Simple Mode (`SMF`):**
   - Fresh session, choose `New to scheduling` in Welcome modal (auto-syncs to `Simple` mode)
   - Walk through `Home`, `Gantt`, `Resources`, `Reports`, `Workflows ▾`, and `? Help` at `1440×900`
   - Repeat at mobile `390×844` and measure `getBoundingClientRect()` and horizontal overflow

---

## Friction Log (Ranked by Severity)

| ID | Sev | Area | Friction Point & Impact | Source (`file:line`) | Status |
|---|---|---|---|---|---|
| **MSF-01** | **P1** | `Ctrl+K` Command Palette (MS Project terms) | Searching `Task Usage`, `Tracking Gantt`, `Resource Sheet`, `Resource Usage`, `Slack`, `Status Date`, or `Export XML` in `Ctrl+K` returns **0 matches** (or misses the target screen), leaving MS Project users unable to find their core views. | `app/src/workspace/logic/paletteAliases.js` | **Fixed (PR 1)** |
| **MSF-02** | **P1** | `#tab=data` Columns for MS Project Users | Picking `MS Project user` in onboarding leaves `#tab=data` defaulting to `PERT & Crash` (`O`, `ML`, `P`, `range`, `Crash max`, `Crash cost/d`) instead of schedule/progress columns (`Orig Dur`, `Rem Dur`, `% Comp`, `Actual Start`, `Actual Finish`, `Total Float`). | `app/src/views/DataTab.jsx:77` | **Fixed (PR 1)** |
| **MSF-03** | **P2** | `F16` Import Wizard Post-Import Navigation | After clicking `Import 5 activities` (`mm-import`) on an MS Project XML file, `F16` stays open on Step 3 while the background tab stays on `Home` (when opened via `?r=16` or Home), with no 1-click **Open in Gantt** button to view the newly imported tasks. | `app/src/workspace/windows/F16Window.jsx` | **Fixed (PR 1)** |
| **MSF-04** | **P3** | Dedicated MS Project Workspace Mode | Picking `MS Project` in onboarding keeps `Mode: Solvarium` (no dedicated MSP ribbon/menu mode yet). Mitigated by `MSF-01`, `MSF-02`, and the P6/MSP/Spider Glossary Drawer. Skipped here because adding a new workspace mode changes navigation and waits for an owner design decision. | `app/src/workspace/logic/modes.js` | Skipped (owner design decision) |
| **SPF-01** | **P1** | `F44` Levelling Results Header Contradicts Summary on Spider RSC | After levelling `MeuPredio 2022` in Spider mode (`67 moved · +15d finish delay`), the `F44` header banner displays **`CPM 230 h -> levelled 230 h (0.0 wd)`** — printing working days (`230`) with an hours suffix (`h`) and comparing unlevelled `durPlanD` against itself (`0.0 wd`), directly contradicting the `+15d finish delay` summary card right below it. | `app/src/workspace/windows/F44Window.jsx:83,110,123` | **Fixed (PR 1)** |
| **SPF-02** | **P2** | Spider Mode Default 3 Diagrams + Activity Details Crowd `1440×900` | Opening `MeuPredio 2022` in Spider mode shows 3 stacked bottom diagrams (2 empty Success Probability Trend panes) plus the bottom Activity Details panel, leaving only ~140px (4–5 activity rows) for the Gantt chart. Kept `SPIDER_SET` intact for Spider parity (`test-gantt-lowerpanes.mjs`) and added a persisted `Hide empty trend panes` toggle (`gantt-diagrams-hide-empty`) in the Diagrams menu. | `app/src/views/GanttDiagrams.jsx` | **Fixed (PR 4)** |
| **SPF-03** | **P2** | `Ctrl+K` Command Palette (Spider terms) | Searching `sprj`, `spider export`, `spider import`, `multi-resource`, `operations`, or `resource critical path` in `Ctrl+K` misses `F16` (Import), `F12` (Export), and `F44` (Levelling results). | `app/src/workspace/logic/paletteAliases.js` | **Fixed (PR 1)** |
| **SPF-04** | **P3** | Spider Ribbon Right-Most Group Clips at `1440×900` | The right-most `Spider Schedule` ribbon group (`RC options`, `Re...`) clips at `1440px` width because `Ribbon.jsx` did not re-sync scroll overflow on mode switch (`hdrP.mode`) and `.rb-scroll-btn` had low-contrast affordance. Fixed scroll-sync on `hdrP.mode` + `requestAnimationFrame` and sharpened `.rb-scroll-btn` border/contrast without redesigning the ribbon layout. | `app/src/workspace/shell/Ribbon.jsx:543-554`, `app/src/design/b1.css:108-112` | **Fixed (PR 4)** |
| **SMF-01** | **P1** | Simple Mode Unusable on `390×844` Mobile | At `390×844`, `SimpleWorkbench` defaults Skedy Copilot (`chatCollapsed`) to **open at ~330px**, crushing the entire Gantt/Home/Resources/Reports workspace into a **60px clipped sliver** on the right, and `.smw-gantt-tbl { min-width: 560px }` overflows mobile viewports. | `app/src/views/simple/SimpleWorkbench.jsx:94`, `app/src/views/simple/simple-workbench.css:70` | **Fixed (PR 1)** |
| **SMF-02** | **P1** | Simple Gantt `Overloads (1)` Filter Pill Contradicts `Overloads 0` KPI | `SimpleGanttTab.jsx:36-41` falls back to marking any activity using `>= 50%` of a resource's capacity as an "overload" whenever `cpm.overloads` is empty, showing **`Overloads (1)`** on a brand-new 3-activity schedule right below **`Overloads 0`** in the KPI strip. | `app/src/views/simple/SimpleGanttTab.jsx:31-43` | **Fixed (PR 1)** |
| **SMF-03** | **P2** | Simple `? Help` Popover Ignores `Escape` & Tab Switch | Pressing `Escape` or switching tabs in Simple mode left the `? Help` popover stuck open over the right third of the screen. Added `keydown` (`Escape`) and outside `mousedown` dismissal in `SimpleTopBar.jsx`. | `app/src/views/simple/SimpleTopBar.jsx:24-31` | **Fixed (PR 4)** |
| **SMF-04** | **P2** | Simple Mode Lands Beginners on 3-Activity Stub Instead of Simple Home | Choosing `New to scheduling` lands beginners on Simple Gantt with a 3-activity stub (`Start -> First activity -> Finish`), hiding Simple Home's 6 Guided Real-Work Workflows and 4 Industry Starter Blueprints behind the `Home` tab. | `app/src/views/simple/SimpleWorkbench.jsx:88-96` | **Fixed (PR 1)** |
| **SMF-05** | **P3** | Simple Mode Status Bar Leaks Full-Mode Jargon & Clips Right Edge | Bottom status bar showed `DB local · Open`, `BASELINE · CPM · Leveled · Optimized`, and `~/.solvarium/playbooks` in Simple mode. Simplified `ShellChrome.jsx` `StatusBar` when `simple.on` is true (`data-simple="1"`), hiding full-mode technical items and eliminating right-edge clipping. | `app/src/workspace/ShellChrome.jsx:351-394` | **Fixed (PR 4)** |

---

## Summary of PR 1 Fixes (7 High-Impact Items: `MSF-01`, `MSF-02`, `MSF-03`, `SPF-01`, `SPF-03`, `SMF-01`, `SMF-02`, `SMF-04`)

1. **`MSF-01` + `SPF-03` (`app/src/workspace/logic/paletteAliases.js`):** Added MS Project (`task usage`, `resource usage`, `resource sheet`, `tracking gantt`, `slack`, `total slack`, `free slack`, `status date`, `export xml`, `ms project xml`, `import xml`, `import mpp`, `% complete`) and Spider Project (`sprj`, `.sprj`, `spider import`, `spider export`, `spider json`, `multi-resource`, `crews`, `spider rsc`, `resource critical path`, `operations`, `productivity`) aliases to `Ctrl+K`.
2. **`MSF-02` (`app/src/views/DataTab.jsx`):** Default `#tab=data` to the Progress/Schedule column preset (`Orig Dur`, `Rem Dur`, `% Comp`, `Actual Start`, `Actual Finish`, `Total Float`) when the user's onboarding role is `msp` as well as when in `p6` mode, and label the pill `P6 / MSP Progress`.
3. **`MSF-03` (`app/src/workspace/windows/F16Window.jsx`):** Added a primary `Open in Gantt` button (`data-testid="f16-open-gantt"`) on Step 3 after a successful import so planners jump straight to their imported schedule in 1 click.
4. **`SPF-01` (`app/src/workspace/windows/F44Window.jsx`):** Fixed `spider-rsc` header duration and delta calculation to use `r.cpm.h` -> `r.finish.h` (hours) and `(r.finish.h - r.cpm.h)` (converting hours to working days at 8h/wd for the `wd` delta), so `F44` matches `LevellingSummaryCard` instead of showing `230 h -> 230 h (0.0 wd)`.
5. **`SMF-01` (`app/src/views/simple/SimpleWorkbench.jsx`, `app/src/views/simple/simple-workbench.css`):** Collapsed Skedy Copilot by default on narrow/mobile viewports (`window.innerWidth < 768` when no explicit preference is saved) and added responsive `@media (max-width: 768px)` rules so `.smw-gantt-split` stacks vertically with `min-width: 0` and `.smw-chat` overlays cleanly when opened.
6. **`SMF-02` (`app/src/views/simple/SimpleGanttTab.jsx`):** Removed the false-positive `>= 50%` capacity fallback in `overActIds` so `Overloads (0)` in Simple Gantt matches `Overloads 0` in the KPI strip.
7. **`SMF-04` (`app/src/views/simple/SimpleWorkbench.jsx`):** Default Simple mode's initial active tab to `'home'` when the project is an untouched 3-activity stub so beginners immediately see the 6 Guided Real-Work Workflows and 4 Clean-Room Industry Starter Blueprints.
