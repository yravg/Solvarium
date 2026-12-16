# Plan: Classic Primavera P6 / OpenXER Full Chrome in P6 Mode

- **Status:** Stage 1–3 Complete (Planning -> PRD Spec -> `/spec-to-canvas` Design Canvas; ready for build approval)
- **Date:** 2026-12-16
- **Owner:** Enrico
- **PRD / Spec:** [p6-classic-chrome.prd.md](../requirements/p6-classic-chrome.prd.md) (`P6R-01`..`P6R-24`)
- **Roadmap:** [p6-classic-chrome.md](../roadmap/p6-classic-chrome.md)
- **Design Canvas:** [docs/design/p6-classic-chrome-canvas/project/Main.dc.html](../design/p6-classic-chrome-canvas/project/Main.dc.html) (4 feature boards + Cover + Index)
- **Builds On:** PR #56 (`3f2209ee1` — Classic Primavera P6 Activity Table & Gantt Chart style in P6 Mode)

---

## 1. Strategic Objective & Architecture Rules

Extend PR #56's Classic Primavera P6 Activity Table & Gantt style to the **surrounding Primavera P6 Mode desktop chrome** — Ribbon, Menu Bar & dropdowns, Bottom Activity Details (`P6BP`), Status Bar, Left Navigator & Rail, Right Property-Grid Inspector, and P6 Modal Dialogs (`F9`, `F44`, `F24`, `F209`, `F211`) — so the entire Primavera P6 Mode workspace looks and feels like classic desktop Primavera P6 / OpenXER, while remaining **100% switchable** with Modern Solvarium chrome at any time.

### Measured Baseline (Before — `origin/main` `3f2209ee1` at `1600×900`)
- Activity Table & Gantt Chart already render crisp Classic P6 (`--p6c-*` tokens, `24px` rows, L0–L4 WBS bands, green/red/blue/gold bars).
- Surrounding shell chrome is still Modern Solvarium B1:
  - Ribbon height: **`98px`** (+ `36px` tab strip = `134px` vertical overhead), airy rounded buttons, soft white cards, rounded teal pills.
  - P6 Menu Bar (`32px`) & floating dropdowns: rounded corners, tall rows, no classic desktop left icon gutter or solid steel-blue hover band.
  - Bottom Activity Details (`P6BP`): rounded teal pill switcher (`Details`), rounded inputs/buttons, soft borderless tabs.
  - Left Navigator: `36px` header, `28px` rows, chevron arrows, soft rounded dark-teal pill selection.
  - Right Properties Pane: rounded collapsible cards instead of a dense 2-column classic Property Grid.
  - Status Bar: flat modern strip without classic etched-cell desktop dividers.

### Hard Guardrails
1. **Effortless Classic ↔ Modern Switching (Rule 5 — Add, Never Replace):**
   - Introduce an independent store field `header.p6Chrome: 'classic' | 'modern'` persisted cleanly via `app/src/workspace/logic/panels.js` `sanitize()` and exposed on `.ws-host[data-p6-chrome="classic|modern"]` in `app/src/workspace/WindowHost.jsx`.
   - **Default & Coupling:** In Primavera P6 Mode, when `p6Skin === 'classic'`, `p6Chrome` defaults to `'classic'`; switching `p6Skin` to `'modern'` switches `p6Chrome` to `'modern'` unless the user explicitly overrides **Chrome / Ribbon Style (`Classic` | `Modern`)** inside the Visual Template/Layout Switcher popover (`[data-testid="gantt-visual-switcher"]`) or Ribbon/View menu.
   - **Zero Controls Removed:** Every tab, command, menu item, filter, search (`Ctrl+K`), mode selector, quick pin, layout preset, and quick action stays reachable.
2. **Strict P6-Mode Isolation:** All Classic P6 Chrome CSS rules scope strictly under `.ws-host[data-mode="p6"][data-p6-chrome="classic"]`. Standard, Spider, and Simple modes remain 100% untouched.
3. **100% `--p6c-*` Semantic CSS Tokens:** Every new Classic Chrome color lives in `app/src/styles.css` `:root` (plus `[data-gantt-theme="dark-slate"]` dark-surface overrides). Zero raw hex colors in `shell-*.css`, `b1-screens.css`, `p6mode.css`, or JSX styles (`npm run test:design-tokens` = `0` violations).
4. **WCAG AA / AAA Contrast Verified:** Every text, muted label, shortcut, hover highlight, and dialog title bar pair is verified via `tastemaker-tokens/scripts/contrast.mjs` (`>= 7.58:1` AAA on all light Classic chrome pairs; `>= 5.17:1` AA / `>= 8.57:1` AAA on `dark-slate`).
5. **Respect Item 117 (`default-closed panes`):** Left Navigator and Right Inspector stay **closed by default** on every clean session; Classic pane styling applies cleanly whenever opened on demand.
6. **Stage 1 Scope Isolation:** This Stage 1 PR touches **only** docs, PRD registries, canvas boards/screenshots, handoff docs, and `~/.claude/canvas-to-app-memory/projects/solvarium.md` — zero edits to `app/src/**` or `engine-rs/**`.

