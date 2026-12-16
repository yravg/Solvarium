# Roadmap: Solvarium P6 Mode — OpenXER Parity

- **Plan:** [openxer-p6-parity.plan.md](../plans/openxer-p6-parity.plan.md)
- **PRD / Spec:** [openxer-p6-parity.prd.md](../requirements/openxer-p6-parity.prd.md) (`PXO-01`..`PXO-68`)
- **Gap Audit:** [openxer-p6-gap-audit.md](../handoff/openxer-p6-gap-audit.md) (68 features: 15 Have, 41 Partial, 12 Missing)
- **Design Canvas:** [docs/design/p6-openxer-canvas/project/Main.dc.html](../design/p6-openxer-canvas/project/Main.dc.html)
- **Spekin Link:** `https://spekin.tail314bf8.ts.net/l/yravgsolvarium` (`?stage=planning` -> `?stage=spec` -> `?stage=design`)

---

## Status Summary

| Phase / Wave | Scope | Screens | PRD IDs | Canvas Boards | Status |
|---|---|---|---|---|---|
| **Stage 0: Audit** | 68-feature OpenXER v0.1.2 vs Solvarium P6 Mode gap audit | — | All 68 | — | `done` (`docs/openxer-p6-gap-audit`) |
| **Stage 1: Planning** | Plan, phased roadmap, versioned audit on `main` | — | All 68 | — | `done` (this PR) |
| **Stage 2: Spec** | Formal PRD with stable IDs, screen mapping, acceptance criteria | All | `PXO-01`..`PXO-68` | — | `done` (this PR) |
| **Stage 3: Design** | `/spec-to-canvas` 10 feature boards + Cover + Index + manifest | `F110`, `F209`, `F210`, `F211`, `F34`, `F77`, `F24`, `F85`, `F47`, `F173`, `P6BP` | `PXO-01`..`PXO-68` | `P6-01`..`P6-10` | `done` (this PR) |
| **Wave 1: Rust P6 CPM** | Minute-level `WorkCalendar` + overnight shifts, Actual Dates OOS, Expected Finish, Multiple Float Paths, WASM + `F110` | `F110` | `PXO-10`..`PXO-22` | `P6-01` | `building` (`feat/p6-wave1-rust-cpm`) |
| **Wave 2: Baselines & Progress** | `F209` Baselines Manager, `F34` Update Progress / Apply Actuals, Progress Spotlight/Line, `F210` Curves & Financial Periods, P6 Leveling | `F209`, `F210`, `F34`, `F77`, Gantt | `PXO-23`..`PXO-46` | `P6-02`, `P6-03`, `P6-04` | `building` (`feat/p6-wave2-baselines-progress`) |
| **Wave 3: P6 UI, Logic & Reports** | `F211` Global Change, `P6BP` Docked Bottom Panes, `F24` Nested `DD+3W` Filters, Gantt overlays, `F85` Critical Path & Check Schedule filter, Dissolve/Renumber, `F47` Reports & S-Curve XLSX | `F211`, `P6BP`, `F24`, `F85`, `F47` | `PXO-07`, `PXO-35`, `PXO-36`, `PXO-47`..`PXO-61` | `P6-05`, `P6-06`, `P6-07`, `P6-08`, `P6-09` | `planned` |
| **Wave 4: Agent CRUD & Interchange** | Transactional `solvarium-changes/1`, granular P6 CRUD MCP/CLI, Playbooks, one-click Connect AI Agents (`F173`), lossless Rust XER, coverage gate | `F173`, `F206`, `server/bridge` | `PXO-01`..`PXO-09`, `PXO-62`..`PXO-68` | `P6-10` | `planned` |

---

## Milestone Checklists

