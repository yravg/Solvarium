# Roadmap: Classic Primavera P6 / OpenXER Full Chrome in P6 Mode

- **Plan:** [p6-classic-chrome.plan.md](../plans/p6-classic-chrome.plan.md)
- **PRD / Spec:** [p6-classic-chrome.prd.md](../requirements/p6-classic-chrome.prd.md) (`P6R-01`..`P6R-24` — **0 `done`**, **24 `planned`**)
- **Design Canvas:** [docs/design/p6-classic-chrome-canvas/project/Main.dc.html](../design/p6-classic-chrome-canvas/project/Main.dc.html)
- **Handoff:** [p6-classic-chrome.md](../handoff/p6-classic-chrome.md)
- **Spekin Flow:** `?stage=planning` -> `?stage=spec` -> `?stage=design` (Stage 1 PR — `feat/p6-classic-chrome-canvas`) -> **Wave 1–3 Build (Post-Approval)**

---

## Status Summary

| Phase / Wave | Scope | Screens | PRD IDs | Status |
|---|---|---|---|---|
| **Stage 1: Plan, PRD & `/spec-to-canvas`** | Architecture plan, 3-wave roadmap, formal PRD (`P6R-01`..`P6R-24`) registered in `prd-record.json` & `PRD-RECORD.md`, 4 feature boards + Cover + Index (`docs/design/p6-classic-chrome-canvas/`), real `1600×900` Before screenshots, WCAG AAA/AA verification, slop/lint/render gates | `F07`, `P6BP`, `F09`, `F44` | All 24 (`P6R-01`..`P6R-24`) | `done` |
| **Wave 1: Classic Ribbon, Menu Bar & Switching** | `--p6c-chrome-*` semantic tokens, `header.p6Chrome` store field + `sanitize()`, compact `66px` silver-slate beveled Ribbon (~33% height saved), `24px` Menu Bar & `22px` dense dropdowns with icon gutter + shortcuts + steel-blue hover, Visual Switcher & Ribbon Classic/Modern control, 5-theme harmonization, strict mode isolation | `F07` | `P6R-01`..`P6R-07`, `P6R-20`..`P6R-24` | `planned` |
| **Wave 2: Classic Bottom Details (`P6BP`) & Status Bar** | Raised folder-style desktop tabs, compact beveled `Details \| Trace Logic \| Usage Profile \| Usage Sheet` switcher, dense 3–4 column form grid with `22px` inset inputs, compact spreadsheet mini-tables, classic etched-cell desktop Status Bar | `P6BP` | `P6R-08`..`P6R-13` | `planned` |
| **Wave 3: Classic Left/Right Panes & P6 Dialogs** | Item 117 default-closed panes respected; on-demand Left Navigator (`24px` header, boxed `-`/`+`, `22px` rows, solid steel-blue selection) + `1px` beveled Left Rail, Right 2-column Property-Grid Inspector (clean Agent tab), `28px` steel-blue title bars on P6 Modal Dialogs (`F9`, `F44`, `F24`, `F209`, `F211`) | `F07`, `F09`, `F44`, `F24`, `F209`, `F211` | `P6R-14`..`P6R-19` | `planned` |

---

## Milestone Checklists

### Stage 1 — Spekin Plan, PRD & Design Canvas (Current PR)
- [x] Planning: `docs/plans/p6-classic-chrome.plan.md` & `docs/roadmap/p6-classic-chrome.md`
- [x] Spec: `docs/requirements/p6-classic-chrome.prd.md` (`P6R-01`..`P6R-24`) registered in `prd-record.json` & `PRD-RECORD.md` (`npm run test:prd-record` green)
- [x] Before captures: 4 real `1600×900` screenshots of Primavera P6 Mode (`b-p6-ribbon.png`, `b-p6-menu-dropdown.png`, `b-p6-bottom-details.png`, `b-p6-panes.png`) + chrome slices
- [x] Design Canvas: `docs/design/p6-classic-chrome-canvas/project/` (`Main`, `Index`, `P6R-01`..`P6R-04`) + `canvas-states.json`
- [x] Quality gates: WCAG AAA/AA contrast verified, tastemaker slop-scan (`0` errors), `lint_boards.mjs` (`0` failures), `render_boards.mjs` (`0` console errors, `0` broken images, `0` overflow), `npm run test:rules`, `npm run test:design-tokens`, `npm run test:fast`

### Wave 1 — Classic Ribbon, Menu Bar & Switching (Post-Approval)
- [ ] Add `--p6c-chrome-*` semantic tokens (light + `dark-slate`) to `app/src/styles.css` `:root`
- [ ] Add `p6Chrome: 'classic' | 'modern'` to `panels.js` (`sanitize()`) and bind `data-p6-chrome` on `.ws-host` in `WindowHost.jsx`
- [ ] Implement compact silver-slate beveled Ribbon (`<= 68px` height, sharp `2px` corners, dense grouped commands)
- [ ] Implement classic `24px` Menu Bar & `22px` dense dropdowns (left icon gutter, right shortcuts, solid `#1D4E89` hover, `1px` dividers)
- [ ] Add independent `Chrome / Ribbon Style (Classic | Modern)` control in Visual Template/Layout Switcher & Ribbon bar
- [ ] Verify Standard, Spider, and Simple modes remain 100% untouched

### Wave 2 — Classic Bottom Activity Details (`P6BP`) & Status Bar (Post-Approval)
- [ ] Implement raised folder-style desktop tabs & compact beveled bottom dock switcher (`Details | Trace Logic | Usage Profile | Usage Sheet`)
- [ ] Implement dense 3–4 column form grid (`22px` `1px` inset inputs) and compact spreadsheet mini-tables (`Predecessors`, `Successors`, `Resources`, etc.)
- [ ] Implement classic etched-cell desktop Status Bar (`1px` vertical dividers across Project, User, Data Date, Duration, BAC, Overloads, Finish Date, `WASM`)

### Wave 3 — Classic Left/Right Panes & P6 Modal Dialogs (Post-Approval)
- [ ] Keep Left Navigator and Right Inspector closed by default (Item 117)
- [ ] Style Left Navigator (`24px` steel-slate header, boxed `-`/`+`, `22px` dense rows, solid `#1D4E89` selection) & `1px` beveled Left Rail
- [ ] Style Right Inspector as dense 2-column Property Grid with collapsible steel-slate category headers (keeping Agent tab clean)
- [ ] Style P6 Modal Dialogs (`F9`, `F44`, `F24`, `F209`, `F211`) with `28px` steel-blue `#1B3B6F` title bars & crisp `2px` desktop frames
- [ ] Prove all states in Playwright against `canvas-states.json` (`0` pageerrors, `0` horizontal overflow)
