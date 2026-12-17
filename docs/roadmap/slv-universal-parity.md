# Roadmap: `.slv` Universal Spider-Superset Engine & Global OpenXER Parity

- **Architecture:** [slv-universal-engine.md](../architecture/slv-universal-engine.md)
- **Plan:** [slv-universal-parity.plan.md](../plans/slv-universal-parity.plan.md)
- **PRD / Spec:** [slv-universal-parity.prd.md](../requirements/slv-universal-parity.prd.md) (`SLV-01`..`SLV-48` — **48 requirements**, 4 build waves)
- **Design Canvas:** [docs/design/slv-universal-parity-canvas/project/Main.dc.html](../design/slv-universal-parity-canvas/project/Main.dc.html)
- **Handoff:** [slv-universal-parity.md](../handoff/slv-universal-parity.md)
- **Prior Baseline:** [openxer-p6-parity.md](./openxer-p6-parity.md) (`PXO-01`..`PXO-68`, PRs `#46`–`#52`)

---

## Wave Status Overview

| Wave | Scope | Permanent Screens / Surfaces | PRD IDs | Canvas Boards | Status |
|---|---|---|---|---|---|
| **Stage 1 (Spekin Spec + Canvas)** | `.slv` (`SLV1`) architecture, glossary/domain model, plan, roadmap, PRD (`SLV-01`..`SLV-48`), 5 real-chrome `/spec-to-canvas` boards, portable handoff | Docs & Canvas only (`F212`–`F214` specified) | All 48 (`SLV-01`..`SLV-48`) | `SLV-01`..`SLV-05` | `done` (PR `#76` `c2c85b28d`) |
| **Wave A — Rust `.slv` Engine & 10k/35k Benchmarks** | `SLV1` IR/codec + 10 typed domains + `SourceEnvelope` in `solvarium-core`; lossless `.sprj`/`.xer`/P6XML/MSPDI/MPP/XLSX bridges in-place; universal minute-level CPM + Spider rules + leveling in `solvarium-p6-cpm`; `test-p6-golden.mjs` on Rust; `1k`/`10k`/`35k` & 6-format scale benchmarks wired into `F212` | `engine-rs/`, `engineApi.js`, **`F212`** (Benchmark) | `SLV-01`..`SLV-05`, `SLV-12`, `SLV-30`..`SLV-38` (15 rows) | `SLV-01`, `SLV-04` | `done` (PR `#78` `4a8a524d3`, PR `#79` `29f2e1e06`) |
| **Wave B — Format-Universal Interchange, Dictionaries & UI Polish** | Closes all 8 `partial` PXO rows (`PXO-03/04/06/09/27/31/34/52`), `.slv` File/F12/F16 wiring, `F213` Enterprise Dictionaries, 2nd editable Activities view + bottom Table/Gantt, remaining P6 menubar loose ends | **`F213`**, `F12`, `F16`, `F17`, `F209`, `P6BP`, Gantt, P6 Menu | `SLV-06`..`SLV-11`, `SLV-13`..`SLV-19`, `SLV-26`..`SLV-28` (16 rows) | `SLV-01`, `SLV-02`, `SLV-03` | `done` (PR `#80` `70b2ba98e`) |
| **Wave C — Shared Dictionaries (`PXO-08`) & EPS Multi-Project (`PXO-59`)** | Shared cross-project enterprise dictionaries (`schema 3` equivalent) with usage tracking & migration; permanent screen `F214` EPS hierarchy editor & multi-project side-by-side editable Activities + external links | **`F214`**, `F213` (Shared tab), `store.js`, `solvarium-server` | `SLV-20`..`SLV-25`, `SLV-29` (7 rows) | `SLV-02`, `SLV-03` | `done` (PR `#81` `9589109c0`) |
| **Wave D — Full CLI/MCP CRUD Parity, Skills & Dual Review** | Format-universal `solvarium-changes/1`, 71 new `solv.*` tools (`156` total, `18/18` OpenXER domains), 5 clean-room multi-format skills (`F206`), final PRD sync (`48/48 SLV`, `68/68 PXO`), independent Spekin dual review & combined gate | `F173`, `F206`, `server/bridge/` | `SLV-39`..`SLV-48` (10 rows) | `SLV-05` | `done` (PR `#77` `786387325` + Final Sync PR) |

---

## Milestone Checklists

