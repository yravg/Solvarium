# Handoff: Wave 2B — Rust P6 Minute-Level Resource Leveling, TT_Rsrc & Lossless XER Crate

> **Status:** Implemented, Verified & PR Opened
> **Date:** 2026-12-16
> **Branch:** `feat/p6-wave2b-rust-leveling-xer` (branched from `origin/main` @ `fc26412fc`, after PR #47)
> **Audit / PRD Reference:** `docs/handoff/openxer-p6-gap-audit.md`, `docs/handoff/p6-wave1-rust-cpm.md`, `docs/requirements/openxer-p6-parity.prd.md`

---

## Continue Prompt

```text
Resume Wave 2B P6 Rust leveling and lossless XER work in yravg/yravgSolvarium on branch `feat/p6-wave2b-rust-leveling-xer`.
- Read first:
  1. AGENTS.md
  2. docs/handoff/p6-wave2b-rust-leveling-xer.md (this file)
  3. engine-rs/crates/solvarium-p6-cpm/src/level.rs and engine-rs/crates/solvarium-xer/src/lib.rs
  4. app/src/engine/engineApi.js (`engineApi.p6Level`), app/src/analysis/parity/timeCpm.js (`levelP6Resources`), and app/src/io/xer.js (`writeBackXER`)
- Verification gates (Node 24 via `.nvmrc`, Rust 1.99.1):
  - Rust: `cd engine-rs && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release`
  - JS/TS: `cd app && npm run test:rules && npm run typecheck && npm run test:design-tokens && npm run test:p6-parity-gaps && npm run test:xer && npm run test:engine-rs && npm run test:fast && npm run build`
```

---

## 1. What Changed (100% Clean-Room Implementation)

### Pure Rust P6 Leveling, `TT_Rsrc`, & 21-Point `RSRCCURVDATA` (`engine-rs/crates/solvarium-p6-cpm/`)
- **`src/model.rs`**: Added `TaskType::Rsrc` (`TT_Rsrc`), `rsrc_cal`, `priority`, `LevelSortField`, `SortDir`, `ResourceDef`, `ResourceCurve` (21-point `RSRCCURVDATA`), `Assignment`, `LevelOptions`, `LevelInput`, `CurveSpreadBucket`, `LevelLogEntry`, `OverloadInterval`, and `LevelResult`.
- **`src/cpm.rs`**: Updated `cal_of` so `TT_Rsrc` activities schedule on their assigned resource calendar (`rsrc_cal.unwrap_or(cal)`).
- **`src/level.rs`** (new):
  - `level_p6_resources` / `level_p6_input` (`LVL-1..6`): serial P6 resource leveling with configurable sort criteria (`TotalFloat`, `EarlyStart`, `LateStart`, `Priority`, `ActivityId`, `FreeFloat`, `OriginalDuration`), per-resource limits/calendars, `within_total_float` cap, `max_over_alloc_pct`, `TT_Rsrc` resource-calendar resolution, structured `LevelLogEntry` (delay units, reason, blocking resources), and unresolved `OverloadInterval` reporting.
  - `spread_assignment`: 21-point `RSRCCURVDATA` time-phased spreading with exact unit conservation (`sum == total_units`).
- **`src/lib.rs`**: Exported leveling types/functions + 3 new Rust unit tests (13/13 total in `solvarium-p6-cpm`).

### Pure Rust Lossless XER Crate (`engine-rs/crates/solvarium-xer/`)
- **`engine-rs/Cargo.toml`**: Registered new workspace crate `crates/solvarium-xer`.
- **`engine-rs/crates/solvarium-xer/src/lib.rs`** (new, `unsafe_code = "forbid"`, zero `unwrap`/`expect`/`panic`):
  - `parse_xer` & `write_xer`: byte-for-byte lossless parser/serializer preserving `ERMHDR`, `%T` table order, `%F` column order, `%R` row order, empty fields, and unknown tables verbatim.
  - `merge_preserved` & `preserve_xer_roundtrip`: carries every unknown `%T` table verbatim from `base` onto `exported` and preserves unknown extra columns on known tables (`TASK`, `PROJECT`, `RSRC`, `CALENDAR`, `PROJWBS`, `CURRTYPE`).
  - 3 Rust unit tests proving byte-identical round-trip and unknown-table/column preservation.

### WASM, `engineApi` & JS Hardening (`app/`)
- **`engine-rs/crates/solvarium-wasm/Cargo.toml` & `src/lib.rs`**: Exported `#[wasm_bindgen] pub fn level_p6_resources(input: &str) -> String` and `#[wasm_bindgen] pub fn preserve_xer_tables(base_xer: &str, exported_xer: &str) -> String`.
- **`app/src/engine/engineApi.js`**: Added `engineApi.p6Level(input, jsSolve)` routing through `wasm.level_p6_resources` with `?engine=js` fallback.
- **`app/src/analysis/parity/timeCpm.js`**: Added `TT_Rsrc` resource-calendar support, `spreadAssignment` (21-point curve), and `levelP6Resources` JS fallback matching Rust semantics.
- **`app/src/io/xer.js`**: Hardened `writeBackXER` (`IMP-001`) so unknown tables (including those with `fk_id` columns) and extra unknown columns on `TASK`/`PROJECT`/`RSRC`/`CALENDAR`/`PROJWBS` survive round-trip verbatim instead of being silently dropped.
- **`app/scripts/test-p6-parity-gaps.mjs` & `app/scripts/test-xer.mjs`**: Added JS tests for `engineApi.p6Level`, `TT_Rsrc`, 21-point curve conservation, Leveling Log, and lossless unknown-table + `fk_id` + extra-column `writeBackXER` round-trip.

### Strict Parallel Boundary Isolation Respected
Zero edits to `app/src/workspace/catalog.js`, `app/src/workspace/p6mode/**`, `app/src/workspace/logic/p6Toolbars.js`, `app/src/workspace/p6bp/**`, `app/src/views/GanttTab.jsx`, `F34`, `F77`, `F110`, `F173`, `F209`, `F210`, `app/src/workspace/logic/curves.js`, `server/bridge/**`, `app/src/engine/engine.js`, or `docs/requirements/openxer-p6-parity.prd.md`.

---

## 2. Measured Verification Results (Node v24.24.0, Rust 1.99.1)

| Gate | Command | Result |
|---|---|---|
| Rust format | `cd engine-rs && cargo fmt --check` | **PASS** (exit 0) |
| Rust clippy | `cd engine-rs && cargo clippy --release --all-targets -- -D warnings` | **PASS** (0 warnings across all 17 crates) |
| Rust release tests | `cd engine-rs && cargo test --release` | **PASS** (13/13 `solvarium-p6-cpm`, 3/3 `solvarium-xer`, all workspace crates green) |
| Rust WASM target | `cd engine-rs && cargo build --release -p solvarium-wasm --target wasm32-unknown-unknown` | **PASS** (exit 0) |
| Repo structural rules | `npm run test:rules` | **PASS** (`26043 <= 26091` comments, `44 <= 44` clocks) |
| TypeScript check | `npm run typecheck` | **PASS** (0 errors) |
| Design tokens | `npm run test:design-tokens` | **PASS** (all passed) |
| P6 parity gaps | `npm run test:p6-parity-gaps` | **PASS** (`21 passed, 0 failed`) |
| XER suite | `npm run test:xer` | **PASS** (all passed, incl. lossless `fk_id` table & extra columns) |
| Rust golden bridge | `npm run test:engine-rs` | **PASS** (`engine-rs: all green`, `cargo doc -D warnings` pass) |
| Full fast gate | `npm run test:fast` | **PASS** (`709/709` suites passed) |
| Production build | `npm run build` | **PASS** (`vite build`, 2559 modules) |
