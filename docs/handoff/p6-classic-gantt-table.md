# Handoff: Classic Primavera P6 Activity Table & Gantt Chart Style (`P6C-01`..`P6C-27`)

## Continue Prompt
```text
Repo: yravg/yravgSolvarium
Branch: feat/p6-classic-gantt-table-ui (PR open against main)
Read first: docs/handoff/p6-classic-gantt-table.md, docs/plans/p6-classic-gantt-table.plan.md, docs/requirements/p6-classic-gantt-table.prd.md
Status: All 27 requirements (P6C-01..P6C-27: Classic P6 Table/WBS/Gantt, Skin Toggle, OpenXER-style Gantt right-click Chart Details menu, 5 switchable Gantt Themes across Classic & Modern, and Visual Template & 5 Scheduling Layout switcher popover) are implemented, unit-tested, built, rebased onto origin/main (548c40368), and Playwright E2E State-gate verified at 1440x900.
Next step: Review and merge the open PR; after merge, run `npm run test:fast` on `main` (Node 24 via `.nvmrc`).
```

---

## Status Table

| Board / Area | PRD IDs | Status | Evidence |
|---|---|---|---|
| `P6C-01` Classic Activity Table | `P6C-01`..`P6C-06` | `done` | 1px `--p6c-grid-line` cell borders, slate bevelled headers (`--p6c-hdr-bg`), exact 24px rows (`19/19` rows measured `24px`, `0px` drift), selection highlight (`#D2E4F8`), tabular-nums |
| `P6C-02` Hierarchical WBS Bands | `P6C-07`..`P6C-12` | `done` | `P6_CLASSIC_BANDS` L0–L4 WCAG AAA (`11.04:1`..`12.32:1`), boxed `-`/`+` `.p6c-tree` toggles, rolled-up band totals, tuned Gantt-side band tints (`--p6c-tint-0..4`) |
| `P6C-03` Classic Gantt Chart | `P6C-13`..`P6C-19` | `done` | `PALETTE_P6_CLASSIC` green `#167A35` / red `#C81E1E` / dark-blue `#1D4E89` split bars, 4px gold baseline `#EAB308`/`#8A6500`, black WBS bracket bars (`.p6c-wbs-bar`) with downward triangular end-caps, 10x10 solid black diamonds, sharp 90deg orthogonal `#1E3A5F`/`#C81E1E` arrows, `#EEF1F5` weekend shading, 2px `#1D5BB8` Data Date line |
| `P6C-04` P6 Skin Toggle & Isolation | `P6C-20`..`P6C-24` | `done` | `Classic P6 | Modern Solvarium` segmented toggle in P6 Mode Gantt toolbar (`data-testid="gantt-p6-skin"`), `header.p6Skin` persisted in `panels.js` `sanitize()` & `settings.js` `normalizeSettings()`, strict `.ws-host[data-mode="p6"][data-p6-skin="classic"]` scoping, `P6BP` docked bottom pane tab harmony, `0` raw hex violations |
| `P6C-25` Gantt Right-Click Context Menu | `P6C-25` | `done` | OpenXER-style viewport-clamped `[data-testid="gantt-chart-ctx-menu"]` scoped to Gantt chart cells (`tableCtxOpenedChartMenu=0`), Skin switcher, 5-theme swatches, 8 live Chart Details toggles, `Bars & Chart Details...` launcher, Escape/click-outside dismiss |
| `P6C-26` 5 Switchable Gantt Themes | `P6C-26` | `done` | `p6-default`, `print-hc`, `ocean`, `sand`, `dark-slate` working independently under both `Classic P6` & `Modern Solvarium`, persisted via `ganttTheme` in `panels.js` `sanitize()` & `settings.js` `normalizeSettings()`, all WCAG AA/AAA verified (`5.37:1`..`21.00:1`) |
| `P6C-27` Visual Template & Layout Switcher | `P6C-27` | `done` | Compact toolbar popover (`[data-testid="gantt-visual-switcher"]`) with Classic/Modern visual preview cards, 5 theme swatches, 5 one-click Scheduling Layouts (`classic-p6-std`, `modern-default`, `baseline-progress`, `exec-print-hc`, `dark-control`), Save/Open Layout & Bars/Chart Details shortcuts |

---

## Changed Files (Strict Parallel Track Isolation Preserved)
Zero edits to `engine-rs/**`, `app/src/engine/**`, `app/src/workspace/logic/calcEngine.js`, `app/src/state/schedule.js`, or `app/src/workspace/windows/F44Window.jsx`.

