# Handoff: Wave 1 — Rust Minute-Level P6 CPM, Calendars, Actual Dates, Expected Finish, Multiple Float Paths

> **Status:** Rebased onto `origin/main` (PR #46 `3d87f8b25`), aligned with `P6-01` canvas board, ready for PR
> **Date:** 2026-12-16
> **Branch:** `feat/p6-wave1-rust-cpm` (rebased onto `origin/main` @ `3d87f8b25`)
> **Audit Reference:** `git show docs/openxer-p6-gap-audit:docs/handoff/openxer-p6-gap-audit.md`

---

## Continue Prompt

```text
Resume Wave 1 P6 Rust CPM work in yravg/yravgSolvarium on branch `feat/p6-wave1-rust-cpm`.
- Read first:
  1. AGENTS.md
  2. docs/handoff/p6-wave1-rust-cpm.md (this file)
  3. engine-rs/crates/solvarium-p6-cpm/src/lib.rs
  4. app/src/engine/engineApi.js (`engineApi.p6Cpm`) and app/src/analysis/parity/timeCpm.js
- Next step: Once the Spekin Planning/Spec/Design Canvas PR merges to `main`, rebase `feat/p6-wave1-rust-cpm` onto `origin/main`, re-run the verification gates below, and open the PR.
- Verification gates (Node 24 via `.nvmrc`, Rust 1.99.1):
  - Rust: `cd engine-rs && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release`
  - JS/TS: `cd app && npm run test:rules && npm run typecheck && npm run test:design-tokens && npm run test:p6-parity-gaps && npm run test:aud2-forensic && npm run test:p6-alias && npm run test:cpm-props && npm run test:engine && npm run test:engine-rs && npm run test:engine-wasm && npm run test:fast && npm run build`
```

---

## 1. What Changed (100% Clean-Room Implementation)

### Pure Rust Engine (`engine-rs/`)
- **`engine-rs/Cargo.toml`**: Registered new workspace crate `crates/solvarium-p6-cpm`.
- **`engine-rs/crates/solvarium-p6-cpm/`** (new crate, `unsafe_code = "forbid"`, zero `unwrap`/`expect`/`panic` in lib):
  - `src/calendar.rs`: Minute-level P6 `WorkCalendar` supporting multi-shift days, **overnight shifts spanning midnight** (`e <= s` splits to `[s, 1440]` on day `d` + `[0, e]` carried onto day `d + 1`, surviving next-day exceptions), out-of-order overlapping shift merging, dated exceptions, O(log E) week-pattern cumulative work math across centuries, and segment-array interop.
  - `src/model.rs`: Serializable `P6NetInput`, `P6Task`, `P6Link`, `P6Options`, `CalendarInput`, `FloatPath`, and `P6Result` structs covering all 9 P6 constraint types + secondary constraints, `Must Finish By`, `TT_LOE`/`TT_WBS`, `ProgressMode`, `FloatPathOrder`.
  - `src/cpm.rs`: Full P6 minute-level CPM solver supporting `NotStart`/`Active`/`Complete` progress, `RetainedLogic` / `ProgressOverride` / **`ActualDates`** out-of-sequence modes, native **Expected Finish** (`use_expect_end`: single-pass remaining-duration recomputation + finish-side tie discard), **Suspend/Resume** remaining-start floor, ALAP slide, LOE/WBS spanning, per-link **`link_driving`** and **`link_ff`**, Longest Path, and criticality.
  - `src/float_paths.rs`: **Multiple Float Paths** (`extract_float_paths`) ordered by Total Float or Free Float, targeting either a chosen activity or project finish.
  - `src/lib.rs`: Public exports + 10 unit tests covering overnight shifts, far-future O(log E) math, all 3 OOS modes, native Expected Finish, Suspend/Resume, driving links, Multiple Float Paths, secondary constraints + Must Finish By, LOE/WBS, ALAP, and JSON round-trip.
- **`engine-rs/crates/solvarium-wasm/Cargo.toml` & `src/lib.rs`**: Added `solvarium-p6-cpm` dependency and exported `#[wasm_bindgen] pub fn solve_p6_cpm(input: &str) -> String`. Verified `cargo build --release -p solvarium-wasm --target wasm32-unknown-unknown` cleanly.

### WASM Door, JS Parity & Minimal F110 Wiring (`app/`)
- **`app/src/engine/engineApi.js`**: Added `engineApi.p6Cpm(net, over, jsSolve)` routing P6 minute-level CPM through `wasm.solve_p6_cpm` with automatic `?engine=js` / Spider / unloaded-WASM fallback to JS `solveTimeCpm`. Existing day-grid `engineApi.cpm()` and goldens untouched.
- **`app/src/analysis/parity/timeCpm.js`**: Synced JS parity with Rust — added overnight shift carry-over in `WorkCalendar`, `Actual dates` out-of-sequence mode, native Expected Finish in-pass remaining duration + FF/SF discard, per-link `linkDriving`/`linkFF`, and exported `multipleFloatPaths(net, res, opts)`. Trimmed obsolete "NOT DONE" comment block (reducing repo comment count from 26,085 to 26,043 <= 26,091).
- **`app/src/io/p6Alias.js`**: Replaced iterative `solveCPMFrom` loop (previously up to 357 CPM rounds) with a single topological pass computing Expected Finish remaining durations directly.
- **`app/src/workspace/logic/calcEngine.js`**: Persisted `useExpectEnd` and `multiPath` booleans alongside `progress` and `criticalType` in `project.ext.F19.p6`.
- **`app/src/analysis/forensics/calcPanel.js`**: Marked `Actual dates` as `Honoured` on the `p6` profile; added `useExpectEnd` and `multiPath` rows; enabled editing on `p6` and `day` profiles.
- **`app/src/workspace/windows/F110Window.jsx`**: Aligned with `docs/design/p6-openxer-canvas/project/P6-01-cpm-options.dc.html` (`data-screen="F110"`, `data-feature="PXO11/PXO13/PXO14/PXO15/PXO17/PXO21/PXO22"`), adding checkbox controls (`f110-set-useExpectEnd`, `f110-set-multiPath`), `Open F10 Log` (`f110-open-f10`), and existing `progress` (`Actual dates`) / `critical` selects using `.c4-*` design tokens.
- **`app/src/i18n/ws/fx2.js`**: Added EN + ID strings for `opt_useExpectEnd`, `opt_multiPath`, `bool_on`, `bool_off`, `why_expectEnd`, `why_multiPath` (product-name neutral).
- **`app/scripts/test-p6-parity-gaps.mjs` & `app/scripts/test-aud2-forensic.mjs`**: Added 7 new assertions for overnight shifts, Actual dates, native Expected Finish, `linkDriving`/`linkFF`, Multiple Float Paths, single-pass `applyP6Aliases`, and F110 `useExpectEnd`/`multiPath` persistence.

### Parallel Track 2 Boundary Respected
Zero edits to `app/src/workspace/catalog.js`, `app/src/workspace/p6mode/menu.js`, `app/src/workspace/logic/p6Toolbars.js`, `app/src/workspace/p6bp/**`, `app/src/views/GanttTab.jsx`, `F34`, `F77`, `F209`, `F210`, `app/src/workspace/logic/curves.js`, `app/src/engine/engine.js`, or `docs/{plans,roadmap,requirements,design}/`.

---

## 2. Measured Verification Results (Node v24.24.0, Rust 1.99.1)

| Gate | Command | Result |
|---|---|---|
| Rust format | `cd engine-rs && cargo fmt --check` | **PASS** (exit 0) |
| Rust clippy | `cd engine-rs && cargo clippy --release --all-targets -- -D warnings` | **PASS** (0 warnings across all 16 crates) |
| Rust release tests | `cd engine-rs && cargo test --release` | **PASS** (all crates green, incl. 10/10 `solvarium-p6-cpm` & 4/4 `solvarium-cpm` goldens) |
| Rust WASM target | `cd engine-rs && cargo build --release -p solvarium-wasm --target wasm32-unknown-unknown` | **PASS** (exit 0) |
| Repo structural rules | `npm run test:rules` | **PASS** (`26043 <= 26091` comment lines, `44 <= 44` clocks, `model-dates` exit 0, `engine.js` untouched) |
| TypeScript check | `npm run typecheck` | **PASS** (0 errors) |
| Design tokens | `npm run test:design-tokens` | **PASS** (`0` legacy cream, `0` raw hex) |
| Product names | `npm run test:product-names` | **PASS** (`0` new flagged strings) |
| P6 parity gaps | `npm run test:p6-parity-gaps` | **PASS** (`17 passed, 0 failed`) |
| Forensic / F110 unit | `npm run test:aud2-forensic` | **PASS** (all passed) |
| P6 alias unit | `npm run test:p6-alias` | **PASS** (all passed) |
| CPM properties & engine | `npm run test:cpm-props && npm run test:engine` | **PASS** (all passed) |
| Rust golden bridge | `npm run test:engine-rs` | **PASS** (`engine-rs: all green`, `cargo doc -D warnings` pass) |
| WASM bridge test | `npm run test:engine-wasm` | **SKIP** (host has `wasm-bindgen 0.2.130` vs pinned crate `0.2.129`; `wasm32-unknown-unknown` release build verified directly) |
| Full fast gate | `npm run test:fast` | **PASS** (`709/709` suites green) |
| Production build | `npm run build` | **PASS** (`vite build`, 2559 modules, exit 0) |
| Playwright F110 E2E | `ws-harness.html?f=F110` @ `1440x900` + `test-aud2-forensic-ui.mjs` | **PASS** (`aud2-forensic-ui: all passed`; `0` pageerrors, `0` app console errors, `scrollW=1440 <= innerW=1440`, committed `{"progress":"Actual dates","useExpectEnd":true,"multiPath":true}`) |

### Playwright Screenshots
- `~/Documents/AsideReviews/solvarium-p6-wave1/f110-p6-01-initial-1440x900.png`
- `~/Documents/AsideReviews/solvarium-p6-wave1/f110-p6-01-toggled-1440x900.png`
