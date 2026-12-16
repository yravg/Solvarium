# Plan: `.slv` Universal Spider-Superset Engine & Global OpenXER Parity

- **Owner:** Enrico (`AUTOMODE=ON` concrete engineering decisions recorded below)
- **Date:** 2026-12-17
- **Architecture:** [../architecture/slv-universal-engine.md](../architecture/slv-universal-engine.md)
- **Roadmap:** [../roadmap/slv-universal-parity.md](../roadmap/slv-universal-parity.md)
- **PRD:** [../requirements/slv-universal-parity.prd.md](../requirements/slv-universal-parity.prd.md) (`SLV-01`..`SLV-48`)
- **Design Canvas:** [../design/slv-universal-parity-canvas/project/Main.dc.html](../design/slv-universal-parity-canvas/project/Main.dc.html)

---

## 1. Objective & Scope

Promote Solvarium from P6-only OpenXER parity (`PXO-01`..`PXO-68`, PRs `#46`–`#52`: 58 done, 8 partial, 2 deferred) to **global, format-universal OpenXER + Spider-superset parity** anchored on a single lossless canonical container **`.slv` (`SLV1`)** powered by in-place Rust crates (`solvarium-core`, `solvarium-sprj`, `solvarium-xer`, `solvarium-p6-cpm`, `solvarium-wasm`).

Every capability — minute-level CPM, multi-baseline EVM, progress automation, enterprise dictionaries, EPS multi-project editing, Global Change, and atomic `solv.*` CLI/MCP CRUD — must work identically whether the user opens `.slv`, `.sprj`, `.xer`, P6 `.xml`, MSPDI `.xml` / `.mpp`, `.json`, or multi-sheet `.xlsx`.

### Out of Scope for Stage 1 (This PR)
- Zero edits to runtime code (`engine-rs/`, `app/src/`, `server/`) so Stage 1 stays 100% conflict-free with open PRs `#73`, `#74`, `#75`.
- `F212` is reserved for PR `#73` (`Engine Benchmark`); new permanent screens in Build Waves B–C start at `F213` and `F214`.
- No proprietary binary `.mpp` write engine (MSPDI XML full round-trip + `.mpp` read/metadata probe only).

---

## 2. Concrete Engineering Decisions (Automode)

| ID | Decision | Rationale |
|---|---|---|
| **SD-1** | **`.slv` (`SLV1`) is a deterministic ZIP+JSON container with an embedded `envelope/` folder.** | Inspectable, diffable, fast to stream in Rust and WASM (`flate2`/`zip`), zero native C deps, and preserves raw `.sprj` tags / `.xer` `%T` tables / XML trees without data loss. |
| **SD-2** | **Strict in-place crate extension (zero new parallel parser crates).** | Extends `solvarium-core`, `solvarium-sprj`, `solvarium-xer`, `solvarium-p6-cpm`, and `solvarium-wasm` directly, avoiding crate sprawl and keeping `Cargo.toml` workspace builds fast. |
| **SD-3** | **Reserve `F212` for PR `#73`; allocate `F213` (`Enterprise Dictionaries`) and `F214` (`EPS & Multi-Project Workspace`).** | Consolidates Step Templates, 5-Tier Rates, Hierarchical Cost Accounts, Project-Wide Expenses, and Shared Dictionaries into one clean tabbed window (`F213`) and EPS + Multi-Project into `F214`, avoiding dialog proliferation while satisfying Solvarium's workspace contract. |
| **SD-4** | **Preserve `?engine=js` oracle fallback permanently in `engineApi.js`.** | Enables continuous differential testing (Rust WASM == JS oracle) in `F212` Benchmark and safe fallback if an edge-case foreign file hits an uncertified path. |
| **SD-5** | **100% clean-room implementation for all Rust/JS code and `F206` multi-format skills.** | Zero third-party source copied; passes `npm run test:licences` and keeps Solvarium's strict Rust clippy (`unwrap_used = "deny"`) and comment-count ratchet clean. |
| **SD-6** | **4 non-overlapping build waves with strict file-ownership boundaries.** | Allows Waves A–D to execute sequentially or with parallel sub-tracks without merge conflicts on `engine-rs/`, `app/src/workspace/`, or `server/bridge/`. |