- `app/src/styles.css` — added `--p6c-*` Classic P6 semantic tokens in `:root`
- `app/src/design/b1-screens.css` — added `.ws-host[data-mode="p6"][data-p6-skin="classic"]` scoped spreadsheet gridlines, bevel headers, `.p6c-tree` boxes, `.p6c-wbs-bar` downward end-caps, 1px splitter, and `P6BP` tab harmony (tokens only, `0` raw hex)
- `app/src/workspace/logic/panels.js` — added `P6_SKINS`, `DEFAULTS.header.p6Skin = 'classic'`, and `sanitize()` validation
- `app/src/analysis/gantt/settings.js` — added `P6_SKINS`, `p6Skin: 'classic'`, and `'classic'` in `bandPalette`
- `app/src/analysis/gantt/groupSort.js` — added `P6_CLASSIC_BANDS` (L0–L4 WCAG AAA) and `classicWbsBand(level)`
- `app/src/workspace/logic/ganttPanes.js` — added `PALETTE_P6_CLASSIC`, `LINE_P6_CLASSIC`, and `isP6ClassicActive()`
- `app/src/workspace/WindowHost.jsx` — exposed `data-mode` and `data-p6-skin` on `.ws-host` subscribed to `panels`
- `app/src/state/ganttView.js` — wired Classic P6 palette, 24px exact row heights, split actual/remaining bars, 4px gold baseline, black WBS brackets, black diamonds, orthogonal links, blue Data Date line, and `gtSetP6Skin`
- `app/src/views/GanttTab.jsx` — added `data-screen="F07"`, `data-p6-skin`, `data-feature="P6C-..."`, `Classic P6 | Modern Solvarium` toolbar toggle, boxed `-`/`+` tree glyphs, and `.p6c-wbs-bar`
- `app/scripts/test-p6-classic-gantt.mjs` — 8 unit tests covering skin state, `sanitize()` persistence, `normalizeSettings()`, L0–L4 bands, WCAG bar contrast, mode isolation, and CSS token scoping
- `docs/requirements/p6-classic-gantt-table.prd.md`, `docs/requirements/prd-record.json`, `docs/requirements/PRD-RECORD.md`, `docs/roadmap/p6-classic-gantt-table.md`

---

## Verification Evidence (Node 24.24.0)
- `node scripts/test-p6-classic-gantt.mjs`: **11/11 passed**
- `npm run test:jsx-literals`: **3 passed, 0 failed**
- `npm run test:design-tokens`: **all passed** (`0` legacy cream, `0` raw hex in `b1.css` / `b1-screens.css`)
- `npm run test:registry`: **486 records OK**
- `npm run test:rules`: **passed** (`26038 <= 26091` comment lines, `44 <= 44` analysis clocks)
- `npm run typecheck`: **0 errors**
- `npm run test:prd-record`: **all passed** (`1525` items in `86` areas, all 27 `P6C-01..P6C-27` = `done`)
- `npm run test:p6mode`: **799 + 301 + 36 + 177 checks passed**
- `npm run test:p6bp`: **66 checks passed**
- `npm run build`: **✓ built** (rebased onto `origin/main` `548c40368`)
- Playwright E2E State-gate @ `1440x900` against built `dist/`:
  - State 1 (`Classic P6` default in P6 Mode): `hostMode="p6"`, `hostSkin="classic"`, `f07Skin="classic"`, `f07Theme="p6-default"`, `19/19` rows measured exact `24px`, `maxTopDiff=0`, `maxHDrift=0`, `overflow=0`
  - State 2 (Row selection + `P6BP` docked bottom pane): `bpVisible=true`, `overflow=0`
  - State 3 (`Modern Solvarium` toggle + `ocean` theme independence): `oceanClassic={skin:"classic",theme:"ocean"}`, `oceanModern={skin:"modern",theme:"ocean"}`, `tableCtxOpenedChartMenu=0`, `dismissedByEsc=true`
  - State 4 (`Standard` mode isolation): `hostMode="solvarium"`, `hostSkin="modern"`, `f07Theme=null`, `skinTogglePresent=false`, `overflow=0`
  - State 5 (Right-click Gantt canvas + `dark-slate` + Sight lines): `clamped=true` (`rect={left:792,top:352,right:1040,bottom:843}` inside `1440x900`), `chartBg="rgb(15, 23, 42)"`, `sightLinesOn=true`, `overflow=0`
  - Errors: **`0` `pageerror`, `0` `console.error`**
  - Screenshots saved to:
    - `~/Documents/AsideReviews/solvarium-p6-classic/01-p6-classic-default.png`
    - `~/Documents/AsideReviews/solvarium-p6-classic/02-p6-classic-selection-bottom.png`
    - `~/Documents/AsideReviews/solvarium-p6-classic/03-p6-modern-toggle.png`
    - `~/Documents/AsideReviews/solvarium-p6-classic/04-standard-mode-isolated.png`
    - `~/Documents/AsideReviews/solvarium-p6-classic/05-gantt-rightclick-themes.png`
    - `~/Documents/AsideReviews/solvarium-p6-classic/06-visual-template-switcher.png`