### Spekin-First Gate (Pre-Build)
- [x] Copy 68-feature gap audit to `docs/handoff/openxer-p6-gap-audit.md`
- [x] Publish Stage 1 Planning docs (`openxer-p6-parity.plan.md`, `openxer-p6-parity.md`)
- [x] Publish Stage 2 PRD (`openxer-p6-parity.prd.md`) passing `prd_status.mjs` and `test:prd-record`
- [x] Publish Stage 3 `/spec-to-canvas` boards (`docs/design/p6-openxer-canvas/project/*.dc.html`, `canvas.json`, `canvas-states.json`)
- [x] Pass tastestack slop-scan (0 errors), contrast checks (>= 4.5:1), `lint_boards.mjs` (0 fails), `render_boards.mjs` (0 errors/0 overflow), and Solvarium fast gates

### Wave 1 — Rust P6 CPM Engine (`P6-01`)
- [ ] `solvarium-p6-cpm` crate: minute-level `WorkCalendar` with overnight shifts (`CAL-1..10`)
- [ ] Full P6 CPM in Rust: progress, Data Date, 9 constraints + secondary, `TT_LOE`/`TT_WBS`, `Actual Dates` OOS (`REL-8..9`)
- [ ] Native `Use Expected Finish Dates` (`EXP-1..2`, `REL-10`) replacing 357-round `p6Alias.js` loop
- [ ] `Suspend`/`Resume`, per-link driving flag & relationship free float, `Multiple Float Paths` (`FEAT-2`)
- [ ] `solvarium-wasm` + `engineApi.js` door with `?engine=js` fallback
- [ ] `F110` UI options + `Auto-Schedule` toggle + wire P6 `Tools > Schedule Comparison` -> `F36`

### Wave 2 — Baselines, Progress & Curves (`P6-02`, `P6-03`, `P6-04`)
- [ ] Register permanent screens `F209` (Baselines Manager) and `F210` (Resource Curves & Financial Periods)
- [ ] Maintain/Assign Project + 3 User Baselines, selective `Update Baseline` with diff preview, multi-baseline EVM
- [ ] `F34` `Update Progress` (to Data Date), `Apply Actuals` (`Auto Compute Actuals`), `Recalculate Assignment Costs`
- [ ] Gantt `Progress Spotlight` shading & jagged `Progress Line` overlay
- [ ] 21-point `RSRCCURVDATA` curve editor, Financial Period Calendars, `Store Period Performance` (`TASKFIN`/`TRSRCFIN`)
- [ ] Assignment lag / `rate_source` / overtime factor + P6-exact minute-level leveling mode

### Wave 3 — P6 Table, Gantt, Logic, Global Change & Reports (`P6-05`..`P6-09`)
- [ ] Register permanent screen `F211` (Global Change): If All/Any -> Then/Else, dry-run diff, exception log
- [ ] `P6BP` Docked Bottom Pane switcher: Activity Details | Trace Logic | Resource Usage Profile | Usage Spreadsheets
- [ ] `F24` nested All/Any filter AST + relative date tokens (`DD`, `DD+3W`, `PS`, `PF`)
- [ ] Weekly/monthly Group & Sort intervals, band page breaks, Gantt curtains, text attachments, sight lines, line numbers
- [ ] Activity Critical Path 6 commands + `F85` Check Schedule click-to-filter Gantt
- [ ] `Edit > Dissolve Activity`, `Renumber Activity IDs`, New Activity & New Resource Wizards
- [ ] `F47` Starter P6 Reports Pack, `.rpt` importer, Batch Reports, S-Curve & Earned Hours XLSX

### Wave 4 — Agent P6 CRUD, Transactional Batches & Lossless XER (`P6-10`)
- [ ] Transactional `solv.changes.apply` (`solvarium-changes/1`) with `--dry-run`, `meta` provenance, `--recalculate false`
- [ ] Granular P6 CRUD `solv.*` MCP/CLI tools + `solv.playbook.list/get`
- [ ] `F173` one-click "Connect AI Agents" config writer (backup + connection test)
- [ ] Automated App-to-CLI/MCP coverage CI gate
- [ ] Lossless Rust XER table store, Replace/Merge import modes, `Undo Last Import`
