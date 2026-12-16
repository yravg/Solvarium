# PRD: Classic Primavera P6 Visual Style for Activity Table & Gantt Chart (`P6C-01`..`P6C-27`)

- **Owner:** Enrico
- **Date:** 2026-12-16
- **Plan:** [../plans/p6-classic-gantt-table.plan.md](../plans/p6-classic-gantt-table.plan.md)
- **Roadmap:** [../roadmap/p6-classic-gantt-table.md](../roadmap/p6-classic-gantt-table.md)
- **Design Canvas:** [../design/p6-classic-gantt-canvas/project/Main.dc.html](../design/p6-classic-gantt-canvas/project/Main.dc.html)

> **Feature ID Convention:** Every requirement row uses stable IDs `P6C-01`..`P6C-24` (matching `tools/prd.mjs` `ID_RE`). On `/spec-to-canvas` boards, the same IDs appear in compact lint-safe form `PCC01`..`PCC24` inside `.sid`, `data-feature`, and `.newtag`/`.parttag` badges to satisfy `scripts/lint_boards.mjs` (`^[A-Z]{1,4}\d{2,4}$`), with an explicit 1:1 mapping in `Index.dc.html`.
> **Totals:** 27 requirements — **27 `done`**, **0 `partial`**, **0 `planned`**, **0 `blocked`** (implemented & verified on branch `feat/p6-classic-gantt-table-ui`).

---

## Screen & Board Mapping

| Board | Screen ID | Solvarium Surface | Wave | PRD Rows | Canvas IDs |
|---|---|---|---|---|---|
| `P6C-01` | `F07` | Classic P6 Activity Table (Spreadsheet Grid, Bevel Headers, Selection & Inline Edit) | Wave 2 | `P6C-01`..`P6C-06` | `PCC01`..`PCC06` |
| `P6C-02` | `F07` | Classic P6 Hierarchical Color-Coded WBS Bands (L0–L4, `-`/`+` Boxes, Band Totals) | Wave 2 | `P6C-07`..`P6C-12` | `PCC07`..`PCC12` |
| `P6C-03` | `F07` | Classic P6 Gantt Chart (Green/Red/Dark-Blue Bars, Gold Baseline, Black Brackets, Diamonds, Logic, DD Line) | Wave 3 | `P6C-13`..`P6C-19` | `PCC13`..`PCC19` |
| `P6C-04` | `F07` + `P6BP` | P6 Skin Toggle (`Classic P6` vs `Modern Solvarium`), 1px Splitter, 1:1 Row Sync & Bottom Pane Harmony | Wave 1–2 | `P6C-20`..`P6C-24` | `PCC20`..`PCC24` |

---

## Requirements

### Area 1 — Classic P6 Activity Table (`P6C-01`..`P6C-06`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| P6C-01 | W2 | F07 | P6C-01 | Dense spreadsheet-style `1px` crisp cell gridlines (horizontal and vertical column dividers) using `--p6c-grid-line` in Classic P6 skin. | done | Every activity table cell renders `1px solid var(--p6c-grid-line)` horizontal and vertical dividers with zero double-border thickness. |
| P6C-02 | W2 | F07 | P6C-01 | Classic flat grey/slate bevelled column header row (`--p6c-hdr-bg`, `--p6c-hdr-ink` 13.10:1 AAA) with column resize grips and sort indicators. | done | Header row displays classic slate fill with crisp top/bottom bevel hairlines, column drag-resize, and click-to-sort arrow without clipping. |
| P6C-03 | W2 | F07 | P6C-01 | Compact `24px` exact row height with monospace/tabular-nums alignment for Activity ID, Original Duration, Remaining Duration, Start, Finish, and Total Float. | done | Measured row height is `24px` (`±0px`) across all activity rows and numeric/date columns align vertically with `font-variant-numeric: tabular-nums`. |
| P6C-04 | W2 | F07 | P6C-01 | Crisp full-row selection highlight (`--p6c-sel-bg` `#D2E4F8` / `--p6c-sel-ink` `#0F2342`, 12.09:1 AAA) with active-cell focus ring and Shift/Ctrl multi-select. | done | Clicking or arrow-navigating highlights the full row in `--p6c-sel-bg` and moves the focus ring cleanly without shifting cell borders. |
| P6C-05 | W2 | F07 | P6C-01 | Inline cell editing (double-click, `Enter`, or `F2`) and `Fill Down` (`Ctrl+E`) inside the classic spreadsheet grid without shifting row height. | done | Entering edit mode renders an inset cell input keeping exact `24px` row height; committing updates the activity and triggers CPM (or defers when Auto-Schedule is off). |
| P6C-06 | W2 | F07 | P6C-01 | Sticky frozen Activity ID / Name columns, optional line numbers, and full preservation of all existing P6 and Spider table columns. | done | Horizontal scrolling keeps Activity ID frozen; toggling line numbers or column layouts preserves every existing column with zero dropped controls. |

