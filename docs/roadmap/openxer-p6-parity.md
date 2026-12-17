# Roadmap: Solvarium P6 Mode — OpenXER Parity

- **Plan:** [openxer-p6-parity.plan.md](../plans/openxer-p6-parity.plan.md)
- **PRD / Spec:** [openxer-p6-parity.prd.md](../requirements/openxer-p6-parity.prd.md) (`PXO-01`..`PXO-68` — **68 `done`**, **0 `partial`**, **0 `deferred`**, **0 `missing`**)
- **Gap Audit:** [openxer-p6-gap-audit.md](../handoff/openxer-p6-gap-audit.md)
- **Design Canvas:** [docs/design/p6-openxer-canvas/project/Main.dc.html](../design/p6-openxer-canvas/project/Main.dc.html)
- **Spekin Link:** `https://spekin.tail314bf8.ts.net/l/yravgsolvarium` (`?stage=planning` -> `?stage=spec` -> `?stage=design`)

---

## Status Summary

| Phase / Wave | Scope | Screens | PRD IDs | PR & Commit SHA | Status |
|---|---|---|---|---|---|
| **Stage 0–3: Audit, Plan, PRD, Canvas** | 68-feature gap audit, plan, roadmap, formal PRD (`PXO-01`..`PXO-68`), 12 `/spec-to-canvas` boards | `F110`, `F209`, `F210`, `F211`, `F34`, `F77`, `F24`, `F85`, `F47`, `F173`, `P6BP` | All 68 | PR `#46` (`3d87f8b25`) | `done` |
| **Wave 1: Rust P6 CPM** | Minute-level `WorkCalendar` + overnight shifts, Actual Dates OOS, Expected Finish, Multiple Float Paths, Suspend/Resume, WASM + `F110` | `F110` | `PXO-10`..`PXO-22`, `PXO-28`, `PXO-29` | PR `#47` (`fc26412fc`) | `done` |
| **Wave 2B: Rust Leveling & Lossless XER** | Minute-level P6 resource leveling, `TT_Rsrc`, lossless `solvarium-xer` crate | `engine-rs/` | `PXO-01`, `PXO-19`, `PXO-37` | PR `#48` (`c15f0e457`) | `done` |
| **Wave 2A: Baselines, Curves & Progress** | `F209` Baselines Manager, `F34` Update Progress / Apply Actuals, Progress Spotlight/Line, `F210` Curves & Financial Periods, `Schedule Comparison -> F36` | **`F209`**, **`F210`**, `F34`, `F77`, Gantt | `PXO-23`..`PXO-26`, `PXO-30`, `PXO-32`, `PXO-33`, `PXO-39`..`PXO-46` | PR `#49` (`9103cb32e`) | `done` |
| **Wave 4: Agent CRUD & Playbooks** | Transactional `solvarium-changes/1`, 18 granular P6 CRUD MCP/CLI tools, 11 playbooks, one-click Connect AI Agents (`F173`), 21/21 coverage gate | `F173`, `server/bridge` | `PXO-62`..`PXO-68` | PR `#50` (`2ba34bdf0`) | `done` |
| **Wave 3A: Filters, Health & Reports** | `F24` nested All/Any + `DD+3W` filters, `F85` Check Schedule click-to-filter Gantt, `F47` Starter P6 Reports Pack, `.rpt` importer, S-Curve & Earned Hours XLSX | `F24`, `F85`, `F47` | `PXO-07`, `PXO-49`, `PXO-55`, `PXO-61` | PR `#51` (`1a870f86d`) | `done` |
| **Wave 3B: Global Change, Docked Panes, Gantt & Edits** | `F211` Global Change, `P6BP` Docked Bottom Panes (Trace Logic, Usage Profile, Usage Sheet), Gantt curtains/sight lines/line numbers/date-interval grouping/Auto-Schedule, Dissolve/Renumber/ACP/Wizards | **`F211`**, `P6BP`, Gantt | `PXO-20`, `PXO-35`, `PXO-36`, `PXO-48`, `PXO-50`, `PXO-51`, `PXO-53`, `PXO-54`, `PXO-56`..`PXO-58` | PR `#52` (`7c967aaf3`) | `done` |
| **`.slv` Wave B: Partial PXO Closure** | Conflict Policy modal (`PXO-03`), `Undo Last Import` (`PXO-04`), Multi-sheet XLSX diff (`PXO-06`), Multi-baseline export (`PXO-09`), `F213` Enterprise Dictionaries (`PXO-27`/`31`/`34`), 2nd editable Activities view + `P6BP` Table/Gantt (`PXO-52`) | **`F213`**, `F12`, `F16`, `F17`, `F209`, `P6BP`, Gantt | `PXO-03`, `PXO-04`, `PXO-06`, `PXO-09`, `PXO-27`, `PXO-31`, `PXO-34`, `PXO-52` | PR `#80` (`70b2ba98e`) | `done` |
| **`.slv` Wave C: Deferred PXO Closure** | Shared workspace enterprise dictionaries (`PXO-08`, `F213` Shared tab + `solvarium-server`) & permanent screen `F214` EPS hierarchy editor + multi-project side-by-side editable Activities/Gantt (`PXO-59`) | **`F214`**, `F213` (Shared tab), `solvarium-server` | `PXO-08`, `PXO-59` | PR `#81` (`9589109c0`) | `done` |

