# Plan: Classic Primavera P6 Visual Style for Activity Table & Gantt Chart in P6 Mode

- **Status:** Stage 1–3 Complete (Planning -> PRD Spec -> `/spec-to-canvas` Design Canvas; ready for build approval)
- **Date:** 2026-12-16
- **Owner:** Enrico
- **PRD / Spec:** [p6-classic-gantt-table.prd.md](../requirements/p6-classic-gantt-table.prd.md) (`P6C-01`..`P6C-24`)
- **Roadmap:** [p6-classic-gantt-table.md](../roadmap/p6-classic-gantt-table.md)
- **Design Canvas:** [docs/design/p6-classic-gantt-canvas/project/Main.dc.html](../design/p6-classic-gantt-canvas/project/Main.dc.html) (4 feature boards + Cover + Index)

---

## 1. Strategic Objective & Architecture Rules

Deliver an authentic, high-density **Classic Primavera P6** visual skin for the **Activity Table** and **Gantt Chart** when Solvarium is in **P6 Mode**, so veteran P6 schedulers immediately recognize the classic spreadsheet grid, hierarchical color-coded WBS bands, green/red/dark-blue bars, gold baseline bars, black WBS summary brackets, black diamond milestones, orthogonal relationship arrows, and blue Data Date line — while keeping Solvarium's modern B1 engineering quality, WCAG AA/AAA legibility, and zero-removal guarantee.

### Hard Guardrails
1. **Add, Never Replace (Toggleable Skin):** Introduce a clean `Classic P6` vs `Modern Solvarium` skin switch (`gantt.p6Skin: 'classic' | 'modern'`), defaulting to **`Classic P6`** when P6 Mode is active. Users can flip back to `Modern Solvarium` in one click from the Gantt toolbar or P6 `View > Table & Gantt Style` menu. No existing control, column, or pane is removed.
2. **Strict Mode Isolation:** Standard, Spider, and Simple modes remain 100% untouched. Classic P6 CSS rules scope strictly under `html[data-mode="p6"][data-p6-skin="classic"]` (or `.gt-p6-classic` container attribute).
3. **100% CSS Semantic Tokens:** Every Classic P6 color lives as a `--p6c-*` semantic token in `app/src/styles.css` `:root` (and mirrored in `PALETTE_P6_CLASSIC` in `app/src/workspace/logic/ganttPanes.js` for SVG/Canvas/PDF export parity). Zero raw hex colors in `b1.css`, `b1-screens.css`, `p6mode.css`, or JSX styles — preserving `npm run test:design-tokens`.
4. **WCAG AA / AAA Legibility:** Every WBS band (L0–L4), header, selection row, and bar color is verified via `tastemaker-tokens/scripts/contrast.mjs` (`>= 7.0:1` AAA for all text bands, `>= 4.7:1` AA for all Gantt bars on both white paper and weekend shading).
5. **Parallel Track Isolation:** Implementation touches only Gantt/Table/P6-mode UI, CSS tokens, and display-state layers — zero edits to `engine-rs/**`, `app/src/engine/**`, `app/src/workspace/logic/calcEngine.js`, `app/src/state/schedule.js`, or `app/src/workspace/windows/F44Window.jsx`.

---

## 2. Semantic Token Specification (`--p6c-*`)

| Token | Value | Role | WCAG Contrast (Measured) |
|---|---|---|---|
| `--p6c-cell-bg` / `--p6c-cell-ink` | `#FFFFFF` / `#171717` | Activity cell paper & text | `17.93:1` (AAA) |
| `--p6c-grid-line` | `#C8CED8` | 1px crisp horizontal & vertical cell gridlines | Structural border |
| `--p6c-hdr-bg` / `--p6c-hdr-ink` | `#E2E7EF` / `#172033` | Flat slate bevelled column header row | `13.10:1` (AAA) |
| `--p6c-hdr-bevel-hi` / `--p6c-hdr-bevel-lo` | `#FFFFFF` / `#9AA5B4` | Top/left highlight & bottom/right bevel edge | Structural bevel |
| `--p6c-sel-bg` / `--p6c-sel-ink` | `#D2E4F8` / `#0F2342` | Selected activity row highlight | `12.09:1` (AAA) |
| `--p6c-wbs-l0-bg` / `--p6c-wbs-l0-ink` | `#1B3B6F` / `#FFFFFF` | WBS Level 0 (Project Root) deep navy band | `11.04:1` (AAA) |
| `--p6c-wbs-l1-bg` / `--p6c-wbs-l1-ink` | `#2E5B88` / `#FFFFFF` | WBS Level 1 steel blue band | `7.08:1` (AAA) |
| `--p6c-wbs-l2-bg` / `--p6c-wbs-l2-ink` | `#D6EEF8` / `#0F2942` | WBS Level 2 soft cyan/sky band | `12.32:1` (AAA) |
| `--p6c-wbs-l3-bg` / `--p6c-wbs-l3-ink` | `#D9F2E1` / `#10331D` | WBS Level 3 pale green/mint band | `11.72:1` (AAA) |
| `--p6c-wbs-l4-bg` / `--p6c-wbs-l4-ink` | `#FCF3C6` / `#3B2E00` | WBS Level 4 pale yellow/cream band | `11.91:1` (AAA) |
| `--p6c-bar-rem` | `#167A35` | Non-critical remaining activity bar (green) | `5.43:1` on `#FFFFFF` / `4.79:1` on `#EEF1F5` (AA) |
| `--p6c-bar-crit` | `#C81E1E` | Critical remaining activity bar (red) | `5.74:1` on `#FFFFFF` / `5.06:1` on `#EEF1F5` (AA) |
| `--p6c-bar-act` | `#1D4E89` | Actual completed bar (dark blue) | `8.39:1` on `#FFFFFF` / `7.40:1` on `#EEF1F5` (AAA) |
| `--p6c-bar-bl-fill` / `--p6c-bar-bl-edge` | `#EAB308` / `#8A6500` | Thin gold baseline bar tucked beneath activity bar | `5.33:1` edge on `#FFFFFF` / `4.70:1` on `#EEF1F5` (AA) |
| `--p6c-bar-wbs` | `#171717` | Black WBS summary bracket bar & end-caps | `17.93:1` (AAA) |
| `--p6c-milestone` | `#171717` | Solid black diamond milestone | `17.93:1` (AAA) |
| `--p6c-link` / `--p6c-link-crit` | `#1E3A5F` / `#C81E1E` | Orthogonal dark-blue & driving red logic arrows | `11.50:1` / `5.74:1` (AAA/AA) |
| `--p6c-weekend` | `#EEF1F5` | Subtle grey non-work / weekend vertical shading | Structural tint |
| `--p6c-dd-line` | `#1D5BB8` | Crisp 2px vertical blue Data Date line | `6.48:1` on `#FFFFFF` / `5.72:1` on `#EEF1F5` (AA) |