### Area 2 — Hierarchical Color-Coded WBS Summary Bands (`P6C-07`..`P6C-12`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| P6C-07 | W2 | F07 | P6C-02 | Five-tier WCAG AAA hierarchical color-coded WBS summary bands: L0 deep navy (`#1B3B6F`/`#FFFFFF`, 11.04:1), L1 steel blue (`#2E5B88`/`#FFFFFF`, 7.08:1), L2 soft cyan (`#D6EEF8`/`#0F2942`, 12.32:1), L3 pale green (`#D9F2E1`/`#10331D`, 11.72:1), L4 pale yellow (`#FCF3C6`/`#3B2E00`, 11.91:1). | done | Every WBS depth L0–L4 renders its exact `--p6c-wbs-l*` token pair with bold band text and measured contrast `>= 7.0:1`. |
| P6C-08 | W2 | F07 | P6C-02 | Classic boxed `-` / `+` tree expand/collapse glyphs (`12×12` crisp bordered squares) with keyboard `Left`/`Right` and `View > Collapse To...` support. | done | Clicking a `-`/`+` box or pressing Left/Right collapses/expands child bands and activities, updating visible row count and Gantt bracket bars immediately. |
| P6C-09 | W2 | F07 | P6C-02 | Rolled-up WBS band summary totals (Original Duration, Remaining Duration, Early Start/Finish, Total Float, Budgeted Cost) aligned in matching table columns. | done | Every WBS band row displays rolled-up span dates, durations, and cost totals aligned column-for-column with child activity cells. |
| P6C-10 | W2 | F07 | P6C-02 | WBS band label display modes (`WBS Name`, `WBS Code`, `Code + Name`), per-level indentation, and Group & Sort options (`groupToLevel`, `groupHideEmpty`, `summariesOnly`). | done | Switching `groupShow` or `groupToLevel` updates band headers and indentation cleanly while keeping classic band colors intact. |
| P6C-11 | W2 | F07 | P6C-02 | Optional horizontal WBS band tint continuation across the Gantt chart row aligned 1:1 with the table band row. | done | When band tint is enabled, each WBS row extends a subtle low-opacity horizontal band across the Gantt chart at exact `24px` row alignment. |
| P6C-12 | W1 | F07 | P6C-02 | Band palette selector supporting `Classic P6` (default in Classic P6 skin), `High-Contrast P6`, and `Pastel` (`bandPalette: 'classic' | 'p6' | 'pastel'`). | done | Opening Group & Sort lets users switch among `Classic P6`, `High-Contrast P6`, and `Pastel` palettes; `Classic P6` is selected automatically when Classic P6 skin is enabled. |

### Area 3 — Classic P6 Gantt Chart Bars, Milestones, Logic & Timescale (`P6C-13`..`P6C-19`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| P6C-13 | W3 | F07 | P6C-03 | Classic P6 activity bar semantic tokens: green non-critical remaining (`#167A35`, 5.43:1), red critical remaining (`#C81E1E`, 5.74:1), and dark-blue actual completed (`#1D4E89`, 8.39:1) with split actual/remaining bar on in-progress activities. | done | Completed activities draw dark-blue bars, in-progress activities split dark-blue actual left of Data Date and green/red remaining right of Data Date, and not-started activities draw green (non-critical) or red (critical) bars. |
| P6C-14 | W3 | F07 | P6C-03 | Thin yellow/gold baseline bar (`#EAB308` fill, `#8A6500` 1px border, 5.33:1) tucked directly beneath each activity bar (`4px` height, `1px` gap) with variance readout in hover tooltip. | done | When baseline display is enabled, every activity with a baseline renders a crisp `4px` gold bar directly under its primary bar without overlapping the next row. |
| P6C-15 | W3 | F07 | P6C-03 | Black WBS summary bracket bars (`#171717`, `5px` horizontal beam with downward `5px` triangular end-caps) spanning every WBS band row. | done | Every WBS summary row draws a crisp black bracket bar spanning from earliest child start to latest child finish with downward triangular end-caps. |
| P6C-16 | W3 | F07 | P6C-03 | Solid black diamond milestones (`#171717`, `10×10` rotated 45° diamond, completed/critical variants) with crisp right-aligned date/name labels. | done | Start and Finish milestones (`TT_Mile`, `TT_FinMile`, `0d` milestones) render as centered solid black diamonds aligned cleanly to the milestone date tick. |
| P6C-17 | W3 | F07 | P6C-03 | Sharp orthogonal dark-blue (`#1E3A5F`, 11.50:1) and driving/critical red (`#C81E1E`, 5.74:1) relationship arrows with crisp triangular arrowheads for FS/SS/FF/SF links. | done | Enabling relationship lines draws 90° orthogonal routed paths with arrowheads that highlight driving links in red and preserve hover/beam filtering. |
| P6C-18 | W3 | F07 | P6C-03 | Classic multi-tier timescale header (Year/Quarter major tier + Month/Week/Day minor tier) with crisp `1px` vertical tick gridlines and subtle grey weekend/non-work shading (`#EEF1F5`). | done | Header height matches the Activity Table header row to the exact pixel; vertical tick lines and `#EEF1F5` weekend columns align across the full chart height. |
| P6C-19 | W3 | F07 | P6C-03 | Crisp `2px` solid blue vertical Data Date line (`#1D5BB8`, 6.48:1) plus Progress Spotlight, Progress Line, and Curtain overlays aligned cleanly to the classic grid. | done | Data Date renders as a continuous `2px` `#1D5BB8` vertical rule from timescale header to bottom row; Progress Spotlight, Progress Line, and Curtains render above weekend shading without obscuring bar edges. |

