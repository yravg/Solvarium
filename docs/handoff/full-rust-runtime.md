# Handoff: Complete Full-Rust Runtime & Engine Migration (`RSF`)

## Continue Prompt

```
Repo: SchedMate_AIRLSchedulingEngine (Solvarium).
Branch: feat/rsf-w2b-compute-worker-wasm (Wave 2B PR off origin/main 6d685ff84; merge first, then branch Wave 3 from main).
Read first:
  - AGENTS.md
  - docs/plans/full-rust-runtime.plan.md
  - docs/roadmap/full-rust-runtime.md
  - docs/requirements/full-rust-runtime.prd.md
  - docs/handoff/rust-server.md
Next step: Start Wave 3 (RSF-W3 — Pure-Rust Static + API Server & Desktop Sidecar Cut-Over, RSF-17..RSF-23):
  1. Add static app/dist file serving (.br/.gz negotiation, ETag/304, immutable /assets/*, SPA fallback, /healthz) & exact per-path CSP (including 'wasm-unsafe-eval') to solvarium-server in place (RSF-17, RSF-18).
  2. Port local planner endpoints (/api/model-setup, /api/storage-targets, /api/web-viewer, /view/*, /api/library/*), desktop sidecar guards (loopback-only, Host check, stdin-EOF exit), and Ed25519 /api/desktop/update (RSF-19..RSF-21).
  3. Swap solvarium-desktop sidecar and deploy/Dockerfile runtime stage to native Rust solvarium-server while retaining Node fallback for one release (RSF-22, RSF-23).
Required checks (Node v24.24.0 via nvm use):
  - npm run test:security && npm run test:deploy && npm run test:desktop-config && npm run test:desktop-server && npm run test:desktop-update
  - SERVER_RS_STRICT=1 npm run test:server-rs
  - cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release
```

---

## Status Table

| Wave / Stage | Scope | Status | Evidence |
|---|---|---|---|
| **Stage 1 (`RSF-W0`)** | 18-crate verified audit, Plan (`docs/plans/full-rust-runtime.plan.md`), Roadmap (`docs/roadmap/full-rust-runtime.md`), PRD (`docs/requirements/full-rust-runtime.prd.md`, `RSF-01`..`RSF-32`), PRD registry sync | **done** | `test:prd-record`, `test:rules`, `test:design-tokens`, `test:fast` green on Node `v24.24.0` (branch `feat/full-rust-runtime-plan`). |
| **Wave 1 (`RSF-W1`)** | Upgrade `solvarium-server` in place to close final 2/228 routes (`POST /api/community/sync`, `POST /api/community/release-notes/sync`) via `gen-server-rs-data.mjs` + strict SQLite/PG/Bridge gates (`RSF-01`..`RSF-05`) | **done** | `SERVER_RS_STRICT=1 npm run test:server-rs` 1,507/1,507 PASS, 0 GAP, 0 FAIL, not ported: 0 of 228 routes; `gen-server-rs-data.mjs --check` 4/4 PASS; `test-bridge-rs.mjs` 21/21 PASS; `cargo test --release -p solvarium-server` 145 passed; `cargo clippy --release --all-targets -- -D warnings` & `cargo fmt --check` clean; `test-server-rs-pg.mjs` skipped locally (no local Postgres; PG unit tests green). |
| **Wave 2A (`RSF-W2A`)** | In-place upgrade of `solvarium-sprj` (full lossless `.sprj` layout, tag writer, round-trip preserver, validator) & `solvarium-xer` (full ordered `.xer` parse/write, validator, plus `interchange.rs` for P6 XML, MSPDI XML, `.mpp` probe) exposed via `solvarium-wasm` & `engineApi.js` (`RSF-06`, `RSF-29`..`RSF-32`) | **done** | `test-rsf-w2a-parsers.mjs` 6/6 PASS (WASM == JS oracle across XER, P6 XML, MSPDI XML, MPP probe, and real `1km_road.005.sprj`); `cargo fmt --check`, `cargo clippy --release --all-targets -- -D warnings`, `cargo test --release`, `test:engine-rs`, `test:engine-wasm`, `test:xer`, `test:sprj`, `test:xml`, `test:p6-parity-gaps`, `test:rules`, `typecheck`, `build` green. |
| **Wave 2B (`RSF-W2B`)** | Remaining WASM compute exports (`solvarium-airl`, `solvarium-opt`, `solvarium-p6-cpm` curves/diff/global-change, `solvarium-fuse` DCMA-14, `solvarium-field`, `solvarium-xlg` family dispatchers) + dedicated WASM Web Worker with cancellation & progress (`RSF-07`..`RSF-16`) | **done** | `test-rsf-w2b-compute.mjs` 7/7 PASS (0 numeric mismatches vs JS oracle across AIRL/costs/drag, DCMA-14, Baseline Diff, Global Change, 21-pt curves, field/xlg dispatchers, and Web Worker progress + cancellation); `cargo fmt --check`, `cargo clippy --release --all-targets -- -D warnings`, `cargo test --release`, `test:engine-rs`, `test:engine-wasm`, `test:p6-parity-gaps`, `test:xer`, `test:rules`, `typecheck`, `build` green. |
| **Wave 3 (`RSF-W3`)** | Pure-Rust static `app/dist` server (`.br`/`.gz`, SPA, ETag, `'wasm-unsafe-eval'` CSP), local planner APIs, Ed25519 updater, Tauri sidecar & Docker cut-over (`RSF-17`..`RSF-23`) | **open** | Replaces `deploy/serve.mjs` and ~88 MB Node 24 SEA sidecar. |
| **Wave 4 (`RSF-W4`)** | Owner-approved production & Tailscale desk cut-over + live Playwright parity & 0 UI/UX drift proof (`RSF-24`..`RSF-28`) | **open** | Requires explicit owner sign-off before deploy switch. |

