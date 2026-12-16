# PRD: Classic Primavera P6 / OpenXER Full Chrome in P6 Mode (`P6R-01`..`P6R-24`)

- **Owner:** Enrico
- **Date:** 2026-12-16
- **Plan:** [../plans/p6-classic-chrome.plan.md](../plans/p6-classic-chrome.plan.md)
- **Roadmap:** [../roadmap/p6-classic-chrome.md](../roadmap/p6-classic-chrome.md)
- **Design Canvas:** [../design/p6-classic-chrome-canvas/project/Main.dc.html](../design/p6-classic-chrome-canvas/project/Main.dc.html)

> **Feature ID Convention:** Every requirement row uses stable IDs `P6R-01`..`P6R-24` (matching `tools/prd.mjs` `ID_RE`). On `/spec-to-canvas` boards, the same IDs appear in compact lint-safe form `PRR01`..`PRR24` inside `.sid`, `data-feature`, and `.newtag`/`.parttag` badges to satisfy `scripts/lint_boards.mjs` (`^[A-Z]{1,4}\d{2,4}$`), with an explicit 1:1 mapping in `Index.dc.html`.
> **Totals:** 24 requirements — **0 `done`**, **0 `partial`**, **24 `planned`**, **0 `blocked`** (Stage 1 Plan + PRD + `/spec-to-canvas` on branch `feat/p6-classic-chrome-canvas`).

---

## Screen & Board Mapping

| Board | Screen ID | Solvarium Surface | Wave | PRD Rows | Canvas IDs |
|---|---|---|---|---|---|
| `P6R-01` | `F07` | Classic Primavera P6 / OpenXER Compact Ribbon, `24px` Menu Bar & Dense Dropdowns | Wave 1 | `P6R-01`..`P6R-07` | `PRR01`..`PRR07` |
| `P6R-02` | `P6BP` | Classic Bottom Activity Details (Raised Folder Tabs, Dense Form, Mini-Tables) & Etched Status Bar | Wave 2 | `P6R-08`..`P6R-13` | `PRR08`..`PRR13` |
| `P6R-03` | `F07` + `F09` + `F44` | Classic Left Navigator/Rail, Right Property-Grid Inspector (Default Closed per Item 117) & P6 Modal Dialogs | Wave 3 | `P6R-14`..`P6R-19` | `PRR14`..`PRR19` |
| `P6R-04` | `F07` | Classic ↔ Modern Chrome Switching, Independent Toggle, 5-Theme Harmonization & Mode Isolation | Wave 1–3 | `P6R-20`..`P6R-24` | `PRR20`..`PRR24` |

---

## Requirements

### Wave 1 — Classic Primavera P6 / OpenXER Ribbon & Menu Bar / Dropdowns (`P6R-01`..`P6R-07`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| P6R-01 | W1 | F07 | P6R-01 | Compact silver-slate desktop Ribbon surface (`--p6c-chrome-bg` `#E4E8EE`, `1px` beveled group frames, sharp `2px` corners) cutting vertical Ribbon height by ~25–35% (from `98px` to `<= 68px`) to reclaim viewport space for the Activity Table & Gantt. | planned | Measured `.ribbon` height in Classic P6 Chrome is `<= 68px` at `1600×900` (saving `>= 28px` vs `98px` baseline) with crisp `1px` beveled borders and `2px` corner radius. |
| P6R-02 | W1 | F07 | P6R-01 | Dense grouped Ribbon command tiles with smaller icon+label proportions (`16×16` / `18×18` crisp icons, `11px` labels, `1px` beveled hover/pressed states, vertical group dividers) preserving all 20 P6 toolbars and Solvarium command groups. | planned | Every Ribbon group (`Screens`, `Edit`, `Calculate`, `Layout`, `Display`, `Assign`, and all 20 P6 toolbars in Maintain mode) renders without wrapping overflow or label clipping. |
| P6R-03 | W1 | F07 | P6R-01 | Classic `24px` desktop Menu Bar (`File \| Edit \| View \| Project \| Enterprise \| Tools \| Admin \| Help \| Solvarium`) on `--p6c-chrome-bar` (`#D8DFE9`) with crisp `1px` bottom bevel, underlined Alt-accelerators, and solid steel-blue open-menu highlight. | planned | Measured `.p6bar` height is `24px` (`±1px`) with all 9 menus, Alt-key accelerators (`Alt+F/E/V/P/N/T/A/H`), and `#1D4E89`/`#FFFFFF` active open state. |
| P6R-04 | W1 | F07 | P6R-01 | Sharp desktop dropdown menus (`22px` dense rows, `26px` `#EEF1F5` left icon gutter, right-aligned monospace shortcuts like `F9` / `Ctrl+F` / `F7`, solid `--p6c-chrome-hover-bg` `#1D4E89` hover highlight with `#FFFFFF` ink, crisp `1px` group separators, no oversized floating pill shadows). | planned | Opening any P6 Menu Bar or Ribbon `Menus ▾` dropdown renders `22px` rows, left icon gutter, right-aligned shortcuts, `#1D4E89`/`#FFFFFF` hover (8.39:1 AAA), and `2px` sharp frame clamped inside the viewport. |
| P6R-05 | W1 | F07 | P6R-01 | Classic P6 Gantt quick-toolbar harmonization: compact `24px` height, sharp `2px` beveled controls and dividers on `--p6c-chrome-surface` while keeping Filter, Sort, WBS, Zoom, Diagrams, Formulas, Classic/Modern, and Theme quick-picker intact. | planned | All Gantt quick-toolbar controls remain clickable, keyboard-accessible, and visibly aligned on a single non-wrapping row at `1600×900`. |
| P6R-06 | W1 | F07 | P6R-01 | Zero controls removed across Top Header, Ribbon, Menu Bar, Quick Pins, Search (`Ctrl+K`), Level now, Optimize, Share, Layout presets, and Add-ins when Classic P6 Chrome is active. | planned | Automated DOM inventory confirms 100% of `data-testid` controls present in Modern chrome remain mounted and interactive in Classic P6 Chrome. |
| P6R-07 | W1 | F07 | P6R-01 | Independent `header.p6Chrome` (`'classic' \| 'modern'`) state persisted in `panels.js` `sanitize()` and bound to `.ws-host[data-p6-chrome]`, defaulting to `'classic'` when `p6Skin === 'classic'` in Primavera P6 Mode. | planned | Reloading the app preserves `header.p6Chrome` across sessions; invalid stored values sanitize safely to the default. |