---

## 3. Screen & Canvas Board Allocation

| Board File | Screen ID | Capability Area | PRD IDs | Canvas Feature IDs |
|---|---|---|---|---|
| `P6C-01-classic-table.dc.html` | `F07` | Classic P6 Activity Table (gridlines, bevel headers, 24px density, selection, inline edit) | `P6C-01`..`P6C-06` | `PCC01`..`PCC06` |
| `P6C-02-classic-wbs-bands.dc.html` | `F07` | Hierarchical Color-Coded WBS Bands (L0–L4, `-`/`+` boxes, band totals, Group & Sort) | `P6C-07`..`P6C-12` | `PCC07`..`PCC12` |
| `P6C-03-classic-gantt-bars.dc.html` | `F07` | Classic P6 Gantt Bars, Gold Baseline, Black WBS Brackets, Diamonds, Orthogonal Links, DD Line | `P6C-13`..`P6C-19` | `PCC13`..`PCC19` |
| `P6C-04-p6-skin-toggle.dc.html` | `F07` + `P6BP` | Classic P6 vs Modern Solvarium Toggle, 1px Splitter, 1:1 Row Sync & Docked Bottom Pane Harmony | `P6C-20`..`P6C-24` | `PCC20`..`PCC24` |

---

## 4. Three-Wave Implementation Plan (Post-Approval)

### Wave 1 — Semantic Tokens, Skin Toggle State & Mode Isolation (`P6C-20`, `P6C-21`, `P6C-24`)
- Add `--p6c-*` semantic tokens to `app/src/styles.css` `:root`.
- Add `p6Skin: 'classic'` default (when in P6 Mode) to `app/src/analysis/gantt/settings.js` (`normalizeSettings`) and expose toggle in Gantt toolbar (`GanttTab.jsx`) + P6 `View > Table & Gantt Style` (`app/src/workspace/p6mode/menu.js`, `actionsView.js`).
- Add `PALETTE_P6_CLASSIC` and `P6_CLASSIC_BANDS` (L0–L4 WCAG AAA) in `app/src/workspace/logic/ganttPanes.js` and `app/src/analysis/gantt/groupSort.js`.
- **Gate:** `npm run test:design-tokens`, `npm run test:p6mode`, `npm run test:rules`, `npm run typecheck`.

### Wave 2 — Classic Activity Table & Hierarchical WBS Bands (`P6C-01`..`P6C-12`, `P6C-22`, `P6C-23`)
- Style classic spreadsheet `1px` cell borders, bevelled slate column headers, `24px` exact row height, monospace/tabular numeric columns, crisp selection highlight, inline edit box, and `1px` table/Gantt splitter in `app/src/design/b1-screens.css` / `p6mode.css` scoped to Classic P6 skin.
- Render boxed `-`/`+` WBS tree toggles and L0–L4 color-coded bands with rolled-up totals and optional Gantt-side band tint.
- Align `P6BP` docked bottom pane top border and tab strip cleanly with Classic P6 chrome.
- **Gate:** `npm run test:p6bp`, `npm run test:design-tokens`, Playwright visual/geometry audit proving `1:1` pixel row alignment (`tableRow.top === ganttRow.top` and `height === 24` across all visible rows) and `0` horizontal overflow.

### Wave 3 — Classic P6 Gantt Bars, Brackets, Diamonds, Orthogonal Links & Overlays (`P6C-13`..`P6C-19`)
- Wire Classic P6 bar renderer in `app/src/state/ganttView.js` + `app/src/views/GanttTab.jsx`: green remaining, red critical, dark-blue actual split, thin gold baseline bar tucked beneath, black WBS bracket bars with downward triangular end-caps, solid black diamond milestones, sharp orthogonal `#1E3A5F` / `#C81E1E` relationship arrows, classic 2-tier timescale header with crisp tick gridlines, `#EEF1F5` weekend shading, and `2px` `#1D5BB8` Data Date line.
- Verify SVG/PNG/PDF export parity when Classic P6 skin is active.
- **Gate:** `npm run test:fast`, `npm run build`, Playwright E2E clicking through every `canvas-states.json` state (`0` pageerrors, `<= 1%` pixel diff target).