---

## 3. Four-Wave Build Architecture & File Ownership

### Wave A — Rust `.slv` Universal Engine, Multi-Format In-Place Crates, Corpus Golden Parity & 10k/35k Scale Benchmarks (`SLV-01`..`SLV-05`, `SLV-12`, `SLV-30`..`SLV-38`)
- **Owned Paths:** `engine-rs/crates/solvarium-core/**`, `engine-rs/crates/solvarium-sprj/**`, `engine-rs/crates/solvarium-xer/**`, `engine-rs/crates/solvarium-p6-cpm/**`, `engine-rs/crates/solvarium-wasm/**`, `app/src/engine/engineApi.js`, `app/scripts/test-p6-golden.mjs`, `app/scripts/bench-*.mjs`, `app/src/workspace/windows/F212Window.jsx` (after PR `#73` merges).
- **Deliverables:**
  1. `SLV1` canonical IR + codec + `SourceEnvelope` in `solvarium-core`.
  2. Lossless `.sprj` ↔ `.slv` in `solvarium-sprj`.
  3. Lossless `.xer` / P6 XML / MSPDI XML / `.mpp` probe / multi-sheet XLSX ↔ `.slv` + merge/conflict engine + multi-baseline export in `solvarium-xer`.
  4. Universal minute-level CPM + Spider rules + leveling + `scale_arena` in `solvarium-p6-cpm`.
  5. Wire `test-p6-golden.mjs` onto Rust engine + multi-format corpus round-trip & leveled-XER replay tests.
  6. Add 10k & 35k deterministic scale fixtures into `F212` Benchmark and `npm run bench:engine:gate`.

### Wave B — Format-Universal Interchange, Baselines, Enterprise Dictionaries & UI Polish (`SLV-06`..`SLV-11`, `SLV-13`..`SLV-19`, `SLV-26`..`SLV-28`)
- **Owned Paths:** `app/src/workspace/catalog.js` (`F213`), `app/scripts/fid-lock.json`, `app/src/workspace/features/F213.js`, `app/src/workspace/windows/F213Window.jsx`, `app/src/workspace/windows/F12*`, `app/src/workspace/windows/F16*`, `app/src/workspace/windows/F17*`, `app/src/workspace/windows/F209Window.jsx`, `app/src/workspace/p6bp/**`, `app/src/workspace/p6mode/**`, `app/src/views/GanttTab.jsx`.
- **Closes all 8 remaining `partial` PXO rows:**
  - `PXO-03` (`SLV-07`): Replace Existing + Merge/Update per-dictionary (`keep`/`update`/`copy`) conflict modal across all formats.
  - `PXO-04` (`SLV-08`): Dedicated transactional `File > Undo Last Import` + pre-import rollback snapshot.
  - `PXO-06` (`SLV-09`): Multi-sheet universal/P6 XLSX (`TASK`, `TASKPRED`, `TASKRSRC`, `SLV`/`SPRJ`) round-trip with field-diff preview.
  - `PXO-09` (`SLV-10`): Multi-baseline export (`.slv` native + multi-baseline `PROJECT` rows in XER / XML / JSON).
  - `PXO-27` (`SLV-14`, `SLV-15`): Enterprise Step Templates dictionary (`F213`) + bulk `Assign > Steps`.
  - `PXO-31` (`SLV-16`, `SLV-17`): 5-tier effective-dated `RSRCRATE` / multi-component cost rates + Role/Shift calendar editor (`F213` / `F17`).
  - `PXO-34` (`SLV-18`, `SLV-19`): Hierarchical Cost Accounts (`ACCOUNT`) tree editor + project-wide Expenses register (`F213`).
  - `PXO-52` (`SLV-26`..`SLV-28`): Independent-layout 2nd editable Activities view, split window tab groups, and bottom-dock `Activity Table` / `Gantt Chart` panes in `P6BP`.
- **Additional Wave B Wiring:** `.slv` Open/Save/Import/Export in File menu, `F12`, `F16`; remaining P6 menubar loose ends (`View > Progress Line` / `dxBarButtonProgressLine`, `View > Lock the Toolbars`, `File > Refresh Data`, `Tools > Summarize`).