---

## Milestone Checklists

### Spekin-First Gate (Pre-Build — PR `#46`)
- [x] Copy 68-feature gap audit to `docs/handoff/openxer-p6-gap-audit.md`
- [x] Publish Stage 1 Planning docs (`openxer-p6-parity.plan.md`, `openxer-p6-parity.md`)
- [x] Publish Stage 2 PRD (`openxer-p6-parity.prd.md`) passing `prd_status.mjs` and `test:prd-record`
- [x] Publish Stage 3 `/spec-to-canvas` boards (`docs/design/p6-openxer-canvas/project/*.dc.html`, `canvas.json`, `canvas-states.json`)

### Wave 1 — Rust P6 CPM Engine (`P6-01`, PR `#47`)
- [x] `solvarium-p6-cpm` crate: minute-level `WorkCalendar` with overnight shifts (`CAL-1..10`)
- [x] Full P6 CPM in Rust: progress, Data Date, 9 constraints + secondary, `TT_LOE`/`TT_WBS`, `Actual Dates` OOS (`REL-8..9`)
- [x] Native `Use Expected Finish Dates` (`EXP-1..2`, `REL-10`) replacing 357-round `p6Alias.js` loop
- [x] `Suspend`/`Resume`, per-link driving flag & relationship free float, `Multiple Float Paths` (`FEAT-2`)
- [x] `solvarium-wasm` + `engineApi.js` door with `?engine=js` fallback
- [x] `F110` UI options + `Auto-Schedule` toggle

### Wave 2 — Baselines, Progress, Curves & Rust Leveling (`P6-02`..`P6-04`, PRs `#48` & `#49`)
- [x] Register permanent screens `F209` (Baselines Manager) and `F210` (Resource Curves & Financial Periods)
- [x] Maintain/Assign Project + 3 User Baselines, selective `Update Baseline` with diff preview, multi-baseline EVM
- [x] `F34` `Update Progress` (to Data Date), `Apply Actuals` (`Auto Compute Actuals`), `Recalculate Assignment Costs`
- [x] Gantt `Progress Spotlight` shading & jagged `Progress Line` overlay
- [x] 21-point `RSRCCURVDATA` curve editor, Financial Period Calendars, `Store Period Performance` (`TASKFIN`/`TRSRCFIN`)
- [x] Assignment lag / `rate_source` / overtime factor + P6-exact minute-level leveling mode + lossless `solvarium-xer` crate
- [x] Wire P6 `Tools > Schedule Comparison` -> `F36`

### Wave 3 — P6 Table, Gantt, Logic, Global Change & Reports (`P6-05`..`P6-09`, PRs `#51` & `#52`)
- [x] Register permanent screen `F211` (Global Change): If All/Any -> Then/Else, dry-run diff, exception log, atomic Commit/Undo
- [x] `P6BP` Docked Bottom Pane switcher: Activity Details | Trace Logic | Resource Usage Profile | Usage Spreadsheets
- [x] `F24` nested All/Any filter AST + relative date tokens (`DD`, `DD+3W`, `PS`, `PF`)
- [x] Weekly/monthly Group & Sort intervals, band page breaks, Gantt curtains, text attachments, sight lines, line numbers
- [x] Activity Critical Path commands + `F85` Check Schedule click-to-filter Gantt
- [x] `Edit > Dissolve Activity`, `Renumber Activity IDs`, New Activity & New Resource Wizards
- [x] `F47` Starter P6 Reports Pack, `.rpt` importer, Batch Reports, S-Curve & Earned Hours XLSX

### Wave 4 — Agent P6 CRUD, Transactional Batches & Coverage Gate (`P6-10`, PR `#50`)
- [x] Transactional `solv.changes.apply` (`solvarium-changes/1`) with `--dry-run`, `meta` provenance, `--recalculate false`
- [x] 18 granular P6 CRUD `solv.*` MCP/CLI tools + `solv.playbook.list/get` (11 playbooks)
- [x] `F173` one-click "Connect AI Agents" config writer (backup + connection test)
- [x] Automated App-to-CLI/MCP coverage CI gate (`test:bridge-catalog` 21/21 tools, 100%)

### Follow-Up Closure (Completed in `.slv` Waves B & C — PRs `#80` & `#81`)
- [x] Closed all 8 previously-`partial` rows in PR `#80` (`70b2ba98e`): `PXO-03`, `PXO-04`, `PXO-06`, `PXO-09`, `PXO-27`, `PXO-31`, `PXO-34`, `PXO-52`.
- [x] Closed both previously-`deferred` rows in PR `#81` (`9589109c0`): `PXO-08` (Shared workspace enterprise dictionaries in `F213` + `store.js` + `solvarium-server`) and `PXO-59` (permanent screen `F214` EPS hierarchy editor & multi-project side-by-side editable Activities/Gantt).
- [x] **68/68 `PXO` rows `done`** (`0` `partial`, `0` `deferred`, `0` `missing`).
