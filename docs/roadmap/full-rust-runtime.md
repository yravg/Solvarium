# Roadmap: Complete Full-Rust Runtime & Engine Migration (`RSF-W1`..`RSF-W4`)

- **Plan:** [full-rust-runtime.plan.md](../plans/full-rust-runtime.plan.md)
- **PRD / Spec:** [full-rust-runtime.prd.md](../requirements/full-rust-runtime.prd.md) (`RSF-01`..`RSF-32`)
- **Handoff:** [full-rust-runtime.md](../handoff/full-rust-runtime.md)
- **Invariants:**
  1. React (`app/src/**`) stays the single UI/UX source of truth. Zero visual, layout, or interaction changes; `?engine=js` oracle & fallback remain intact.
  2. **Upgrade in place (no reinventing the wheel):** Revamp and extend the existing **18 Rust crates** (`solvarium-sprj`, `solvarium-xer`, `solvarium-p6-cpm`, `solvarium-cpm`, `solvarium-fuse`, `solvarium-airl`, `solvarium-opt`, `solvarium-fields`, `solvarium-field`, `solvarium-xlg`, `solvarium-rcpsp`, `solvarium-wasm`, `solvarium-server`, etc.) rather than creating parallel parsers or redundant crates. Every schedule format (`.sprj`, `.xer`, P6 XML, MSP `.xml`/`.mspdi`/`.mpp`) reaches OpenXER-grade lossless fidelity inside existing crates.

---

## Wave Overview

| Wave | ID | Scope | Target PRD IDs | Primary Proof Gate | Status |
|---|---|---|---|---|---|
| **Stage 1** | `RSF-W0` | Full 18-crate audit, Spekin Plan, Roadmap, PRD (`RSF-01`..`RSF-32`), Handoff | All (`RSF-01`..`RSF-32`) | `test:prd-record`, `test:rules`, `test:design-tokens`, `test:fast` | `done` |
| **Wave 1** | `RSF-W1` | **100% API Parity (`solvarium-server` 228/228 routes)** — upgrade `solvarium-server` in place to close final 2 community sync routes via `gen-server-rs-data.mjs`, strict SQLite + PG + Bridge parity | `RSF-01`..`RSF-05` | `SERVER_RS_STRICT=1 npm run test:server-rs` (0 GAP, 0 FAIL), `test-bridge-rs.mjs` | `done` |
| **Wave 2** | `RSF-W2` | **In-Place Parser & Engine Upgrade + Web Worker WASM Coverage** — upgrade `solvarium-sprj`, `solvarium-xer`, and MSP/P6 XML interchange in place to OpenXER lossless fidelity; fold missing compute/analysis slices into existing crates + expose via `solvarium-wasm` & dedicated Web Worker | `RSF-06`..`RSF-16`, `RSF-29`..`RSF-32` | `test:engine-rs`, `test:engine-wasm` (0 mismatches), `test-rsf-w2a-parsers`, `test-rsf-w2b-compute` | `done` |
| **Wave 3** | `RSF-W3` | **Pure-Rust Static + API Server & Desktop Sidecar Cut-Over** — add precompressed `app/dist` static serving, CSP (`'wasm-unsafe-eval'`), SPA fallback, local planner APIs & Ed25519 updater to `solvarium-server`, replacing `deploy/serve.mjs` and the ~88 MB Node SEA Tauri sidecar | `RSF-17`..`RSF-23` | `test:security`, `test:deploy`, `test:desktop-config`, `test:desktop-server` (Rust binary), `test:desktop-update`, `test-rsf-w3-static` | `done` |
| **Wave 4** | `RSF-W4` | **Tailscale Desk Cut-Over & Live Playwright Proof** — local Tailscale desk (`:33034` + `:33035`) switched to pure-Rust `solvarium-server` at `795dcd661` with live Playwright `WASM == JS` proof (`24/24` passed); remote Hostinger VPS cut-over deferred awaiting explicit owner approval | `RSF-24` (`partial`), `RSF-25`..`RSF-28` (`done`) | Live Playwright `1440x900` on `:33035` (`lastEngine === 'wasm'`, 0 errors, 0 overflow, `?engine=js` diff = 0) | `partial` (desk done; VPS awaits owner) |