### Wave 2 — Classic Bottom Activity Details (`P6BP`) & Etched Status Bar (`P6R-08`..`P6R-13`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| P6R-08 | W2 | P6BP | P6R-02 | Classic raised folder-style desktop tabs for Bottom Activity Details (`General \| Status \| Predecessors \| Successors \| Resources \| More`, plus all 16 P6 detail tabs) with sharp `2px 2px 0 0` top corners and active tab fused seamlessly into the `#FFFFFF` pane body. | planned | Active tab sits flush on the pane body without bottom seam; inactive tabs show `--p6c-chrome-bar` (`#D8DFE9`) with crisp `1px` top/side borders; all 16 detail tabs remain reachable. |
| P6R-09 | W2 | P6BP | P6R-02 | Compact classic bottom dock switcher (`Details \| Trace Logic \| Usage Profile \| Usage Sheet`) replacing rounded teal pills with crisp `22px` beveled desktop buttons and a `1px` high-contrast top splitter bar. | planned | Switching among all 4 bottom dock views works via mouse and keyboard with crisp active bevel state and zero clipped buttons. |
| P6R-10 | W2 | P6BP | P6R-02 | Dense 3–4 column Activity Details form grid (`General`, `Status`) with classic `22px` `1px` inset inputs (`--p6c-chrome-input-bg`, `--p6c-chrome-border`), compact header bar (`Previous`/`Next`, Activity ID, Name, Project), and tabular numeric alignment. | planned | Selecting an activity populates the 3–4 column classic form grid with `22px` inset inputs; editing Activity ID/Name/Duration commits cleanly with `0` layout jump. |
| P6R-11 | W2 | P6BP | P6R-02 | Compact spreadsheet-grid mini-tables for `Predecessors`, `Successors`, `Resources`, `Steps`, `Codes`, `Expenses`, and `Notebook` on silver/warm-grey chrome surface with `22px` rows and `1px` beveled column headers. | planned | Predecessors, Successors, and Resources mini-tables render crisp `1px` cell gridlines, `22px` rows, and inline Lag/Type/Units editing without horizontal overflow. |
| P6R-12 | W2 | P6BP | P6R-02 | Classic etched-cell desktop Status Bar (`22px` height, `--p6c-chrome-bg`, crisp `1px` sunken/beveled vertical cell dividers between Project, User, Data Date, Duration, BAC, Overloads, Finish Date, and `WASM` engine indicator). | planned | Measured `.ws-status` height is `22px` with crisp etched vertical dividers between all cells, live KPI/date/engine values, and `0` horizontal overflow at `1600×900`. |
| P6R-13 | W2 | P6BP | P6R-02 | Full preservation of Trace Logic, Resource Usage Profile, Usage Spreadsheet, Split 2nd View, and bottom pane resize/maximize/close actions under Classic P6 Chrome. | planned | Opening Trace Logic, Usage Profile, Usage Spreadsheet, or Split 2nd View renders cleanly inside the classic bottom frame with working resize handle. |