### Wave C — Shared Workspace Enterprise Dictionaries (`PXO-08`) & EPS Hierarchy / Multi-Project Editing (`PXO-59`) (`SLV-20`..`SLV-25`, `SLV-29`)
- **Owned Paths:** `app/src/projects/store.js`, `app/src/workspace/catalog.js` (`F214`), `app/scripts/fid-lock.json`, `app/src/workspace/features/F214.js`, `app/src/workspace/windows/F214Window.jsx`, `app/src/workspace/windows/F213Window.jsx` (Shared tab), `engine-rs/crates/solvarium-server/**`.
- **Deliverables:**
  1. Shared cross-project enterprise dictionaries (`schema 3` equivalent) in `.slv` workspace store with `where_used` usage tracking, safe-delete guards, and per-project-to-shared migration (`SLV-20`, `SLV-21`).
  2. Permanent screen `F214`: EPS hierarchy editor, portfolio rollups, multi-project side-by-side editable Activities view across heterogeneous formats, and cross-project external link editor (`SLV-22`..`SLV-25`, `SLV-29`).

### Wave D — Format-Universal CLI/MCP Full CRUD Parity, Clean-Room Skills, Dual Review & Live Deploy (`SLV-39`..`SLV-48`)
- **Owned Paths:** `server/bridge/p6CrudTools.mjs`, `server/bridge/changesApply.mjs`, `server/bridge/catalog.mjs`, `server/bridge/playbooks.mjs`, `app/src/views/skilllab/**`, `app/scripts/test-bridge-*.mjs`, `docs/handoff/slv-universal-parity.md`.
- **Deliverables:**
  1. Format-universal `solv.changes.apply` (`solvarium-changes/1`) over `.slv`/`.sprj`/`.xer`/XML/MSPDI/JSON.
  2. Full OpenXER `COVERAGE.md` parity across all entity domains: relationships, codes, notebooks, UDFs, feedback, expenses, risks, WPs & docs, WBS CRUD/EV/notebooks, project registers (issues, thresholds, `monitor_thresholds`, funding, `set_project`), full baseline lifecycle (`add`/`convert`/`copy`/`delete`/`restore`/`revert`), calendar/resource/rate/account/step-template/curve dictionary CRUD, `recalculate_costs`, `top_down_estimate`, `export-scurve`, `export-earned-hours`, `export-xlsx`/`import-xlsx`, `export-pdf`, `paths`, `lookahead`.
  3. Clean-room multi-format scheduling skills added to `F206`.
  4. Spekin dual review (Spec + Standards), benchmark verification, deploy to `https://solvarium.tail314bf8.ts.net`, and live Aside E2E verification.

---

## 4. Verification Strategy

| Stage / Wave | Mandatory Automated Gates |
|---|---|
| **Stage 1 (This PR)** | `npm run test:rules`, `npm run test:prd-record`, `npm run test:design-tokens`, `npm run test:registry`, `lint_boards.mjs` (0 errors + `canvas-states.json`), zero runtime diffs (`engine-rs/`, `app/src/`, `server/` untouched). |
| **Wave A** | `cargo fmt --check`, `cargo clippy --release --all-targets -- -D warnings`, `cargo test --release`, `npm run test:engine-rs`, `npm run test:engine-wasm`, `npm run test:p6-golden`, `npm run test:xer`, `npm run test:spider`, `npm run test:xml`, `npm run bench:engine:gate`. |
| **Wave B** | Wave A + `npm run test:registry`, `npm run test:design-tokens`, `npm run test:p6mode`, `npm run test:p6bp`, `npm run test:baselines`, `npm run typecheck`, `npm run build` + Playwright E2E (0 pageerrors, 0 overflow). |
| **Wave C** | Wave B + multi-project EPS & shared-dictionary persistence/migration tests + Playwright E2E across `F213` & `F214`. |
| **Wave D** | Full fast gate + `npm run test:bridge`, `npm run test:bridge-catalog`, `npm run test:mcp`, `npm run test:licences`, Spekin Spec & Standards reviews, live Tailscale desk Aside check. |