---

## Detailed Wave Checklists

### Wave 1 (`RSF-W1`): 100% API Parity (`solvarium-server` 228/228 Routes)
- [ ] Extend `app/scripts/gen-server-rs-data.mjs` to export `RELEASES` from `app/src/workspace/logic/whatsNew.js` into `engine-rs/crates/solvarium-server/data/releases.json` (checked by `--check`).
- [ ] Implement `POST /api/community/sync` and `POST /api/community/release-notes/sync` in `engine-rs/crates/solvarium-server/src/community.rs` and wire them in `routes.rs` (`NODE_ROUTES` 228/228 `Some(...)`, 0 `None`).
- [ ] Add scenario coverage for both routes in `app/scripts/server-rs/` and run `SERVER_RS_STRICT=1 npm run test:server-rs` -> **0 GAP, 0 FAIL**.
- [ ] Re-verify `test-server-rs-pg.mjs` against PostgreSQL 16 (matching VPS PG version) and `test-bridge-rs.mjs` (HTTP + stdio MCP parity).
- [ ] Update `docs/handoff/rust-server.md` and `engine-rs/CHANGELOG.md` (`RS-SVC.<next>`).

### Wave 2 (`RSF-W2`): In-Place Parser & Engine Upgrade + Web Worker WASM Coverage
- [ ] **Upgrade `solvarium-sprj` in Place to OpenXER-Grade Lossless Fidelity:** Expand `solvarium-sprj` from access tables (142/143) to full lossless `.sprj` parsing, writing, and round-trip preservation (all schedule tables, calendars/exceptions/shifts, WBS/OBS trees, resources/roles/teams, baselines, UDFs, financial periods, constraints, unknown tables/tags preserved verbatim + structured validation/repair diagnostics) and expose via `solvarium-wasm` (`app/src/io/sprj.js`, `sprjWrite.js` fallback).
- [ ] **Upgrade `solvarium-xer` in Place (XER + P6 XML + MSPDI/MSP XML Interchange):** Expose `parse_xer_tables`, `serialize_xer_tables`, and structured validation/repair diagnostics in `solvarium-wasm` (`app/src/io/xer.js` & `xerExport.js`); fold lossless P6 XML (`APIBusinessObjects`) and Microsoft Project `.xml` / `.mspdi` (plus `.mpp` bridge/metadata) round-trip parsing, writing, unknown-element preservation, and diagnostics into `solvarium-xer` (no redundant crate).
- [ ] **AIRL, Costs & Drag Table (`solvarium-airl` + `solvarium-opt` -> `solvarium-wasm`):** Export `solve_airl`, `compute_costs`, and `compute_drag_table`; route `wasmOptimizer` replay and Drag table through WASM instead of JS `airl`.
- [ ] **21-Point Curve Spreading (`solvarium-p6-cpm` -> `solvarium-wasm`):** Export standalone `spread_resource_curves` for `F210` and `P6BP` Usage Profile / Usage Spreadsheets / S-curve aggregation.
- [ ] **Fold DCMA-14, Baseline Diff & Global Change Into Existing Crates:** Port pure deterministic cores for `analysis/quality/schedule.js` into `solvarium-fuse`, and `analysis/baselines/baselines.js` (variance/diff) + `analysis/globalChange/globalChange.js` (AST evaluator + dry-run patch) into `solvarium-p6-cpm` + golden files + `solvarium-wasm` exports (zero new redundant crates).
- [ ] **Wire Existing Rust Crates:** Add `solvarium-field` (`util`, `downtime`, `gates`, `ocr`) and remaining `solvarium-xlg` dispatchers (`cd`, `contract`, `rates`, `rules`, `rules_apply`, `std_*`, `hlv_*`, `plv_*`, `book`, `vessels`, `weather`) to `solvarium-wasm` + `engineApi`.
- [ ] **Dedicated WASM Web Worker:** Upgrade `app/src/workspace/logic/engineJob.js` + `engineJob.worker.js` to run heavy WASM jobs (`cpm`, `p6Cpm`, `p6Level`, `rcpspAuto`, `search`, `parseXer`, `globalChange`, `baselineDiff`) off the main thread with cancellation and throttled progress while preserving synchronous/JS fallback and `?engine=js`.
- [ ] **Gates:** `npm run test:engine-rs`, `npm run test:engine-wasm`, `npm run test:p6-parity-gaps`, `npm run test:xer` all green with 0 numeric mismatches.