---

## 2. Semantic Token Specification (Extending `--p6c-*` in `app/src/styles.css`)

All existing PR #56 `--p6c-*` table/Gantt tokens are reused verbatim. The following Classic Chrome tokens extend `--p6c-*`:

| Token | Light Value | `dark-slate` Override | Role | WCAG Contrast (Measured via `contrast.mjs`) |
|---|---|---|---|---|
| `--p6c-chrome-bg` | `#E4E8EE` | `#1E293B` | Ribbon, pane, and status bar silver-slate surface | Base surface |
| `--p6c-chrome-bar` | `#D8DFE9` | `#263348` | Menu bar, pane header, inactive tab, category header | Structural bar |
| `--p6c-chrome-surface` | `#F0F3F7` | `#222E42` | Secondary form/mini-table chrome surface | Form surface |
| `--p6c-chrome-hi` | `#FFFFFF` | `#3B4B66` | `1px` top/left crisp desktop bevel highlight | Structural bevel |
| `--p6c-chrome-lo` | `#9AA5B4` | `#0F172A` | `1px` bottom/right crisp desktop bevel shadow | Structural bevel |
| `--p6c-chrome-border` | `#AEB7C4` | `#3B4B66` | `1px` crisp frame, input, and menu border | Structural border |
| `--p6c-chrome-ink` | `#172033` | `#E2E8F0` | Primary chrome text (Ribbon, menus, tabs, grids) | `13.23:1` on `#E4E8EE` / `12.13:1` on `#D8DFE9` / `11.87:1` dark (AAA) |
| `--p6c-chrome-muted` | `#334155` | `#CBD5E1` | Secondary labels, group captions, keyboard shortcuts | `8.42:1` on `#E4E8EE` / `7.72:1` on `#D8DFE9` / `8.57:1` dark (AAA) |
| `--p6c-chrome-hover-bg` | `#1D4E89` | `#2563EB` | Solid steel-blue menu/tree active hover & selection | Active highlight |
| `--p6c-chrome-hover-ink` | `#FFFFFF` | `#FFFFFF` | Text on solid steel-blue hover & selection | `8.39:1` light (AAA) / `5.17:1` dark (AA) |
| `--p6c-chrome-title-bg` | `#1B3B6F` | `#1E3A5F` | Classic P6 modal dialog `28px` steel-blue title bar | Dialog header |
| `--p6c-chrome-title-ink` | `#FFFFFF` | `#FFFFFF` | Modal dialog title bar text & close glyph | `11.04:1` (AAA) |
| `--p6c-chrome-input-bg` | `#FFFFFF` | `#0F172A` | Classic `22px` `1px` inset form & property input | `16.27:1` with `#172033` (AAA) |
| `--p6c-chrome-gutter` | `#EEF1F5` | `#263348` | Dropdown menu `26px` left icon gutter | `15.82:1` with `#171717` (AAA) |
| `--p6c-chrome-tab-active` | `#FFFFFF` | `#1E293B` | Active raised folder-style tab body | `16.27:1` light (AAA) |

---

## 3. Screen & Canvas Board Allocation

| Board File | Screen ID | Capability Area | Wave | PRD IDs | Canvas Feature IDs |
|---|---|---|---|---|---|
| `P6R-01-classic-ribbon-menus.dc.html` | `F07` | Classic Primavera P6 / OpenXER Compact Ribbon, `24px` Menu Bar & Dense Dropdowns | Wave 1 | `P6R-01`..`P6R-07` | `PRR01`..`PRR07` |
| `P6R-02-classic-bottom-details.dc.html` | `P6BP` | Classic Bottom Activity Details (Raised Folder Tabs, Dense Form, Mini-Tables) & Etched Status Bar | Wave 2 | `P6R-08`..`P6R-13` | `PRR08`..`PRR13` |
| `P6R-03-classic-panes-dialogs.dc.html` | `F07` + `F09` + `F44` | Classic Left Navigator/Rail, Right Property-Grid Inspector (Default Closed per Item 117) & P6 Modal Dialogs | Wave 3 | `P6R-14`..`P6R-19` | `PRR14`..`PRR19` |
| `P6R-04-classic-vs-modern-switch.dc.html` | `F07` | Classic ↔ Modern Chrome Switching, Independent Toggle, 5-Theme Harmonization & Mode Isolation | Wave 1–3 | `P6R-20`..`P6R-24` | `PRR20`..`PRR24` |

---

## 4. Three-Wave Implementation Plan (Post-Approval)

