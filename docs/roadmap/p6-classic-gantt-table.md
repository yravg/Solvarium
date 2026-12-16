# Roadmap: Classic Primavera P6 Visual Style for Activity Table & Gantt Chart

- **Plan:** [p6-classic-gantt-table.plan.md](../plans/p6-classic-gantt-table.plan.md)
- **PRD / Spec:** [p6-classic-gantt-table.prd.md](../requirements/p6-classic-gantt-table.prd.md) (`P6C-01`..`P6C-24` — **24 `done`**, **0 `planned`**)
- **Design Canvas:** [docs/design/p6-classic-gantt-canvas/project/Main.dc.html](../design/p6-classic-gantt-canvas/project/Main.dc.html)
- **Handoff:** [p6-classic-gantt-table.md](../handoff/p6-classic-gantt-table.md)
- **Spekin Flow:** `?stage=planning` -> `?stage=spec` -> `?stage=design` -> **Built & Verified (`feat/p6-classic-gantt-table-ui`)**

---

## Status Summary

| Phase / Wave | Scope | Screens | PRD IDs | Status |
|---|---|---|---|---|
| **Stages 1–3: Plan, PRD & `/spec-to-canvas`** | Implementation plan, roadmap, formal PRD (`P6C-01`..`P6C-24`), 4 feature boards + Cover + Index (`docs/design/p6-classic-gantt-canvas/`), WCAG AAA/AA verification, slop/lint/render gates | `F07`, `P6BP` | All 24 (`P6C-01`..`P6C-24`) | `done` |
| **Wave 1: Tokens, Skin Toggle & Isolation** | `--p6c-*` CSS semantic tokens, `gantt.p6Skin` default (`classic` in P6 Mode), toolbar & `View` menu switch, strict Standard/Spider/Simple isolation | `F07` | `P6C-20`, `P6C-21`, `P6C-24` | `done` |
| **Wave 2: Classic Table, WBS Bands & Pane Sync** | 1px spreadsheet gridlines, bevelled column headers, 24px density, selection & inline edit, L0–L4 WBS bands, `-`/`+` tree boxes, 1px splitter, `P6BP` bottom pane harmony | `F07`, `P6BP` | `P6C-01`..`P6C-12`, `P6C-22`, `P6C-23` | `done` |
| **Wave 3: Classic Gantt Bars, Logic & Overlays** | Green/red/dark-blue bars, gold baseline bar, black WBS brackets, black diamond milestones, sharp orthogonal arrows, 2-tier timescale, weekend shading, blue DD line | `F07` | `P6C-13`..`P6C-19` | `done` |

---

## Milestone Checklists

### Spekin-First Gate (Stages 1–3 — Current PR)
- [x] Stage 1 Planning: `docs/plans/p6-classic-gantt-table.plan.md` & `docs/roadmap/p6-classic-gantt-table.md`
- [x] Stage 2 Spec: `docs/requirements/p6-classic-gantt-table.prd.md` (`P6C-01`..`P6C-24`) registered in `PRD-RECORD.md` & `prd-record.json` (`npm run test:prd-record` green)
- [x] Stage 3 Design Canvas: `docs/design/p6-classic-gantt-canvas/project/` (`Main`, `Index`, `P6C-01`..`P6C-04`), real Solvarium chrome + Before screenshots + reference strips
- [x] Quality gates: WCAG contrast (`>= 4.7:1` bars, `>= 7.0:1` all WBS bands), tastemaker slop scan (`0` errors), `lint_boards.mjs` (`0` failures + `canvas-states.json`), `render_boards.mjs` (`0` console errors, `0` broken images, `0` overflow)

### Wave 1 — Tokens, Skin Toggle & Isolation (Post-Approval)
- [ ] Add `--p6c-*` semantic tokens to `app/src/styles.css` `:root`
- [ ] Add `p6Skin` setting (`'classic' | 'modern'`, default `'classic'` in P6 Mode) to `app/src/analysis/gantt/settings.js`
- [ ] Wire toolbar switch & P6 `View > Table & Gantt Style` menu without removing any existing control
- [ ] Verify Standard, Spider, and Simple modes remain 100% untouched

### Wave 2 — Classic Activity Table, WBS Bands & Pane Integration (Post-Approval)
- [ ] Implement classic 1px cell gridlines, flat slate bevelled headers, 24px row height, tabular alignment, crisp selection & inline edit
- [ ] Implement L0–L4 WCAG AAA WBS color bands, boxed `-`/`+` tree toggles, band totals, and `classic` default band palette
- [ ] Enforce 1px splitter & 1:1 pixel row height sync between table and Gantt across scroll/zoom
- [ ] Apply Classic P6 top border & tab harmony to `P6BP` docked bottom panes

### Wave 3 — Classic Gantt Bars, Brackets, Diamonds & Logic (Post-Approval)
- [ ] Render green remaining, red critical, dark-blue actual split bars, and 4px gold baseline bars tucked beneath
- [ ] Render black WBS summary bracket bars with downward triangular end-caps and solid black diamond milestones
- [ ] Render sharp orthogonal dark-blue / driving-red logic arrows with arrowheads
- [ ] Render classic 2-tier timescale header, subtle grey weekend shading, crisp 2px blue Data Date line, and aligned Spotlight/Progress Line/Curtain overlays
- [ ] Prove all states in Playwright against `canvas-states.json` (`0` pageerrors, `0` overflow, `1:1` row sync)