### Wave 3 (`RSF-W3`): Pure-Rust Static + API Server & Desktop Sidecar Cut-Over
- [ ] **Static File & Precompression Layer in `solvarium-server`:** Add `SCHEDMATE_DIST_DIR` / `--dist` serving matching `deploy/serve.mjs` 100%: `.br`/`.gz` precompressed lookup + on-the-fly gzip fallback, `Vary: Accept-Encoding`, immutable `/assets/*` caching, `no-cache` for HTML, weak `ETag` + `304`, `Last-Modified`, `safe_join` traversal guard, SPA fallback to `index.html`, `/healthz`.
- [ ] **Exact Security Headers & Per-Path CSP:** Port `SECURITY_HEADERS`, `contentSecurityPolicy()` (including `'wasm-unsafe-eval'` for WASM engine & workers + `VIEWER_SCRIPT_HASH`), `FRAME_PAGE_CSP`, `GRIDCRAFT_CSP`, `SKILL_WORKER_CSP`, `IFC_WORKER_CSP`, `OCR_WORKER_CSP`.
- [ ] **Local Planner & Desktop Sidecar Parity:** Port loopback-only guard, DNS-rebinding `Host` check, stdin-EOF exit, `library.json` folder library (`/api/library/*`), local planner JSON routes (`/api/model-setup`, `/api/storage-targets`, `/api/web-viewer`, `/view/*`), and `/api/desktop/update` Ed25519-signed installer verification (`ed25519-dalek` + `outbound.rs`).
- [ ] **Tauri Sidecar Swap (`solvarium-desktop`):** Update `engine-rs/crates/solvarium-desktop/sidecar/build.mjs` and `.github/workflows/desktop.yml` to bundle the native Rust `solvarium-server` binary instead of the ~88 MB Node 24 SEA; update `deploy/Dockerfile` to run `solvarium-server` (removing Node runtime from the final stage while keeping `deploy/serve.mjs` in repo as rollback fallback).
- [ ] **Gates:** `test:security`, `test:deploy`, `test:desktop-config`, `test:desktop-server` (with Rust binary), `test:desktop-update`.

### Wave 4 (`RSF-W4`): Production Cut-Over & Live Playwright Proof
- [ ] Obtain owner approval for Tailscale desk (`https://solvarium.tail314bf8.ts.net/`) and VPS (`https://solvarium.yraveragehub.io`) cut-over to `solvarium-server`.
- [ ] Deploy single-binary `solvarium-server` serving both `app/dist` and all 228 `/api/*` routes; confirm `GET /health` & `GET /healthz` HTTP 200 and Rust server headers.
- [ ] Run end-to-end Playwright verification on live URL:
  - `engineApi.lastEngine === 'wasm'` on P6 CPM (`F9`), Resource Leveling, XER round-trip, DCMA-14 Check Schedule, Baseline Diff, and Global Change.
  - Identical rendered rows, Gantt bars, KPIs, and float values between default (`?engine=wasm`) and oracle (`?engine=js`).
  - `0` console errors, `0` `pageerror`, `0` horizontal overflow (`scrollWidth <= innerWidth + 2`), and 0 CSP violations.
- [ ] Document rollback procedure (1-command switch back to Node `server/` + `deploy/serve.mjs` for one release).