---

## Exact Verified Inventory Snapshot (`3f2209ee1`)

- **Total crates under `engine-rs/crates/`:** **18** (17 workspace members + 1 excluded desktop crate `solvarium-desktop`).
- **WASM coverage (`solvarium-wasm`):** 9 direct engine crate deps (+ `solvarium-core` transitive = 10), **14** `#[wasm_bindgen]` exports (12 functions + 2 structs `FloatCals`, `SearchRun`).
  - Already in Rust but not yet wired to WASM: `solvarium-xer` (`parse_xer`, `serialize_xer`), `solvarium-airl` (`airl`, `make_order`), `solvarium-opt` (`compute_costs`, `drag_table`), `solvarium-p6-cpm` (`spread_assignment` standalone), `solvarium-field` (4 modules), `solvarium-xlg` (11 families beyond `sequence`/`names`/`ntp`/`dsv`/`tracks`).
  - Remaining JS-only compute targets for Wave 2: DCMA-14 Check Schedule (`analysis/quality/schedule.js`), Baseline Comparison/Diff (`analysis/baselines/baselines.js`), Global Change AST evaluator (`analysis/globalChange/globalChange.js`), and dedicated WASM Web Worker orchestration (`engineJob.js` / `engineJob.worker.js`).
- **API server parity (`solvarium-server/src/routes.rs`):** **`NODE_ROUTES` = 228 routes total; 228 ported, 0 unported (`RS-SVC.8`, Wave 1 complete).**
- **UI/UX & In-Place Upgrade Contract:** React (`app/src/**`) stays 100% intact (zero UI/UX rewrites in Rust), and all parser/engine/server upgrades revamp the existing 18 crates in place (`solvarium-sprj`, `solvarium-xer`, `solvarium-p6-cpm`, `solvarium-fuse`, `solvarium-server`, etc.) with zero redundant crates.

---

## Open Decisions & Recommendations

1. **Community sync data source (Wave 1):** Export `RELEASES` from `whatsNew.js` via `gen-server-rs-data.mjs` into `engine-rs/crates/solvarium-server/data/releases.json` (**Recommended** — zero change to the What's-new commit hook workflow).
2. **Desktop sidecar naming (Wave 3):** Keep binary name `solvarium-server` and swap the ~88 MB Node 24 SEA for the native Rust binary (**Recommended** — zero change to `solvarium-desktop/src/main.rs` executable lookup).
3. **Production cut-over timing (Wave 4):** Flip VPS/Tailscale desk only after Waves 1–3 gates are 100% green and owner explicitly approves; keep Node `server/` + `deploy/serve.mjs` as 1-release rollback fallback.

---

## What Was Not Checked in Stage 1

- No `cargo build --release` or Rust test compilation was run in Stage 1 by design (docs/PRD-only PR to avoid host RAM contention with parallel workers and eliminate merge conflicts). All crate, route, and JS inventories were verified directly from source files at `3f2209ee1`.