### Wave 1 — Classic Primavera P6 / OpenXER Ribbon, Menu Bar & Switching (`P6R-01`..`P6R-07`, `P6R-20`..`P6R-24`)
- **Tokens & State:** Add `--p6c-chrome-*` semantic tokens to `app/src/styles.css` `:root` (with `dark-slate` theme harmonization). Add `p6Chrome: 'classic' | 'modern'` to `app/src/workspace/logic/panels.js` (`sanitize()`) and bind `data-p6-chrome` on `.ws-host` in `app/src/workspace/WindowHost.jsx`.
- **Compact Ribbon:** Style `.ws-host[data-mode="p6"][data-p6-chrome="classic"] .ribbon` in `app/src/workspace/shell/shell-top.css` / `app/src/design/b1-screens.css` — silver-slate `--p6c-chrome-bg`, `1px` beveled group frames, sharp `2px` corners, compact `66px` Ribbon height (cutting `~32.6%` vertical height vs `98px` Before), dense grouped command buttons (`16×16` icons, `11px` crisp labels).
- **Classic `24px` Menu Bar & Dropdowns:** Style `.p6bar` (`app/src/workspace/p6mode/p6mode.css`) and `.wq-cm` (`ContextMenu`) under `data-p6-chrome="classic"` — `24px` height, `22px` dense menu rows, `26px` `#EEF1F5` left icon gutter, right-aligned monospace shortcuts (`F9`, `Ctrl+F`, `F7`), solid `#1D4E89`/`#FFFFFF` hover highlight, `1px` separators, zero floating pill shadows.
- **Switcher Control:** Add independent **Chrome / Ribbon Style (`Classic` | `Modern`)** toggle inside the Visual Template/Layout Switcher popover (`GanttTab.jsx` / `GanttVisualSwitcher`) and Ribbon/View menu.
- **Gate:** `npm run test:design-tokens`, `npm run test:p6mode`, `npm run test:rules`, `npm run typecheck`, Playwright measurement proving Ribbon height `<= 68px`, `0` clipped controls, `0` pageerrors, and clean Standard/Spider/Simple isolation.

### Wave 2 — Classic Bottom Activity Details (`P6BP`) & Etched Status Bar (`P6R-08`..`P6R-13`)
- **Raised Folder Tabs & Compact Switcher:** Style `.ws-bottom[data-screen="P6BP"]` under `data-p6-chrome="classic"` (`shell-bottom.css` / `b1-screens.css`) — raised folder tabs (`2px 2px 0 0` corners, active tab seamless with `#FFFFFF` body), compact `22px` beveled `Details | Trace Logic | Usage Profile | Usage Sheet` switcher, `1px` top splitter.
- **Dense Form & Mini-Tables:** Style `Header.jsx`, `General.jsx`, `Status.jsx`, `Links.jsx`, `Resources.jsx`, and `Grid.jsx` under `data-p6-chrome="classic"` — 3–4 column dense grid, `22px` `1px` inset inputs, `22px` spreadsheet mini-table rows with `1px` beveled headers on `--p6c-chrome-surface`.
- **Etched Status Bar:** Style `.ws-status` under `data-p6-chrome="classic"` — `22px` height, `--p6c-chrome-bg`, crisp `1px` sunken vertical cell dividers between Project, User, Data Date, Duration, BAC, Overloads, Finish Date, and `WASM` engine badge.
- **Gate:** `npm run test:p6bp`, `npm run test:design-tokens`, Playwright verification of all `P6BP` tabs, dock views, and status bar cells at `1600×900` (`0` overflow, `0` pageerrors).

### Wave 3 — Classic Left Navigator, Right Property-Grid Inspector & P6 Modal Dialogs (`P6R-14`..`P6R-19`)
- **Default-Closed Panes Guarantee (Item 117):** Verify clean session keeps Left Navigator and Right Inspector closed; apply Classic styling when opened on demand.
- **Left Navigator & Left Rail:** Style `.ws-nav` and `.ws-lrail` (`shell-left.css` / `b1-screens.css`) under `data-p6-chrome="classic"` — `24px` steel-slate header, boxed `12×12` `-`/`+` tree expanders, `22px` dense rows, solid `#1D4E89`/`#FFFFFF` active selection, `1px` beveled rail buttons.
- **Right Property-Grid Inspector:** Style `.ws-insp` (`shell-right.css` / `b1-screens.css`) under `data-p6-chrome="classic"` — dense 2-column Property Grid with collapsible `--p6c-chrome-bar` category headers, `1px` cell gridlines, `22px` rows, while preserving clean Agent tab layout.
- **P6 Modal Dialog Chrome:** Style P6 modal frames (`F9`, `F44`, `F24`, `F209`, `F211`) under `data-p6-chrome="classic"` — `28px` `#1B3B6F`/`#FFFFFF` steel-blue title bar, crisp `2px` frame border, beveled footer buttons.
- **Gate:** `npm run test:fast`, `npm run test:design-tokens`, `npm run build`, Playwright E2E clicking through every `canvas-states.json` state (`0` pageerrors, `0` horizontal overflow).