### Wave 3 — Classic Left Navigator, Right Property-Grid Inspector & P6 Modal Dialogs (`P6R-14`..`P6R-19`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| P6R-14 | W3 | F07 | P6R-03 | Strict compliance with Item 117 (`default-closed panes`): Left Navigator and Right Inspector remain closed by default on every clean session and open only when explicitly toggled by the user. | planned | Fresh session Playwright audit confirms Left Navigator and Right Inspector are closed on initial load; clicking rail icons opens them on demand with Classic styling. |
| P6R-15 | W3 | F07 | P6R-03 | Classic Left Navigator when opened: `24px` steel-slate header (`--p6c-chrome-bar`), boxed `12×12` `-`/`+` tree expanders, dense `22px` rows, solid steel-blue active selection highlight (`#1D4E89`/`#FFFFFF`, replacing soft rounded pills), sharp `2px` filter input, preserving WBS/OBS/Views/Recent tabs & Saved Filters. | planned | Opening Left Navigator shows `24px` header, boxed `-`/`+` toggles, `22px` rows, and `#1D4E89`/`#FFFFFF` selection (8.39:1 AAA) with all filter/tab controls intact. |
| P6R-16 | W3 | F07 | P6R-03 | Classic `1px` beveled Left Rail & Right Icon Strip (`28px` compact icon buttons, sharp `2px` active inset bevel, `--p6c-chrome-bg` surface) preserving every rail shortcut and docked panel icon. | planned | Left and Right icon strips render crisp `1px` beveled buttons with clear active inset state and zero dropped rail tools. |
| P6R-17 | W3 | F07 | P6R-03 | Classic Right Inspector / Properties Pane when opened: dense 2-column **Property Grid** with collapsible steel-slate category headers (`--p6c-chrome-bar`), `1px` key/value gridlines, `22px` rows, and inline inset editors while keeping the **Agent** tab clean and readable. | planned | Opening Properties renders a 2-column classic Property Grid with collapsible categories and editable values; switching to Agent tab keeps chat clean and legible. |
| P6R-18 | W3 | F09 | P6R-03 | Classic P6 Modal Dialog Chrome (`F9` Schedule, `F44` Level Resources, `F24` Progress Update, `F209` Baselines Manager, `F211` Global Change): `28px` steel-blue `#1B3B6F` title bar (`#FFFFFF` ink, 11.04:1 AAA), crisp `2px` desktop frame, and beveled footer action buttons (`Schedule`, `Cancel`, `Options...`). | planned | Opening `F9`, `F44`, `F24`, `F209`, or `F211` in Classic P6 Chrome renders the `28px` `#1B3B6F` title bar, crisp `2px` frame, and accessible close/action buttons. |
| P6R-19 | W3 | F07 | P6R-03 | Classic P6 right-click Context Menus & Popovers (Activity Table, Gantt Canvas, WBS bands): sharp `2px` frame border, `22px` dense rows, `26px` left icon gutter, solid `#1D4E89`/`#FFFFFF` hover highlight, viewport-clamped. | planned | Right-clicking Activity Table or Gantt canvas renders classic desktop context menu styling without breaking viewport clamping or keyboard Escape dismissal. |

### Cross-Wave — Classic ↔ Modern Switching, Theme Harmonization & Isolation (`P6R-20`..`P6R-24`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| P6R-20 | W1 | F07 | P6R-04 | Effortless Classic ↔ Modern Chrome switching exposed in both the Visual Template/Layout Switcher popover (`[data-testid="gantt-visual-switcher"]`) and the Ribbon/View menu, updating full shell chrome live with zero reload or data loss. | planned | Clicking `Classic` / `Modern` in the Chrome / Ribbon Style control switches Ribbon, Menu Bar, Bottom Details, Panes, Dialogs, and Status Bar instantaneously with `0` pageerrors. |
| P6R-21 | W1 | F07 | P6R-04 | Independent control coupling: `p6Chrome` defaults to matching `p6Skin` when toggling Classic/Modern P6 skin, yet supports independent override (e.g., Classic Table/Gantt + Modern Ribbon, or Classic Full Chrome) persisted in `panels.js` `sanitize()`. | planned | Setting `p6Skin: 'classic'` + `p6Chrome: 'modern'` persists cleanly across page reload without overwriting either field. |
| P6R-22 | W1 | F07 | P6R-04 | Harmonization with all 5 Gantt Themes (`p6-default`, `print-hc`, `ocean`, `sand`, `dark-slate`) — including `dark-slate` chrome token overrides (`#1E293B`/`#E2E8F0`, 11.87:1 AAA) so Classic Chrome pairs cleanly with dark themes. | planned | Cycling all 5 Gantt Themes while Classic P6 Chrome is active maintains WCAG AA/AAA legibility (`>= 5.17:1`) and zero jarring light-on-dark seams. |
| P6R-23 | W1 | F07 | P6R-04 | 100% `--p6c-*` semantic CSS tokens in `app/src/styles.css` `:root` (`npm run test:design-tokens` = `0` raw hex) with WCAG AA/AAA contrast verified via `contrast.mjs` across all states. | planned | `npm run test:design-tokens` passes with `0` raw color violations and every `--p6c-chrome-*` text/surface pair passes WCAG AA/AAA. |
| P6R-24 | W1 | F07 | P6R-04 | Strict P6-mode isolation: Standard, Spider, and Simple modes remain 100% untouched; switching out of Primavera P6 Mode never leaks `--p6c-chrome-*` styles into other workspace modes. | planned | Switching to Standard, Spider, or Simple mode removes `data-p6-chrome="classic"` and renders Modern Solvarium B1 chrome with `0` CSS leakage. |