### Stage 1 — Spekin Spec + Canvas (This PR)
- [x] Author `docs/architecture/slv-universal-engine.md` (Glossary, Domain Model, `SLV1` Container Spec, In-Place Rust Architecture, Repo Standards)
- [x] Author `docs/plans/slv-universal-parity.plan.md` & `docs/roadmap/slv-universal-parity.md`
- [x] Author `docs/requirements/slv-universal-parity.prd.md` (`SLV-01`..`SLV-48`) and sync `prd-record.json` / `PRD-RECORD.md`
- [x] Generate 5 real-chrome `/spec-to-canvas` boards (`SLV-01`..`SLV-05`) + `Main.dc.html` + `Index.dc.html` + `canvas.json` + `canvas-states.json`
- [x] Pass all Stage 1 verification gates (`test:rules`, `test:prd-record`, `test:design-tokens`, `test:registry`, `lint_boards.mjs`, zero runtime diffs)

### Wave A — Rust `.slv` Universal Engine & Scale Benchmarks
- [x] `solvarium-core`: `slv_ir.rs`, `slv_codec.rs` (`SLV1` ZIP+JSON+SHA256), `source_envelope.rs`, `shared_dicts.rs`
- [x] `solvarium-sprj`: lossless `.sprj` ↔ `SlvProject` round-trip preserving raw tag stream & access metadata
- [x] `solvarium-xer`: lossless `.xer`, P6 `.xml`, MSPDI `.xml`, `.mpp` probe, multi-sheet `.xlsx` ↔ `SlvProject`, conflict merge policies, multi-baseline export
- [x] `solvarium-p6-cpm`: unified minute-level P6 + Spider CPM (`Productivity`/`Hammock`/`Switch`/`Trigger`/volume lags/ALAP/splits), unified P6/RSC/AIRL leveling, Global Change, baseline diff, 5-tier rates, `scale_arena`
- [x] `solvarium-wasm` + `app/src/engine/engineApi.js` universal door (`?engine=js` oracle preserved)
- [x] Wire `app/scripts/test-p6-golden.mjs` onto Rust engine + multi-format corpus round-trip & leveled-XER replay
- [x] Add 10k & 35k scale fixtures to `F212` Benchmark and `npm run bench:engine:gate`

### Wave B — Format-Universal Interchange, Enterprise Dictionaries & UI Polish
- [x] Wire `.slv` Open / Save / Import / Export in File menu, `F12`, `F16`
- [x] Implement Import Conflict Policy modal (`Create New` / `Replace Existing` / `Merge/Update` + per-dictionary `keep`/`update`/`copy`) (`PXO-03`)
- [x] Add dedicated `File > Undo Last Import` transactional rollback snapshot (`PXO-04`)
- [x] Add multi-sheet universal/P6 XLSX (`TASK`, `TASKPRED`, `TASKRSRC`, `SLV`/`SPRJ`) round-trip with field-diff preview (`PXO-06`)
- [x] Add multi-baseline export in `.slv`, XER (`PROJECT` rows), P6 XML, and JSON (`PXO-09`)
- [x] Register permanent screen `F213` (`Enterprise Dictionaries`): Step Templates + bulk `Assign > Steps` (`PXO-27`), 5-tier effective-dated `RSRCRATE` + Roles/Shifts (`PXO-31`), Hierarchical Cost Accounts tree + Project-wide Expenses register (`PXO-34`)
- [x] Add independent-layout 2nd editable Activities view, split window tab groups, and bottom-dock `Activity Table` / `Gantt Chart` in `P6BP` (`PXO-52`)
- [x] Wire remaining P6 menubar loose ends: `View > Progress Line` (`dxBarButtonProgressLine`), `View > Lock the Toolbars`, `File > Refresh Data`, `Tools > Summarize`

### Wave C — Shared Workspace Dictionaries (`PXO-08`) & EPS Multi-Project (`PXO-59`)
- [x] Implement Shared Workspace Dictionaries (`schema 3` equivalent) in `.slv` workspace store & `solvarium-server`
- [x] Add cross-project "Where Used" tracking, safe-delete guards, and per-project-to-shared migration in `F213`
- [x] Register permanent screen `F214` (`EPS & Multi-Project Workspace`): EPS hierarchy tree editor, portfolio rollups, multi-project side-by-side editable Activities across heterogeneous formats, and cross-project external link editor

### Wave D — Full CLI/MCP CRUD Parity, Multi-Format Skills & Live Deploy
- [x] Extend `solv.changes.apply` (`solvarium-changes/1`) to all formats (`.slv`, `.sprj`, `.xer`, P6 XML, MSPDI XML, JSON)
- [x] Expand `server/bridge/p6CrudTools.mjs` to 100% OpenXER `COVERAGE.md` parity (relationships, codes, notebooks, UDFs, feedback, expenses, risks, WPs/docs, WBS, project registers, full baseline lifecycle, dictionary CRUD, cost/estimation/paths/lookahead, multi-format exports)
- [x] Add clean-room multi-format scheduling skills pack to `F206`
- [x] Run Spekin dual review (Spec + Standards), benchmark gate, deploy to `https://solvarium.tail314bf8.ts.net`, and verify live via Aside