### Area 4 — P6 Skin Toggle, Layout Integration & Bottom Pane Harmony (`P6C-20`..`P6C-24`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| P6C-20 | W1 | F07 | P6C-04 | Clean P6 skin toggle (`Classic P6` vs `Modern Solvarium`) in the Gantt toolbar and P6 `View > Table & Gantt Style` menu, defaulting to `Classic P6` when P6 Mode is active and persisted in layout settings (`gantt.p6Skin`). | done | Opening P6 Mode activates `Classic P6` by default; clicking the toolbar/menu toggle switches instantaneously between `Classic P6` and `Modern Solvarium` and persists across reloads. |
| P6C-21 | W1 | F07 | P6C-04 | Strict mode isolation: Standard, Spider, and Simple modes remain 100% untouched; switching out of P6 Mode never leaks Classic P6 CSS tokens or bar overrides. | done | Switching to Standard, Spider, or Simple mode renders identical Modern Solvarium B1 styling with zero `--p6c-*` rules applied. |
| P6C-22 | W2 | F07 | P6C-04 | Crisp `1px` vertical splitter between Activity Table and Gantt Chart with drag-resize and double-click auto-fit, enforcing `1:1` pixel-synchronized row heights (`24px`) across scroll and zoom. | done | Playwright geometry check proves `Math.abs(tableRow.top - ganttRow.top) === 0` and `tableRow.height === 24` for every visible row across scroll positions and zoom levels. |
| P6C-23 | W2 | P6BP | P6C-04 | Classic P6 bottom details panel (`P6BP`) border and tab strip harmony — crisp `1px` top splitter and flat classic tab bar for Activity Details, Trace Logic, Resource Usage Profile, and Usage Spreadsheets without removing any control. | done | In Classic P6 skin, `P6BP` displays a crisp `1px` top border and classic flat tab styling while keeping all 16 Activity Details tabs and all 4 docked pane views intact. |
| P6C-24 | W1 | F07 | P6C-04 | All Classic P6 colors strictly defined via `--p6c-*` CSS semantic tokens in `app/src/styles.css` `:root` and mapped in `app/src/design/b1-screens.css` / `p6mode.css` with zero raw hex violations. | done | `npm run test:design-tokens` passes with `0` raw color violations and `PALETTE_P6_CLASSIC` mirrors the exact token values for SVG/PDF export. |
| P6C-25 | W3 | F07 | P6C-04 | OpenXER-style viewport-clamped right-click context menu on the Gantt chart canvas (without breaking Activity Table menus) with Skin switcher, 5-theme Gantt Theme selector, 8 quick Chart Details toggles (Baseline, Links, Weekend shading, Data Date line, Progress Spotlight, Progress Line, Sight lines, Line Numbers), and `Bars & Chart Details...` launcher. | done | Right-clicking the Gantt canvas opens `[data-testid="gantt-chart-ctx-menu"]` clamped inside the viewport, dismissible via Escape/click-outside, with working toggles and zero interference with Activity Table context menus. |
| P6C-26 | W3 | F07 | P6C-04 | Five switchable WCAG AA/AAA Gantt Theme presets (`p6-default`, `print-hc`, `ocean`, `sand`, `dark-slate`) working cleanly under both `Classic P6` and `Modern Solvarium` skins as an independent persisted store field (`ganttTheme`) with compact toolbar quick-picker. | done | Switching `ganttTheme` across all 5 presets works independently of `p6Skin`, persists in `panels.js` `sanitize()` and `settings.js` `normalizeSettings()`, and passes WCAG AA/AAA contrast and `npm run test:design-tokens`. |
| P6C-27 | W3 | F07 | P6C-04 | Visual one-click Template & Scheduling Layout switcher popover (with token-based mini preview cards for Classic P6 vs Modern Solvarium, 5 theme swatches, 5 ready-made Scheduling Layout presets, and quick links to Save/Open Layout & Bars/Chart Details) plus Scheduling Layout entries in the Gantt right-click menu. | done | Clicking the toolbar switcher opens `[data-testid="gantt-visual-switcher"]` with Classic/Modern preview cards, 5 theme swatches, and 5 one-click Scheduling Layouts; applying any layout updates table/Gantt live without reload or data loss, and subsequent skin/theme/detail edits remain independent. |
